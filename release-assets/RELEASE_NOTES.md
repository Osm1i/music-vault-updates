# Music Vault v9.29.0 — Spotlight search and smarter listening controls

## New listening experience
- Adds a fast Spotlight-style search for songs, albums and artists, opened from Home or with Ctrl/Cmd+K (also /).
- Adds direct play, add-to-queue and album/artist open actions, all scoped to the active profile's existing library.
- Adds a sleep timer with 15, 30, 45, 60 and 90 minute presets, plus an end-of-song option.
- Fades audio over 12 seconds before pausing when the sleep timer expires.

## Preservation and safety
- Additive UI layer only: the existing audio element, playback engine, queue, EQ, profiles, library APIs, Android touch support, service worker and updater are not replaced.
- Reapplies the idempotent 9.28 single-track album fix before installing the new layer.
- Installer preflights source anchors, backs up the touched files and SQLite database, verifies checksums, restarts the service, smoke-tests core endpoints/assets and rolls back on failure.
- CI runs the existing single-album regression test, new experience tests and install/forced-rollback simulation before publishing.

- Release package is self-contained; the album compatibility layer and its regression fixtures ship together with the new experience layer.
