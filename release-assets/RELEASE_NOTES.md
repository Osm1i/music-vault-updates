# Music Vault v9.30.0 — reliable playback and smoother performance

## Playback reliability
- The player now shows the playing state only after audio confirms playback, with a visible loading state while a track starts.
- Adds two bounded recovery attempts for interrupted or stalled streams, plus stale-track guards so an earlier selection cannot take over a newer one.
- Records listening history only after playback actually begins.
- Shows clearer feedback for browser playback restrictions and unavailable or unsupported media.

## Performance
- Reduces idle status polling from every 15 seconds to every 45 seconds.
- Reduces recent-album refreshes to every 90 seconds while idle.
- Uses 6-second status and 20-second recent-content refreshes during active downloads or scans.
- Pauses scheduled polling while the app is backgrounded and refreshes when it becomes visible again.

## Preservation and safety
- Keeps the existing audio element, playback engine, queue, EQ/WebAudio, profiles, playlists, favorites, library APIs, Android touch support, PWA/service worker and in-app updater.
- Preserves Spotlight search, Sleep Timer and the 9.28 single-track album behavior.
- Installer backs up source, template, database and version; checks package checksums; smoke-tests the app, status API and assets; and rolls back on failure.
- CI runs the album regression, 9.29 listening-layer regression, 9.30 playback tests and installer rollback simulation before publishing.

