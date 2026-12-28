# Music Vault 9.32.0 — Responsive Studio + YouTube Music Videos

This is an additive update for Music Vault installations on **9.29.0 or later**. It does not require installing 9.30.0 first.

## Included

- Music Studio as an ordinary in-app screen on phone, tablet and desktop, with a live clock/date, theme presets, optional local wallpaper and current-track controls.
- Unified music-service search launcher for Spotify, YouTube, SoundCloud and Apple Music. It creates provider search links; provider login, subscriptions and playback remain controlled by each provider.
- A dedicated YouTube Music Videos screen available from Home, the desktop sidebar and the app's top actions.
- Save supported YouTube URLs, show title/channel/thumbnail metadata, watch with the official embedded player, and manage profile-scoped video playlists.
- Responsive layout breakpoints for wide desktop, tablet, phone, narrow phone and short landscape screens.

## Preservation

The update leaves the current audio element, playback functions, queue, EQ, current playlist/history/favorites, service worker, Android touch files and existing mobile navigation in place. Videos use YouTube's embedded player and pause Music Vault audio when a video starts. Closing a video does not automatically resume audio. YouTube may disable embedding or impose region, age, account and browser restrictions.

## Install

Open Music Vault → Settings → Update Center → Check for updates → Install update. The package supports direct upgrade from 9.29.0, 9.30.0, 9.31.0 and 9.32.0. The installer verifies SHA-256 checksums, runs local regressions, takes a timestamped backup and online SQLite backup, smoke-tests the running app and new APIs, and rolls back code and database if a check fails.
