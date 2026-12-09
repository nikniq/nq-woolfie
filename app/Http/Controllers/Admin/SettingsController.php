<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Setting;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class SettingsController extends Controller
{
    public function index(): View
    {
        return view('admin.settings', ['announcement' => Setting::announcement(), 'signupsOpen' => Setting::signupsOpen()]);
    }

    public function update(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'announcement' => ['nullable', 'string', 'max:300'],
            'signups_open' => ['boolean'],
        ]);

        Setting::put(Setting::ANNOUNCEMENT, trim((string) ($data['announcement'] ?? '')));
        Setting::put(Setting::SIGNUPS_OPEN, $request->boolean('signups_open') ? '1' : '0');

        return back()->with('status', 'Settings saved.');
    }
}
