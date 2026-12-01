<?php

namespace Tests\Feature;

use App\Models\GameRun;
use App\Models\Level;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class ProfileTest extends TestCase
{
    use RefreshDatabase;

    private function recordRun(User $user, string $name): GameRun
    {
        $level = Level::firstOrCreate(['number' => 1], ['name' => 'Room', 'map' => [[1]], 'player_start' => [0, 0], 'guards' => [], 'castle_x' => 0, 'castle_y' => 0]);

        return GameRun::create(['user_id' => $user->id ?: null, 'level_id' => $level->id, 'player_name' => $name, 'outcome' => 'completed', 'time_ms' => 1000, 'score' => 10]);
    }

    public function test_guests_are_sent_to_login(): void
    {
        $this->get('/profile')->assertRedirect('/login');
    }

    public function test_renaming_moves_the_players_history_to_the_new_name(): void
    {
        $user = User::factory()->create(['name' => 'Old Name']);
        $run = $this->recordRun($user, 'Old Name');

        $this->actingAs($user)->put('/profile', ['name' => 'New Name', 'email' => $user->email])->assertRedirect('/profile');

        $this->assertSame('New Name', $user->fresh()->name);
        $this->assertSame('New Name', $run->fresh()->player_name);
        $this->get('/players/New Name')->assertOk();
    }

    public function test_cannot_take_a_name_another_player_uses(): void
    {
        $user = User::factory()->create();
        User::factory()->create(['name' => 'Taken']);
        $this->recordRun(new User, 'Anon Legend');

        $this->actingAs($user)->put('/profile', ['name' => 'Taken', 'email' => $user->email])->assertSessionHasErrors('name');
        $this->actingAs($user)->put('/profile', ['name' => 'Anon Legend', 'email' => $user->email])->assertSessionHasErrors('name');
        $this->actingAs($user)->put('/profile', ['name' => '<script>', 'email' => $user->email])->assertSessionHasErrors('name');
    }

    public function test_changing_email_needs_the_current_password(): void
    {
        $user = User::factory()->create(['password' => 'old-password-123']);

        $this->actingAs($user)->put('/profile', ['name' => $user->name, 'email' => 'new@example.com'])->assertSessionHasErrors('current_password');
        $this->actingAs($user)->put('/profile', ['name' => $user->name, 'email' => 'new@example.com', 'current_password' => 'old-password-123'])->assertSessionHasNoErrors();

        $this->assertSame('new@example.com', $user->fresh()->email);
    }

    public function test_changing_password_needs_the_current_one(): void
    {
        $user = User::factory()->create(['password' => 'old-password-123']);
        $new = ['password' => 'brand-new-pass-456', 'password_confirmation' => 'brand-new-pass-456'];

        $this->actingAs($user)->put('/profile/password', $new + ['current_password' => 'wrong'])->assertSessionHasErrorsIn('password', 'current_password');
        $this->actingAs($user)->put('/profile/password', $new + ['current_password' => 'old-password-123'])->assertSessionHasNoErrors();

        $this->assertTrue(Hash::check('brand-new-pass-456', $user->fresh()->password));
    }

    public function test_social_account_can_set_a_first_password(): void
    {
        $user = User::factory()->create(['password' => null, 'google_id' => 'g-1']);

        $this->actingAs($user)->get('/profile')->assertOk()->assertSee('Set a password');
        $this->actingAs($user)->put('/profile/password', ['password' => 'first-pass-789', 'password_confirmation' => 'first-pass-789'])->assertSessionHasNoErrors();

        $this->assertTrue(Hash::check('first-pass-789', $user->fresh()->password));
    }

    public function test_new_registered_player_has_a_public_page(): void
    {
        User::factory()->create(['name' => 'Fresh']);

        $this->get('/players/Fresh')->assertOk();
    }
}
