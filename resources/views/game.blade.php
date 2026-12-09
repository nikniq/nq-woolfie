@extends('layouts.app')

@section('title', config('app.name').' — Play')

@section('content')
<div id="gameWrap"
     data-levels-url="{{ route('api.levels.index') }}"
     data-runs-url="{{ route('api.runs.store') }}"
     data-campaigns-url="{{ route('api.campaigns.store') }}"
     data-daily-url="{{ route('api.daily.show') }}"
     @auth data-user-name="{{ auth()->user()->name }}" data-save-url="{{ route('save.show') }}" @endauth
     data-sounds='@json($sounds)'>
    <div id="stage">
        <canvas id="game" width="640" height="320"></canvas>
        <button type="button" id="fullscreenBtn" title="Full screen (V)" aria-label="Toggle full screen" aria-pressed="false">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path class="fs-enter" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="2"/><path class="fs-exit" d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" fill="none" stroke="currentColor" stroke-width="2"/></svg>
        </button>
        <div id="pauseMenu" hidden>
            <h3>Paused</h3>
            <button type="button" data-menu="resume">Resume</button>
            <button type="button" data-menu="restart">Restart room</button>
            <button type="button" data-menu="fullscreen">Full screen</button>
            <button type="button" data-menu="guide">Guide arrow: <span id="menuGuide">on</span></button>
            <button type="button" data-menu="quit">Save &amp; quit to title</button>
            <label>Effects <input type="range" id="volSfx" min="0" max="100" value="100"></label>
            <label>Music <input type="range" id="volMusic" min="0" max="100" value="100"></label>
            <p class="muted small">P or Esc resumes.</p>
        </div>
        <div id="touch" aria-label="Touch controls">
            <div id="stick" aria-label="Move"><div id="knob"></div></div>
            <div id="actions">
                <button type="button" data-action="sprint" aria-label="Sprint" aria-pressed="false">Run</button>
                <button type="button" data-action="use" aria-label="Use">E</button>
                <button type="button" data-action="stone" aria-label="Throw stone">Stone</button>
                <button type="button" data-action="grenade" aria-label="Throw grenade">Bomb</button>
                <button type="button" data-action="fire" aria-label="Fire">Fire</button>
                <button type="button" data-action="pause" aria-label="Pause">II</button>
            </div>
        </div>
    </div>
    <div id="hud">
        <div id="status">Arrows / WASD move, Shift sprints (noisy), F fires, Q throws a stone, G a grenade, E knocks out a guard from behind, takes a uniform from a body or carries it. Crates hide you. P pauses, M map, H guide, R twice restarts the room, V full screen. Gamepad works too.</div>
        <div id="controls">
            <div id="levelLabel">Level <span id="level">1</span> / {{ $levelCount }}</div>
            <div id="timer">0.0s</div>
        </div>
        <div id="best" class="muted"></div>
        <div id="controls">
            <div>Score <strong id="score">0</strong></div>
            <div>Lives <span id="lives">♥♥♥</span></div>
            <label><input type="checkbox" id="sound" checked> SFX</label>
            <label id="music"><input type="checkbox" id="musicToggle" checked> Music</label>
        </div>
        @auth
            <label class="field">Playing as
                <input type="text" id="playerName" value="{{ auth()->user()->name }}" readonly>
            </label>
        @else
            <label class="field">Name <a class="muted small" href="{{ route('register') }}">(register to save progress)</a>
                <input type="text" id="playerName" maxlength="24" placeholder="Anonymous" autocomplete="nickname">
            </label>
        @endauth
        <div id="objectives"></div>
        <div id="weapon">Unarmed</div>
        <div id="castleWrap">
            <div class="label">Castle map <span class="muted">(M for full view)</span></div>
            <canvas id="castle" width="260" height="190"></canvas>
        </div>
        <div id="info"></div>
        <details id="legend">
            <summary>New here? How to play</summary>
            <ol>
                <li>Find the <strong>key</strong>, then take the <strong>stairs</strong>. The green arrow points the way (H turns it off).</li>
                <li>Stay out of the guards' <strong>light cones</strong>. The eye over a guard fills while it can see you; step away before it turns red.</li>
                <li>Stand still on <strong>crates</strong> to hide. Walking is quiet, sprinting (Shift) is loud.</li>
                <li>Q throws a <strong>stone</strong> to lure a guard away.</li>
                <li>Reach the <strong>war plans</strong> in the last room, then come back to the gate where you started.</li>
            </ol>
            <p class="muted">Easy mode gives five lives, guards that never shoot, and you keep your key and gold when caught. Pick the difficulty with 1, 2, 3 on the title screen.</p>
        </details>
        <button id="restart" type="button">Restart level</button>
    </div>
</div>
@endsection
