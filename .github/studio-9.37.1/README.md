# Music Vault 9.37.1 • Listening room

Fixes the Invalid runtime upgrade error when comments or extra scripts separate the old player and interface. Validates the audio element before replacing the template.
Choose Phone or Desktop. Library now offers direct MP3 uploads, Videos and Live captions. The existing profile library, import queue and audio engine remain in place. The Studio uses your collection without Spotify or Apple Music links.

Play a library song and open Live captions. Attach a matching MP4 to switch between video and library audio at the same elapsed time. Matching edits give the best sync. Attachments and generated captions are local to this device, site and profile. Browser storage can be cleared. Existing timed lines are preferred. Enable Auto to generate missing captions whenever you open the listening room. Keep it open while processing. You can tap a line to seek or adjust timing in quarter-second increments.

Transcription uses Whisper Tiny via Transformers.js in a browser worker. The first run needs a network connection for model and runtime files from Hugging Face and jsDelivr. Audio stays on your device after streaming from your vault. Long tracks may exceed mobile memory. Singing, instrumentals and overlapping voices can produce incorrect words or timing.

YouTube playback uses the official embed with available captions and requires the existing video routes. Some videos disallow embeds. No YouTube audio extraction. Requires the existing Music Vault backend and updater from 9.29 or later. Backups and rollback included.
