<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;

class ListUsers extends Command
{
    protected $signature = 'app:users {search? : Part of a name or email} {--admins : Only admins} {--limit=50 : How many to show}';

    protected $description = 'List users, newest first';

    public function handle(): int
    {
        $search = (string) $this->argument('search');
        $users = User::query()
            ->when($search !== '', fn ($q) => $q->where(fn ($q) => $q->where('name', 'like', "%{$search}%")->orWhere('email', 'like', "%{$search}%")))
            ->when($this->option('admins'), fn ($q) => $q->where('is_admin', true))
            ->withCount('gameRuns')
            ->latest()
            ->limit(max(1, (int) $this->option('limit')))
            ->get();

        if ($users->isEmpty()) {
            $this->warn('No users match.');

            return self::SUCCESS;
        }

        $this->table(['ID', 'Name', 'Email', 'Sign-in', 'Role', 'Runs', 'Source', 'Joined'], $users->map(fn (User $u): array => [
            $u->id, $u->name, $u->email,
            collect(['google' => $u->google_id, 'nikniq' => $u->nikniq_id])->filter()->keys()->join(', ') ?: 'password',
            $u->is_admin ? 'admin' : 'player', $u->game_runs_count, $u->signup_source ?? '-', $u->created_at?->format('Y-m-d'),
        ])->all());
        $this->line(User::count().' users in total, '.User::where('is_admin', true)->count().' admin(s).');

        return self::SUCCESS;
    }
}
