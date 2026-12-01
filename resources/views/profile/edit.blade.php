@extends('layouts.app')

@section('title', 'Your profile — '.config('app.name'))

@section('content')
<section class="auth-form profile-form">
    <h2>Your profile</h2>
    <p class="muted">Your player name is shown on the leaderboard and your <a href="{{ route('player', $user->name) }}">public profile</a>. Your email is never shown.</p>

    <form method="post" action="{{ route('profile.update') }}">
        @csrf @method('PUT')
        <label class="field">Player name
            <input type="text" name="name" value="{{ old('name', $user->name) }}" maxlength="24" required autocomplete="nickname">
        </label>
        @error('name')<p class="error">{{ $message }}</p>@enderror
        <p class="muted small">Changing it moves your scores, campaigns and achievements to the new name.</p>
        <label class="field">Email
            <input type="email" name="email" value="{{ old('email', $user->email) }}" required autocomplete="email">
        </label>
        @error('email')<p class="error">{{ $message }}</p>@enderror
        @if ($user->password)
            <label class="field">Current password <span class="muted small">(only needed to change your email)</span>
                <input type="password" name="current_password" autocomplete="current-password">
            </label>
            @error('current_password')<p class="error">{{ $message }}</p>@enderror
        @endif
        <button type="submit">Save profile</button>
    </form>

    <h3>{{ $user->password ? 'Change password' : 'Set a password' }}</h3>
    @unless ($user->password)
        <p class="muted small">You signed in with {{ $user->google_id ? 'Google' : 'NikNiq' }}. Set a password to also sign in with your email.</p>
    @endunless
    <form method="post" action="{{ route('profile.password') }}">
        @csrf @method('PUT')
        @if ($user->password)
            <label class="field">Current password
                <input type="password" name="current_password" required autocomplete="current-password">
            </label>
            @error('current_password', 'password')<p class="error">{{ $message }}</p>@enderror
        @endif
        <label class="field">New password
            <input type="password" name="password" required autocomplete="new-password">
        </label>
        @error('password', 'password')<p class="error">{{ $message }}</p>@enderror
        <label class="field">Confirm new password
            <input type="password" name="password_confirmation" required autocomplete="new-password">
        </label>
        <button type="submit">{{ $user->password ? 'Change password' : 'Set password' }}</button>
    </form>

    <p class="muted small">Signed in with: {{ collect(['Google' => $user->google_id, 'NikNiq' => $user->nikniq_id, 'email and password' => $user->password])->filter()->keys()->join(', ') }} · Member since {{ $user->created_at?->format('j M Y') }}</p>
</section>
@endsection
