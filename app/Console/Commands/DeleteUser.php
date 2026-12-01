<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;

class DeleteUser extends Command
{
    protected $signature = 'app:delete-user {email : Email of the account to delete} {--force : Skip the confirmation}';

    protected $description = 'Delete a user account; their game runs are kept but unlinked';

    public function handle(): int
    {
        $user = User::where('email', $this->argument('email'))->first();
        if (! $user) {
            $this->error('No user with that email.');

            return self::FAILURE;
        }
        if (! $this->option('force') && ! $this->confirm("Delete {$user->name} <{$user->email}>?")) {
            $this->line('Nothing deleted.');

            return self::SUCCESS;
        }

        $user->delete();
        $this->info("Deleted {$user->name}.");

        return self::SUCCESS;
    }
}
