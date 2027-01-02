from __future__ import annotations
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]

class Handler(BaseHTTPRequestHandler):
    app_root: Path | None = None
    fail_home = False
    def do_GET(self):
        if self.path == "/" and self.fail_home:
            self.send_error(503)
            return
        files = {
            "/": self.app_root / "templates" / "index.html",
            "/static/ibaila-shell.js": self.app_root / "static" / "ibaila-shell.js",
            "/static/ibaila-features.js": self.app_root / "static" / "ibaila-features.js",
            "/static/ibaila-shell.css": self.app_root / "static" / "ibaila-shell.css",
            "/static/sw.js": self.app_root / "static" / "sw.js",
        }
        file = files.get(self.path)
        if file is None or not file.is_file():
            self.send_error(404)
            return
        body = file.read_bytes()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *_):
        pass


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def make_app(root: Path, name: str) -> Path:
    app = root / name
    (app / "templates").mkdir(parents=True)
    (app / "static").mkdir()
    (app / "data").mkdir()
    (app / "templates" / "index.html").write_text(
        '<!doctype html><html><head><title>Old Music Vault</title><style>body{color:red}</style>'
        '<link rel="stylesheet" href="/static/old.css"></head><body class="old">'
        '<div id="legacy-shell">Old interface</div><audio id="mvAudio"></audio>'
        '<script>window.legacyPlayer=true;</script></body></html>', encoding="utf-8")
    (app / "data" / "installed_version.txt").write_text("9.35.0\n", encoding="utf-8")
    (app / "static" / "ibaila-shell.js").write_text("old-js", encoding="utf-8")
    (app / "static" / "ibaila-features.js").write_text("old-features-js", encoding="utf-8")
    (app / "static" / "ibaila-shell.css").write_text("old-css", encoding="utf-8")
    (app / "static" / "sw.js").write_text("old-worker", encoding="utf-8")
    return app


def run_install(app: Path, port: int, fake_systemctl: Path, fail_restart: bool = False):
    env = os.environ.copy()
    env.update({
        "PATH": str(fake_systemctl) + os.pathsep + env.get("PATH", ""),
        "MUSICVAULT_HOME": str(app),
        "MUSICVAULT_PORT": str(port),
        "MUSICVAULT_SERVICE": "music-vault-test.service",
        "MUSICVAULT_UPDATE_LOG": str(app.parent / (app.name + ".log")),
        "MUSICVAULT_HEALTH_ATTEMPTS": "2",
        "MUSICVAULT_HEALTH_SLEEP": "0",
        "FAKE_SYSTEMCTL_FAIL": "1" if fail_restart else "0",
    })
    command = ["bash", str(ROOT / "install-update.sh")]
    if os.geteuid() != 0:
        command = ["sudo", "env"] + [f"{key}={value}" for key, value in env.items() if key.startswith(("MUSICVAULT_", "FAKE_"))] + command
        return subprocess.run(command, capture_output=True, text=True)
    return subprocess.run(command, env=env, capture_output=True, text=True)

with tempfile.TemporaryDirectory(prefix="ibaila-installer-e2e-") as tmp:
    root = Path(tmp)
    fake_bin = root / "bin"
    fake_bin.mkdir()
    systemctl = fake_bin / "systemctl"
    systemctl.write_text(
        '#!/bin/bash\n'
        'if [[ "$1" == "restart" && "${FAKE_SYSTEMCTL_FAIL:-0}" == "1" ]]; then exit 1; fi\n'
        'if [[ "$1" == "is-active" ]]; then exit 0; fi\n'
        'exit 0\n', encoding="utf-8")
    systemctl.chmod(0o755)

    success_app = make_app(root, "success")
    (success_app / 'data/installed_version.txt').write_text('9.41.0\n')
    (success_app / 'templates/index.html').write_text('<html><head><title>Music Vault</title></head><body><!-- MUSIC_VAULT_9_40_0_CLEAN_FRONTEND --><div>LumaBeat 9.40.0</div><audio id="mvAudio"></audio></body></html>')
    Handler.app_root = success_app
    Handler.fail_home = False
    port = free_port()
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        result = run_install(success_app, port, fake_bin)
        assert result.returncode == 0, (result.stdout, result.stderr)
        page = (success_app / "templates" / "index.html").read_text(encoding="utf-8")
        assert "MUSIC_VAULT_9_41_1_CLEAN_FRONTEND" in page
        assert 'id="ibaila-app"' in page
        assert page.count('id="mvAudio"')==1
        assert 'ibaila-legacy-runtime' not in page and 'window.legacyPlayer' not in page
        assert 'caches.delete' in (success_app / 'static' / 'sw.js').read_text()
        assert "ibaila-features.js?v=9.41.1" in page
        assert "__ibailaFeatures936" in (success_app / "static" / "ibaila-features.js").read_text(encoding="utf-8")
        assert (success_app / "data" / "installed_version.txt").read_text().strip() == "9.41.1"
        assert '<title>OC STUDIO</title>' in page and 'LumaBeat' not in page
        assert 'OC STUDIO' in (success_app / 'static/oc.webmanifest').read_text()
        print("PASS: repaired 9.40.0 frontend with 9.41.0 version marker")
        assert list((success_app / "backups").glob("ibaila-9.41.1-*"))
    finally:
        server.shutdown(); server.server_close(); thread.join(timeout=2)

    rollback_app = make_app(root, "rollback")
    Handler.app_root = rollback_app
    Handler.fail_home = False
    port = free_port()
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        result = run_install(rollback_app, port, fake_bin, fail_restart=True)
        assert result.returncode != 0
        restored = (rollback_app / "templates" / "index.html").read_text(encoding="utf-8")
        assert "Old Music Vault" in restored and "MUSIC_VAULT_9_41_1_CLEAN_FRONTEND" not in restored
        assert (rollback_app / "data" / "installed_version.txt").read_text().strip() == "9.35.0"
        assert (rollback_app / "static" / "ibaila-shell.js").read_text() == "old-js"
        assert (rollback_app / "static" / "ibaila-features.js").read_text() == "old-features-js"
        assert (rollback_app / "static" / "ibaila-shell.css").read_text() == "old-css"
        assert (rollback_app / "static" / "sw.js").read_text() == "old-worker"
    finally:
        server.shutdown(); server.server_close(); thread.join(timeout=2)

print("PASS: full replacement installs and serves the new page and assets.")
print("PASS: service restart failure restores template, assets and installed-version marker.")
