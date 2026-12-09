<?php

namespace Tests\Feature;

use App\Models\Setting;
use App\Models\User;
use App\Services\SocialAccounts;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminSettingsTest extends TestCase
{
    use RefreshDatabase;

    public function test_only_admins_can_change_settings(): void
    {
        $this->actingAs(User::factory()->create())->put('/admin/settings', ['announcement' => 'Hi'])->assertForbidden();
        $this->assertSame('', Setting::announcement());
    }

    public function test_admin_sets_an_announcement_shown_on_every_page(): void
    {
        $admin = User::factory()->admin()->create();

        $this->actingAs($admin)->get('/admin/settings')->assertOk();
        $this->actingAs($admin)->put('/admin/settings', ['announcement' => 'New rooms this weekend!', 'signups_open' => '1'])->assertSessionHas('status');

        $this->get('/')->assertSee('New rooms this weekend!');
    }

    public function test_closed_signups_block_new_accounts_but_not_existing_social_players(): void
    {
        $existing = User::factory()->create(['email' => 'old@example.com']);
        Setting::put(Setting::SIGNUPS_OPEN, '0');

        $this->from('/register')->post('/register', [
            'name' => 'Newbie', 'email' => 'new@example.com', 'password' => 'correct horse', 'password_confirmation' => 'correct horse',
        ])->assertRedirect('/register')->assertSessionHasErrors('email');
        $this->assertDatabaseMissing('users', ['email' => 'new@example.com']);

        $accounts = app(SocialAccounts::class);
        $this->assertNull($accounts->findOrCreate('google', 'g-new', 'fresh@example.com', 'Fresh'));
        $this->assertTrue($accounts->findOrCreate('google', 'g-old', 'old@example.com', 'Old')->is($existing));
    }

    public function test_settings_command_changes_and_shows_settings(): void
    {
        $this->artisan('app:settings', ['--announce' => 'Maintenance at 9pm', '--signups' => 'closed'])->assertSuccessful();
        $this->assertSame('Maintenance at 9pm', Setting::announcement());
        $this->assertFalse(Setting::signupsOpen());

        $this->artisan('app:settings', ['--clear-announcement' => true, '--signups' => 'open'])->assertSuccessful();
        $this->assertSame('', Setting::announcement());
        $this->assertTrue(Setting::signupsOpen());

        $this->artisan('app:settings', ['--signups' => 'maybe'])->assertFailed();
    }
}
