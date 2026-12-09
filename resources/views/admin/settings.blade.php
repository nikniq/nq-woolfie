@extends('layouts.app')

@section('title', 'Settings — Admin')

@section('content')
<section class="admin">
    <h2>Settings</h2>
    @include('admin._nav')
    <form method="post" action="{{ route('admin.settings.update') }}" class="admin-settings">
        @csrf @method('PUT')
        <label for="announcement">Announcement banner <small>(shown on every page; leave empty to hide)</small></label>
        <textarea id="announcement" name="announcement" rows="2" maxlength="300">{{ old('announcement', $announcement) }}</textarea>
        @error('announcement') <p class="error">{{ $message }}</p> @enderror
        <input type="hidden" name="signups_open" value="0">
        <label><input type="checkbox" name="signups_open" value="1" @checked(old('signups_open', $signupsOpen))> New players can sign up (email, Google and NikNiq)</label>
        <p><small>Existing players can always sign in. From a terminal: <code>./cx.sh 53</code>–<code>55</code>.</small></p>
        <button type="submit">Save settings</button>
    </form>
</section>
@endsection
