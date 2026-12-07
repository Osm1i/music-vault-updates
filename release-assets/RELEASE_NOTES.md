# Music Vault v9.31.0 — Desktop Studio + YouTube Music Videos

## Desktop Studio
- Adds a dedicated desktop dashboard for wide screens with a live clock/date, animated ambient theme presets, optional local wallpaper and a Now Playing card.
- Connects desktop playback controls and visualization to the existing Music Vault audio player without replacing the audio engine, queue or EQ.
- Adds a universal provider search launcher for Spotify, YouTube, SoundCloud and Apple Music. Searches open each provider's own results page; provider-specific sign-in or playback remains subject to that service's rules.

## YouTube Music Videos
- Adds a separate Music Videos library that accepts standard YouTube watch, short, Shorts, live and embed links.
- Retrieves title, channel and thumbnail metadata through YouTube oEmbed, with a safe fallback when metadata is unavailable.
- Plays videos using YouTube's official embedded player; videos are saved as link/metadata records, not downloaded or converted to audio.
- Adds profile-scoped video libraries and playlists, with add, remove and delete controls.
- Exposes the Videos library on mobile while keeping Desktop Studio optimized for wider screens.
- Starting a video explicitly pauses Music Vault audio. Closing the video does not unexpectedly resume audio; YouTube region, embed, account and browser restrictions still apply.

## Preservation and safety
- Adds only new database tables and new route/static files; the existing audio element, playback engine, queue, EQ, profiles, playlists, favorites, Android touch assets, PWA/service worker and updater remain in place.
- Installer requires the existing 9.30.0 foundation, backs up the app/template/database/version, verifies SHA-256 checksums, smoke-tests the live app and new API, and restores the backup on failure.
- CI checks YouTube URL validation, profile isolation, video playlist behavior, patch idempotency, Python/JavaScript/Bash syntax and package integrity.

---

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
