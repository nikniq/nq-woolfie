<?php

namespace App\Console\Commands;

use App\Models\Setting;
use Illuminate\Console\Command;

class GameSettings extends Command
{
    protected $signature = 'app:settings
        {--announce= : Set the banner shown on every page}
        {--clear-announcement : Remove the banner}
        {--signups= : "open" or "closed"}';

    protected $description = 'Show or change site settings (announcement banner, new sign-ups)';

    public function handle(): int
    {
        if (($signups = $this->option('signups')) !== null) {
            if (! in_array($signups, ['open', 'closed'], true)) {
                $this->error('--signups must be "open" or "closed".');

                return self::FAILURE;
            }
            Setting::put(Setting::SIGNUPS_OPEN, $signups === 'open' ? '1' : '0');
        }
        if ($this->option('clear-announcement')) {
            Setting::put(Setting::ANNOUNCEMENT, '');
        } elseif (($text = $this->option('announce')) !== null) {
            Setting::put(Setting::ANNOUNCEMENT, trim(mb_substr($text, 0, 300)));
        }

        $this->table(['Setting', 'Value'], [
            ['Announcement', Setting::announcement() ?: '(none)'],
            ['New sign-ups', Setting::signupsOpen() ? 'open' : 'closed'],
        ]);

        return self::SUCCESS;
    }
}
