<?php

namespace App\Http\Requests;

use App\Models\CampaignResult;
use App\Models\GameRun;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateProfileRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        $user = $this->user();
        $emailChanged = strcasecmp((string) $this->input('email'), (string) $user->email) !== 0;

        return [
            'name' => ['required', 'string', 'min:2', 'max:24', 'regex:/^[\pL\pN _.-]+$/u', Rule::unique('users', 'name')->ignore($user->id), $this->nameNotUsedByAnotherPlayer(...)],
            'email' => ['required', 'string', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
            'current_password' => $emailChanged && $user->password ? ['required', 'current_password'] : ['nullable'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'name.regex' => 'Player names may only contain letters, numbers, spaces, dots, dashes and underscores.',
            'name.unique' => 'That player name is taken.',
            'current_password.required' => 'Enter your current password to change your email.',
            'current_password.current_password' => 'That is not your current password.',
        ];
    }

    protected function prepareForValidation(): void
    {
        $this->merge(['name' => trim((string) $this->input('name')), 'email' => trim((string) $this->input('email'))]);
    }

    /**
     * A name already on the leaderboard belongs to whoever played under it, even without an account.
     */
    private function nameNotUsedByAnotherPlayer(string $attribute, mixed $value, Closure $fail): void
    {
        $userId = $this->user()->id;
        $usedByOthers = fn (string $model): bool => $model::where('player_name', $value)
            ->where(fn ($q) => $q->whereNull('user_id')->orWhere('user_id', '!=', $userId))->exists();

        if ($value !== $this->user()->name && ($usedByOthers(GameRun::class) || $usedByOthers(CampaignResult::class))) {
            $fail('Another player already uses that name on the leaderboard.');
        }
    }
}
