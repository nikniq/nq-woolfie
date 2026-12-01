<?php

namespace App\Http\Controllers;

use App\Http\Requests\UpdatePasswordRequest;
use App\Http\Requests\UpdateProfileRequest;
use App\Models\Achievement;
use App\Models\CampaignResult;
use App\Models\GameRun;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\View\View;

class ProfileController extends Controller
{
    public function edit(Request $request): View
    {
        return view('profile.edit', ['user' => $request->user()]);
    }

    public function update(UpdateProfileRequest $request): RedirectResponse
    {
        $user = $request->user();
        $data = $request->safe()->only(['name', 'email']);
        $oldName = $user->name;

        DB::transaction(function () use ($user, $data, $oldName): void {
            $user->fill($data)->save();

            // The leaderboard and public profile key on the player name, so the player's own history follows the rename.
            if ($user->name !== $oldName) {
                foreach ([GameRun::class, CampaignResult::class, Achievement::class] as $model) {
                    $model::where('user_id', $user->id)->update(['player_name' => $user->name]);
                }
            }
        });

        return redirect()->route('profile.edit')->with('status', $user->name !== $oldName ? "You now play as {$user->name}." : 'Profile saved.');
    }

    public function updatePassword(UpdatePasswordRequest $request): RedirectResponse
    {
        $hadPassword = (bool) $request->user()->password;
        $request->user()->update(['password' => $request->validated('password')]);
        $request->session()->regenerate();

        return redirect()->route('profile.edit')->with('status', $hadPassword ? 'Password changed.' : 'Password set. You can now also sign in with your email.');
    }
}
