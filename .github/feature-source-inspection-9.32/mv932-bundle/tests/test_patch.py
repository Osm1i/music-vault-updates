import tempfile
import unittest
from pathlib import Path

from patch_music_vault_global import APP_MARKER, patch


class PatcherTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "templates").mkdir()
        (self.root / "app.py").write_text(
            "from musicvault_update_routes import register_update_routes\n"
            "app=Flask(__name__)\nBASE=Path('/opt/music-vault')\nDB=BASE/'data/musicvault.db'\n"
            "register_update_routes(app, BASE)\n", encoding="utf-8")
        (self.root / "templates" / "index.html").write_text(
            '<html><head></head><body><main class="main"><section class="page active" id="page-home"></section></main>'
            '<audio id="mvAudio"></audio><nav class="mobile-nav"></nav></body></html>', encoding="utf-8")

    def tearDown(self): self.tmp.cleanup()

    def test_additive_and_idempotent(self):
        patch(self.root)
        app_first = (self.root / "app.py").read_text(encoding="utf-8")
        html_first = (self.root / "templates" / "index.html").read_text(encoding="utf-8")
        self.assertIn("register_music_video_routes(app, DB)", app_first)
        self.assertIn("mv932-responsive.css?v=9.32.0", html_first)
        self.assertIn("mv932-global-experience.js?v=9.32.0", html_first)
        self.assertIn('id="mvAudio"', html_first)
        patch(self.root)
        self.assertEqual(app_first, (self.root / "app.py").read_text(encoding="utf-8"))
        self.assertEqual(html_first, (self.root / "templates" / "index.html").read_text(encoding="utf-8"))
        self.assertEqual(app_first.count(APP_MARKER), 1)

    def test_missing_anchor_fails_without_partial_app_edit(self):
        app_path = self.root / "app.py"
        original = "app=Flask(__name__)\n"
        app_path.write_text(original, encoding="utf-8")
        with self.assertRaises(SystemExit): patch(self.root)
        self.assertEqual(app_path.read_text(encoding="utf-8"), original)


if __name__ == "__main__": unittest.main()
