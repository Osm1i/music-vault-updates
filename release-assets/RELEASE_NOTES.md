# Music Vault v9.35.0 — complete iBaila-style interface replacement

## New interface
- Replaces the visible Music Vault page with a new responsive interface modeled on the supplied iBaila reference screens. This is a full visible-page replacement, not an overlay skin.
- Rebuilds the phone and desktop navigation, home/listening screens, library grid, album and artist views, playlists, search, favorites, profile view, mini-player and expanded player.
- Adds animated cover presentation, album-art color sampling and ambient lighting, depth/cover movement, glass-like player surfaces, smooth screen transitions, animated playback states and synchronized lyric highlighting when timed lyrics are available.
- Keeps the existing Music Vault audio engine and backend endpoints available in a hidden compatibility runtime while the new interface owns the visible document.

## Existing data and compatibility
- Preserves the existing music files, database, profile identities, favorites, playlists, listening history, queue, downloads, lyrics, video collection, Studio routes, storage settings and updater.
- Uses the existing library, artwork, streaming, playlist, profile, search and download APIs instead of introducing a second music database.
- Supports direct upgrades from Music Vault 9.29.0 or later.
- Backs up the touched page, new assets and installed-version marker. The installer performs service and HTTP health checks and restores the previous page/assets/marker if installation fails.

## Validation
- Includes regression tests for full-page replacement, retained player compatibility, idempotent patching, successful installation, served assets and rollback on service restart failure.
- Package checksums are verified before installation.

---

# Music Vault v9.34.0 — LumaBeat installer reliability repair

## Update installation repair
- Adds package checksum verification, staged template patching, atomic file replacement and persistent failure diagnostics.
- Validates the actual Music Vault home page and both LumaBeat assets after restart. It no longer fails solely because an unrelated /api/status endpoint is unavailable.
- Writes a diagnostic log to /var/log/music-vault-update-9.34.0.log and prints the backup and log paths on failure.
- Automatically restores the template, LumaBeat assets and version marker if service restart or page/asset health checks fail.
- Adds end-to-end CI simulations for successful installation, service restart failure and HTTP health-check rollback before release publication.

## Existing app and data remain in place
- LumaBeat remains the in-place Music Vault interface, not a separate app.
- The installer does not replace the Music Vault backend, database, music files, profiles, playlists, favorites, history, queue, EQ, download system, existing routes or service worker.
- Supports direct installation over Music Vault 9.29.0 or newer.

---

# Music Vault v9.33.0 — LumaBeat interface redesign

## LumaBeat is the new Music Vault interface
- Rebrands the existing Music Vault application as LumaBeat. This is an in-place interface redesign, not a separate Electron app or a second music service.
- Adds a selectable Desktop / Phone mode switch in the top bar. The choice is saved per browser/device and can be changed at any time.
- Adds a touch-first phone navigation bar and compact player layout, including safe-area spacing for modern phones.
- Applies the LumaBeat dark visual system, purple/teal accent lighting, redesigned controls, surfaces and player styling.

## Existing app stays connected
- Uses the existing Music Vault library, downloaded songs, artwork, profiles, favorites, playlists, listening history, queue, EQ, downloads, search, lyrics, videos, Studio, storage configuration and updater.
- Does not copy, migrate, reset or replace music files or the application database.
- Adds only two static presentation assets and a small template include; existing backend routes, audio engine, profile logic, APIs, service worker and downloader remain in place.

## Safety and compatibility
- Supports direct installation over Music Vault 9.29.0 or newer.
- Backs up only the touched template, LumaBeat assets and installed-version marker; rolls back those files automatically if restart or health checks fail.
- CI tests idempotent template patching, JavaScript/Python/Bash syntax, Desktop/Phone mode controls, safe-area layout rules and ZIP integrity.

---

# Music Vault v9.32.0 — Universal Studio, Music Videos & Responsive Experience

## One upgrade across phone, tablet and desktop
- Turns Studio and Music Videos into normal Music Vault screens, not a desktop-only mode. Both are available in the mobile app; wider screens receive a multi-column Studio layout.
- Adds responsive Home shortcuts, navigation actions, tablet/desktop layouts, safe-area spacing and landscape/mobile refinements.
- Adds a live clock, theme presets, optional wallpaper, Now Playing panel and quick controls connected to the existing Music Vault audio element.
- Adds a single search launcher for Spotify, YouTube, SoundCloud and Apple Music. Provider searches open the corresponding service; authentication and playback remain governed by each provider.

## YouTube Music Videos
- Paste and save YouTube watch, short, Shorts, live or embed links in a separate Music Videos collection.
- Retrieves title, channel and thumbnail metadata using YouTube oEmbed, with a safe fallback when metadata is unavailable.
- Uses YouTube's official embedded player; videos stay as saved link/metadata entries and are not downloaded or converted into audio.
- Adds profile-scoped video collections and playlists with add, play, remove and delete actions.
- Starting a video pauses Music Vault audio; closing the video does not unexpectedly resume audio. YouTube embed, region, account and browser restrictions still apply.

## Direct upgrade and preservation
- Supports direct upgrades from 9.29.0, 9.30.0 or 9.31.0; it does not require installing 9.30 first.
- Adds new routes, tables, scripts and styles without replacing the existing audio engine, queue, EQ, library, account/profile data, playlists, favorites, Android touch support, PWA or service worker.
- Takes backups of the source, template, new module/assets, database and version marker; checksums the package, health-checks the running app and new APIs, and rolls back on failure.
- CI tests YouTube URL validation, video/profile isolation, playlists, patch idempotency, direct-9.29 compatibility, rollback safeguards, responsive layout rules, JavaScript/Python/Bash syntax and ZIP integrity.

---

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
