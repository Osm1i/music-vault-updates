"""Additive, profile-scoped YouTube music-video routes for Music Vault."""
from __future__ import annotations

import re
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import parse_qs, quote, urlparse

import requests
from flask import jsonify, request

_VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_MEMBER = re.compile(r"^[^\x00-\x1f]{1,80}$")


def parse_youtube_video_id(value: str) -> str | None:
    """Accept only standard YouTube watch, short, embed, shorts and live URLs."""
    try:
        parsed = urlparse(str(value or "").strip())
        host = (parsed.hostname or "").lower().rstrip(".")
        if not (host == "youtu.be" or host == "youtube.com" or host.endswith(".youtube.com") or host == "youtube-nocookie.com" or host.endswith(".youtube-nocookie.com")):
            return None
        parts = [part for part in parsed.path.split("/") if part]
        video_id = None
        if host == "youtu.be":
            video_id = parts[0] if parts else None
        elif parsed.path == "/watch":
            video_id = parse_qs(parsed.query).get("v", [None])[0]
        elif len(parts) >= 2 and parts[0] in {"embed", "shorts", "live", "v"}:
            video_id = parts[1]
        if video_id and _VIDEO_ID.fullmatch(video_id):
            return video_id
    except Exception:
        return None
    return None


def _open_db(db_path: Path):
    conn = sqlite3.connect(str(db_path), timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=15000")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


@contextmanager
def _db(db_path: Path):
    conn = _open_db(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _resolve_member(conn, raw_member: str | None) -> str | None:
    candidate = str(raw_member or "Owner").strip()
    if not _MEMBER.fullmatch(candidate):
        return None
    try:
        row = conn.execute(
            "SELECT name FROM family_members WHERE lower(name)=lower(?) LIMIT 1",
            (candidate,),
        ).fetchone()
        return row["name"] if row else None
    except sqlite3.OperationalError:
        # Allows the route module's isolated tests and legacy installations to
        # run before the family-members table exists; the production app has it.
        return candidate


def _video_dict(row):
    return {
        "id": row["id"],
        "youtube_id": row["youtube_id"],
        "url": row["url"],
        "title": row["title"],
        "channel": row["channel"],
        "thumbnail_url": row["thumbnail_url"],
        "created_at": row["created_at"],
    }


def _youtube_metadata(video_id: str):
    canonical_url = f"https://www.youtube.com/watch?v={video_id}"
    fallback = {
        "title": "YouTube music video",
        "channel": "YouTube",
        "thumbnail_url": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
    }
    try:
        response = requests.get(
            "https://www.youtube.com/oembed?url=" + quote(canonical_url, safe="") + "&format=json",
            headers={"User-Agent": "MusicVault/9.31 (+https://github.com/Osm1i/music-vault-updates)"},
            timeout=(2, 4),
        )
        response.raise_for_status()
        data = response.json()
        title = str(data.get("title") or fallback["title"]).strip()[:240]
        channel = str(data.get("author_name") or fallback["channel"]).strip()[:120]
        thumbnail = str(data.get("thumbnail_url") or fallback["thumbnail_url"]).strip()
        # Only accept HTTPS thumbnails returned by YouTube itself.
        thumb_host = (urlparse(thumbnail).hostname or "").lower()
        if urlparse(thumbnail).scheme != "https" or not (thumb_host == "ytimg.com" or thumb_host.endswith(".ytimg.com")):
            thumbnail = fallback["thumbnail_url"]
        return {"title": title, "channel": channel, "thumbnail_url": thumbnail}
    except Exception:
        return fallback


def register_music_video_routes(app, db_path):
    """Register routes and create only the new additive table."""
    database = Path(db_path)
    database.parent.mkdir(parents=True, exist_ok=True)
    with _db(database) as conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS mv_music_videos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                member TEXT NOT NULL,
                youtube_id TEXT NOT NULL,
                url TEXT NOT NULL,
                title TEXT NOT NULL,
                channel TEXT NOT NULL,
                thumbnail_url TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(member, youtube_id)
            )"""
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_mv_music_videos_member_created ON mv_music_videos(member, created_at DESC)")
        conn.execute(
            """CREATE TABLE IF NOT EXISTS mv_music_video_playlists (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                member TEXT NOT NULL,
                name TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(member, name)
            )"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS mv_music_video_playlist_items (
                playlist_id INTEGER NOT NULL REFERENCES mv_music_video_playlists(id) ON DELETE CASCADE,
                video_id INTEGER NOT NULL REFERENCES mv_music_videos(id) ON DELETE CASCADE,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY(playlist_id, video_id)
            )"""
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_mv_music_video_playlist_member ON mv_music_video_playlists(member, created_at DESC)")
        conn.commit()

    @app.get("/api/music-videos")
    def mv_music_videos_list():
        with _db(database) as conn:
            member = _resolve_member(conn, request.args.get("member"))
            if member is None:
                return jsonify({"error": "That listening profile was not found."}), 404
            rows = conn.execute(
                "SELECT * FROM mv_music_videos WHERE member=? ORDER BY created_at DESC, id DESC LIMIT 500",
                (member,),
            ).fetchall()
        return jsonify({"items": [_video_dict(row) for row in rows], "total": len(rows), "member": member})

    @app.post("/api/music-videos")
    def mv_music_videos_add():
        payload = request.get_json(silent=True) or {}
        raw_url = str(payload.get("url") or "").strip()
        if len(raw_url) > 2048:
            return jsonify({"error": "That YouTube link is too long."}), 400
        video_id = parse_youtube_video_id(raw_url)
        if not video_id:
            return jsonify({"error": "Paste a valid YouTube watch, youtu.be, Shorts, live or embed link."}), 400
        with _db(database) as conn:
            member = _resolve_member(conn, payload.get("member"))
            if member is None:
                return jsonify({"error": "That listening profile was not found."}), 404
            existing = conn.execute(
                "SELECT * FROM mv_music_videos WHERE member=? AND youtube_id=?",
                (member, video_id),
            ).fetchone()
            if existing is not None:
                return jsonify({"item": _video_dict(existing), "duplicate": True}), 200
        metadata = _youtube_metadata(video_id)
        canonical_url = f"https://www.youtube.com/watch?v={video_id}"
        with _db(database) as conn:
            # Revalidate the profile before writing in case a profile was removed
            # while the external metadata request was in flight.
            member = _resolve_member(conn, member)
            if member is None:
                return jsonify({"error": "That listening profile was not found."}), 404
            was_duplicate = conn.execute(
                "SELECT 1 FROM mv_music_videos WHERE member=? AND youtube_id=?",
                (member, video_id),
            ).fetchone() is not None
            conn.execute(
                """INSERT OR IGNORE INTO mv_music_videos
                   (member, youtube_id, url, title, channel, thumbnail_url)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (member, video_id, canonical_url, metadata["title"], metadata["channel"], metadata["thumbnail_url"]),
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM mv_music_videos WHERE member=? AND youtube_id=?",
                (member, video_id),
            ).fetchone()
        return jsonify({"item": _video_dict(row), "duplicate": was_duplicate}), 200

    @app.delete("/api/music-videos/<int:video_row_id>")
    def mv_music_videos_delete(video_row_id):
        with _db(database) as conn:
            member = _resolve_member(conn, request.args.get("member"))
            if member is None:
                return jsonify({"error": "That listening profile was not found."}), 404
            cursor = conn.execute(
                "DELETE FROM mv_music_videos WHERE id=? AND member=?",
                (video_row_id, member),
            )
            conn.commit()
        if cursor.rowcount == 0:
            return jsonify({"error": "Video not found in this profile."}), 404
        return jsonify({"ok": True, "id": video_row_id})


    @app.get("/api/music-video-playlists")
    def mv_music_video_playlists_list():
        with _db(database) as conn:
            member = _resolve_member(conn, request.args.get("member"))
            if member is None:
                return jsonify({"error": "That listening profile was not found."}), 404
            playlists = conn.execute(
                "SELECT * FROM mv_music_video_playlists WHERE member=? ORDER BY name COLLATE NOCASE",
                (member,),
            ).fetchall()
            items = []
            for playlist in playlists:
                videos = conn.execute(
                    """SELECT v.* FROM mv_music_videos v
                       JOIN mv_music_video_playlist_items pi ON pi.video_id=v.id
                       WHERE pi.playlist_id=? AND v.member=?
                       ORDER BY pi.created_at, pi.video_id""",
                    (playlist["id"], member),
                ).fetchall()
                items.append({
                    "id": playlist["id"],
                    "name": playlist["name"],
                    "created_at": playlist["created_at"],
                    "videos": [_video_dict(row) for row in videos],
                    "total": len(videos),
                })
        return jsonify({"items": items, "total": len(items), "member": member})

    @app.post("/api/music-video-playlists")
    def mv_music_video_playlists_create():
        payload = request.get_json(silent=True) or {}
        name = str(payload.get("name") or "").strip()
        if not name or len(name) > 80 or any(ord(ch) < 32 for ch in name):
            return jsonify({"error": "Playlist names must be 1–80 characters."}), 400
        with _db(database) as conn:
            member = _resolve_member(conn, payload.get("member"))
            if member is None:
                return jsonify({"error": "That listening profile was not found."}), 404
            exists = conn.execute(
                "SELECT 1 FROM mv_music_video_playlists WHERE member=? AND lower(name)=lower(?)",
                (member, name),
            ).fetchone()
            if exists:
                return jsonify({"error": "That playlist already exists in this profile."}), 409
            cursor = conn.execute(
                "INSERT INTO mv_music_video_playlists(member, name) VALUES (?, ?)",
                (member, name),
            )
            playlist_id = cursor.lastrowid
        return jsonify({"ok": True, "id": playlist_id, "name": name}), 201

    @app.post("/api/music-video-playlists/<int:playlist_id>/items")
    def mv_music_video_playlists_add_item(playlist_id):
        payload = request.get_json(silent=True) or {}
        try:
            video_id = int(payload.get("video_id"))
        except (TypeError, ValueError):
            return jsonify({"error": "Choose a saved video first."}), 400
        with _db(database) as conn:
            member = _resolve_member(conn, payload.get("member"))
            if member is None:
                return jsonify({"error": "That listening profile was not found."}), 404
            playlist = conn.execute(
                "SELECT id FROM mv_music_video_playlists WHERE id=? AND member=?",
                (playlist_id, member),
            ).fetchone()
            video = conn.execute(
                "SELECT id FROM mv_music_videos WHERE id=? AND member=?",
                (video_id, member),
            ).fetchone()
            if playlist is None or video is None:
                return jsonify({"error": "The video or playlist was not found in this profile."}), 404
            cursor = conn.execute(
                "INSERT OR IGNORE INTO mv_music_video_playlist_items(playlist_id, video_id) VALUES (?, ?)",
                (playlist_id, video_id),
            )
            added = cursor.rowcount == 1
        return jsonify({"ok": True, "added": added})

    @app.delete("/api/music-video-playlists/<int:playlist_id>")
    def mv_music_video_playlists_delete(playlist_id):
        with _db(database) as conn:
            member = _resolve_member(conn, request.args.get("member"))
            if member is None:
                return jsonify({"error": "That listening profile was not found."}), 404
            cursor = conn.execute(
                "DELETE FROM mv_music_video_playlists WHERE id=? AND member=?",
                (playlist_id, member),
            )
            conn.commit()
        if cursor.rowcount == 0:
            return jsonify({"error": "Playlist not found in this profile."}), 404
        return jsonify({"ok": True, "id": playlist_id})

    return app
