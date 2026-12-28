# Music Vault 9.35.0 — iBaila interface replacement

This release replaces the visible Music Vault page with a new iBaila-inspired experience based on the supplied phone screenshots. It is not a CSS overlay or a recolor of the previous interface.

## What changes

- New shell, navigation, library categories, two-column recent album cards, search, favorites, profile switcher, queue drawer, mini-player and expanded player.
- Black/olive glass surfaces with warm gold accents, artwork-driven ambient color, cover-flow depth, moving album covers, responsive transitions, and safe-area-aware phone controls.
- Optional audio-frequency visualization through `HTMLMediaElement.captureStream()` when the browser supports it; playback remains on the existing Music Vault audio element. Browsers without that feature use a lightweight CSS visualizer.
- Synced LRC lyrics are highlighted against the existing local lyrics endpoint.
- New interface connects to the existing profile-scoped library, favorites, playlists, history, artwork, streaming, upload and download-queue APIs.

## Preservation model

The original Music Vault body and scripts are preserved in an off-screen compatibility runtime. The existing audio element, playback engine, API functions, updater, service worker, database, profiles, music files, playlists, favorites, queue, EQ, download system and backend routes are not replaced. The original CSS is removed from the visible document so the old design cannot bleed through. The new shell owns the visible experience.

No music files or database rows are migrated or reset.

## Install

Open Music Vault → Settings → Update Center → Check for updates → Install update.

The installer verifies package checksums, backs up the touched template/assets/version marker, stages the new page, restarts the existing service, checks the home page and both new assets, and rolls back on failure.
