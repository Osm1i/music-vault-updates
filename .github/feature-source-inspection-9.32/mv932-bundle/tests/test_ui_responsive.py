from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]

class ResponsiveUITests(unittest.TestCase):
    def test_studio_and_video_pages_are_normal_app_pages(self):
        js = (ROOT / "static/mv932-global-experience.js").read_text(encoding="utf-8")
        self.assertIn('id="page-studio"', js)
        self.assertIn('id="page-videos"', js)
        self.assertIn("window.mvGoPage(name)", js)
        self.assertIn(".mv81-toolbar", js)
        self.assertIn(".sidebar", js)
        self.assertIn("mv932-home-shortcuts", js)

    def test_phone_tablet_desktop_and_landscape_breakpoints_exist(self):
        css = (ROOT / "static/mv932-responsive.css").read_text(encoding="utf-8")
        for token in ('@media(min-width:1280px)', '@media(max-width:1050px)', '@media(max-width:760px)', '@media(max-width:390px)', '@media(orientation:landscape)'):
            self.assertIn(token, css)
        self.assertIn("env(safe-area-inset-bottom)", css)
        self.assertIn("prefers-reduced-motion:reduce", css)

    def test_existing_audio_engine_is_used_not_replaced(self):
        js = (ROOT / "static/mv932-global-experience.js").read_text(encoding="utf-8")
        self.assertIn("$('#mvAudio')", js)
        self.assertIn("$('#miniPlay')?.click()", js)
        self.assertIn("audio.pause()", js)
        self.assertIn("youtube-nocookie.com/embed/", js)

if __name__ == "__main__": unittest.main()
