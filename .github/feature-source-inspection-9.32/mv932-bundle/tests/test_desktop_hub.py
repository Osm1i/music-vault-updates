"""Isolated profile-scope and YouTube-link tests for Music Vault 9.32 routes."""
import sqlite3
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch


class FakeRequest:
    args = {}
    payload = {}
    def get_json(self, silent=False):
        return dict(self.payload)


class FakeApp:
    def __init__(self):
        self.routes = {}
    def get(self, path): return self._register(path)
    def post(self, path): return self._register(path)
    def delete(self, path): return self._register(path)
    def _register(self, path):
        def decorator(fn):
            self.routes[(path, fn.__name__)] = fn
            return fn
        return decorator


flask_stub = types.ModuleType("flask")
flask_stub.request = FakeRequest()
flask_stub.jsonify = lambda value: value
sys.modules["flask"] = flask_stub

requests_stub = types.ModuleType("requests")
def _no_network(*args, **kwargs):
    raise RuntimeError("Network disabled in unit tests")
requests_stub.get = _no_network
sys.modules["requests"] = requests_stub

from musicvault_desktop_routes import parse_youtube_video_id, register_music_video_routes


class FakeResponse:
    def raise_for_status(self): return None
    def json(self):
        return {
            "title": "Test Music Video",
            "author_name": "Test Channel",
            "thumbnail_url": "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
        }


class MusicVideoRouteTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = Path(self.tmp.name) / "musicvault.db"
        conn = sqlite3.connect(self.db)
        try:
            conn.execute("CREATE TABLE family_members (id INTEGER PRIMARY KEY, name TEXT UNIQUE)")
            conn.executemany("INSERT INTO family_members(name) VALUES (?)", [("Owner",), ("Guest",)])
            conn.commit()
        finally:
            conn.close()
        self.app = FakeApp()
        register_music_video_routes(self.app, self.db)
        self.request = flask_stub.request
        self.request.args = {}
        self.request.payload = {}

    def tearDown(self): self.tmp.cleanup()

    def call(self, endpoint, args=None, payload=None, route_args=()):
        self.request.args = dict(args or {})
        self.request.payload = dict(payload or {})
        return self.app.routes[(endpoint[0], endpoint[1])](*route_args)

    def test_supported_youtube_url_shapes(self):
        expected = "dQw4w9WgXcQ"
        samples = [
            "https://www.youtube.com/watch?v=" + expected,
            "https://youtu.be/" + expected,
            "https://www.youtube.com/shorts/" + expected,
            "https://youtube.com/embed/" + expected,
            "https://music.youtube.com/watch?v=" + expected,
            "https://www.youtube.com/live/" + expected,
            "https://www.youtube-nocookie.com/embed/" + expected,
        ]
        for sample in samples:
            self.assertEqual(parse_youtube_video_id(sample), expected, sample)

    def test_rejects_non_youtube_and_malformed_urls(self):
        for sample in [
            "https://evil.example/watch?v=dQw4w9WgXcQ",
            "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
            "javascript:alert(1)",
            "https://www.youtube.com/watch?v=short",
            "https://www.youtube.com/playlist?list=PL123",
            "",
        ]:
            self.assertIsNone(parse_youtube_video_id(sample), sample)

    @patch("musicvault_desktop_routes.requests.get", return_value=FakeResponse())
    def test_add_list_dedupe_and_profile_isolation(self, mocked_get):
        post = ("/api/music-videos", "mv_music_videos_add")
        added, status = self.call(post, payload={"member":"Owner", "url":"https://youtu.be/dQw4w9WgXcQ"})
        self.assertEqual(status, 200)
        self.assertFalse(added["duplicate"])
        self.assertEqual(added["item"]["title"], "Test Music Video")
        duplicate, status = self.call(post, payload={"member":"Owner", "url":"https://youtu.be/dQw4w9WgXcQ"})
        self.assertTrue(duplicate["duplicate"])
        owner = self.call(("/api/music-videos", "mv_music_videos_list"), args={"member":"Owner"})
        guest = self.call(("/api/music-videos", "mv_music_videos_list"), args={"member":"Guest"})
        self.assertEqual(owner["total"], 1)
        self.assertEqual(guest["total"], 0)
        self.assertEqual(mocked_get.call_count, 1)

    def test_invalid_url_and_unknown_profile_are_rejected(self):
        bad, status = self.call(("/api/music-videos", "mv_music_videos_add"), payload={"member":"Owner", "url":"https://example.com/video"})
        self.assertEqual(status, 400)
        unknown, status = self.call(("/api/music-videos", "mv_music_videos_list"), args={"member":"Unknown"})
        self.assertEqual(status, 404)

    @patch("musicvault_desktop_routes.requests.get", return_value=FakeResponse())
    def test_video_playlists_are_profile_scoped_and_cascade(self, mocked_get):
        self.call(("/api/music-videos", "mv_music_videos_add"), payload={"member":"Owner", "url":"https://youtu.be/dQw4w9WgXcQ"})
        owner_videos = self.call(("/api/music-videos", "mv_music_videos_list"), args={"member":"Owner"})
        video_id = owner_videos["items"][0]["id"]
        created, status = self.call(("/api/music-video-playlists", "mv_music_video_playlists_create"), payload={"member":"Owner", "name":"Late Night"})
        self.assertEqual(status, 201)
        playlist_id = created["id"]
        added = self.call(("/api/music-video-playlists/<int:playlist_id>/items", "mv_music_video_playlists_add_item"), payload={"member":"Owner", "video_id":video_id}, route_args=(playlist_id,))
        self.assertTrue(added["added"])
        guest_cannot_add, status = self.call(("/api/music-video-playlists/<int:playlist_id>/items", "mv_music_video_playlists_add_item"), payload={"member":"Guest", "video_id":video_id}, route_args=(playlist_id,))
        self.assertEqual(status, 404)
        owner_playlists = self.call(("/api/music-video-playlists", "mv_music_video_playlists_list"), args={"member":"Owner"})
        self.assertEqual(owner_playlists["items"][0]["videos"][0]["id"], video_id)
        deleted = self.call(("/api/music-video-playlists/<int:playlist_id>", "mv_music_video_playlists_delete"), args={"member":"Owner"}, route_args=(playlist_id,))
        self.assertTrue(deleted["ok"])
        self.assertEqual(self.call(("/api/music-video-playlists", "mv_music_video_playlists_list"), args={"member":"Owner"})["total"], 0)

    @patch("musicvault_desktop_routes.requests.get", return_value=FakeResponse())
    def test_delete_cannot_cross_profile_boundary(self, mocked_get):
        added, status = self.call(("/api/music-videos", "mv_music_videos_add"), payload={"member":"Owner", "url":"https://youtu.be/dQw4w9WgXcQ"})
        row_id = added["item"]["id"]
        denied, status = self.call(("/api/music-videos/<int:video_row_id>", "mv_music_videos_delete"), args={"member":"Guest"}, route_args=(row_id,))
        self.assertEqual(status, 404)
        deleted = self.call(("/api/music-videos/<int:video_row_id>", "mv_music_videos_delete"), args={"member":"Owner"}, route_args=(row_id,))
        self.assertTrue(deleted["ok"])


if __name__ == "__main__":
    unittest.main()
