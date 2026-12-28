# Music Vault 9.36.0 — iBaila interface rebuild

This release continues the complete visible interface replacement introduced in 9.35.0 while keeping the Music Vault backend and data model.

## Included
- One responsive app shell with touch-safe navigation, one mini-player and one expanded player.
- Existing profile-scoped music library, albums, artists, songs, playlists, favorites and listening history.
- Dedicated Music Videos: save YouTube URLs, fetch available title/channel/thumbnail metadata, play through YouTube's official embedded player, create profile-scoped video playlists, add/remove videos and delete playlists.
- Music Studio: live clock/date, current-track status and controls, visual themes, device-local custom wallpaper and search links for Spotify, YouTube, SoundCloud and Apple Music.
- Settings screen showing server connectivity, music storage destination and download-queue status.
- Inline legacy-runtime visibility guard so the old duplicate interface cannot reappear if the replacement stylesheet is unavailable or stale.
- Checksum verification, timestamped backup, health checks and automatic rollback.

## Preservation
The original audio engine, audio element, updater, service worker, backend routes, database, profiles, music files, download system, EQ and playback queue remain in place. Music Videos uses the profile-scoped routes and tables introduced by the existing 9.32 update.

## Install
Music Vault → Settings → Update Center → Check for updates → Install update.
