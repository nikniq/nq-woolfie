<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;

/**
 * Site-wide switches admins change at runtime (admin Settings page or `php artisan app:settings`).
 */
class Setting extends Model
{
    /** Banner text shown on every page; empty hides it. */
    public const ANNOUNCEMENT = 'announcement';

    /** "1" lets new players create accounts (email, Google, NikNiq); "0" pauses sign-ups. */
    public const SIGNUPS_OPEN = 'signups_open';

    public const SIGNUPS_PAUSED = 'New sign-ups are paused for now. Existing players can still sign in.';

    /** @var array<string, string> */
    public const DEFAULTS = [self::ANNOUNCEMENT => '', self::SIGNUPS_OPEN => '1'];

    protected $primaryKey = 'key';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $fillable = ['key', 'value'];

    /**
     * @return array<string, string>
     */
    public static function allValues(): array
    {
        return Cache::rememberForever('settings', function (): array {
            if (! Schema::hasTable('settings')) {
                return self::DEFAULTS;
            }

            return array_merge(self::DEFAULTS, self::query()->pluck('value', 'key')->map(fn ($value) => (string) $value)->all());
        });
    }

    public static function value(string $key): string
    {
        return self::allValues()[$key] ?? '';
    }

    public static function put(string $key, string $value): void
    {
        self::query()->updateOrCreate(['key' => $key], ['value' => $value]);
        Cache::forget('settings');
    }

    public static function announcement(): string
    {
        return trim(self::value(self::ANNOUNCEMENT));
    }

    public static function signupsOpen(): bool
    {
        return self::value(self::SIGNUPS_OPEN) !== '0';
    }
}
