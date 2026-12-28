from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]

class InstallerSafetyTests(unittest.TestCase):
    def test_direct_upgrade_support_includes_929_and_has_no_930_file_gate(self):
        text = (ROOT / "install-update.sh").read_text(encoding="utf-8")
        self.assertIn("9.29.0|9.30.0|9.31.0|9.32.0", text)
        self.assertIn("direct upgrade from 9.29.0", text)
        self.assertNotIn("Required 9.30 foundation file is missing", text)
        self.assertNotIn("static/mv930-player-reliability.css", text.split("STEP='package and installation preflight'",1)[1].split("STEP='offline",1)[0])

    def test_rollback_snapshots_code_database_version_and_new_assets(self):
        text = (ROOT / "install-update.sh").read_text(encoding="utf-8")
        for token in (
            'cp -a "$APP_ROOT/app.py" "$BACKUP/app.py"',
            'cp -a "$APP_ROOT/templates/index.html" "$BACKUP/templates/index.html"',
            'src.backup(dst)',
            'BACKUP/data/installed_version.txt',
            'musicvault_desktop_routes.py',
            'mv932-global-experience.js',
            'mv932-responsive.css',
            'ROLLBACK_ACTIVE=1',
            'PASS: online SQLite backup created and integrity-checked.',
        ):
            self.assertIn(token, text)

    def test_new_version_is_written_after_live_tests(self):
        text = (ROOT / "install-update.sh").read_text(encoding="utf-8")
        self.assertLess(text.index("api/status"), text.index("printf '9.32.0\\n'"))
        self.assertIn("mvAudio", text)
        self.assertIn("mobile-nav", text)

if __name__ == "__main__": unittest.main()
