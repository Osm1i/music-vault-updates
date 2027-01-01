# Music Vault 9.38.0 — Clean Frontend & Playback Recovery

Replaces the entire legacy browser document instead of wrapping old UI and executing its scripts. Only the new controller and feature module run; one native audio element owns playback. Home opens first with album artwork, an update dialog calling the existing verified update service, uploads, search, and library access. Mobile has a unified dock and real touch targets; desktop retains sidebar navigation. All server code, database, profiles, downloads and music files are preserved.

- Direct playback from the existing range-capable /api/stream/<id> endpoint during the tap, queue navigation, media-session controls and playback history.
- Artwork uses the server's /api/art route and retries artist/album when a folder lookup fails.
- Bounded library requests and pagination; no competing legacy scripts.
- Retire stale Music Vault caches; package assets versioned.
- Install with checksum verification, backup, startup HTTP checks and automatic rollback on failure. Check sample audio stream headers and artwork on the target, without moving or modifying media.
- Regression tested with a mobile and desktop Chromium viewport, synthetic silent audio, artwork, queue controls and verified update dialog. Actual Safari, the physical USB drive and existing updater services still require server/device testing.
