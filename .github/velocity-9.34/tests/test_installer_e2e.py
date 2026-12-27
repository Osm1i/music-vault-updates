from __future__ import annotations
import os
from pathlib import Path
import socket, subprocess, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]
INSTALLER = ROOT / "install-update.sh"
class Handler(BaseHTTPRequestHandler):
    app_root = None
    fail_home = False
    def do_GET(self):
        if self.path == "/" and self.fail_home:
            self.send_error(503)
            return
        files = {
            "/": self.app_root / "templates" / "index.html",
            "/static/lumabeat-experience.js": self.app_root / "static" / "lumabeat-experience.js",
            "/static/lumabeat-experience.css": self.app_root / "static" / "lumabeat-experience.css",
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
    def log_message(self, *_): pass

def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]

def make_app(root, name):
    app = root / name
    (app / "templates").mkdir(parents=True)
    (app / "static").mkdir()
    (app / "data").mkdir()
    (app / "templates" / "index.html").write_text(
        "<html><head><title>Music Vault</title></head><body><main>Music Vault</main></body></html>",
        encoding="utf-8")
    (app / "data" / "installed_version.txt").write_text("9.32.0\n", encoding="utf-8")
    (app / "static" / "lumabeat-experience.js").write_text("old-js", encoding="utf-8")
    (app / "static" / "lumabeat-experience.css").write_text("old-css", encoding="utf-8")
    return app

def run(app, fail_restart=False, fail_health=False):
    Handler.app_root, Handler.fail_home = app, fail_health
    p = port()
    server = ThreadingHTTPServer(("127.0.0.1", p), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    fake = app.parent / (app.name + "-bin")
    fake.mkdir()
    ctl = fake / "systemctl"
    ctl.write_text('#!/bin/bash\nif [[ "$1" == "restart" && "$FAKE_SYSTEMCTL_FAIL" == "1" ]]; then exit 1; fi\nexit 0\n', encoding="utf-8")
    ctl.chmod(0o755)
    fake_id = fake / "id"
    fake_id.write_text('#!/bin/bash\\nif [[ "$1" == "-u" ]]; then echo 0; else /usr/bin/id "$@"; fi\\n', encoding="utf-8")
    fake_id.chmod(0o755)
    env = {
        "PATH": str(fake) + os.pathsep + os.environ.get("PATH", ""),
        "MUSICVAULT_HOME": str(app), "MUSICVAULT_PORT": str(p),
        "MUSICVAULT_SERVICE": "music-vault-test.service",
        "MUSICVAULT_UPDATE_LOG": str(app.parent / (app.name + ".log")),
        "FAKE_SYSTEMCTL_FAIL": "1" if fail_restart else "0",
    }
    try:
        return subprocess.run(["env"] + [f"{k}={v}" for k,v in env.items()] + ["bash", str(INSTALLER)], capture_output=True, text=True)
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)

with tempfile.TemporaryDirectory(prefix="mv934-e2e-") as tmp:
    root = Path(tmp)
    good = make_app(root, "good")
    result = run(good)
    assert result.returncode == 0, (result.stdout, result.stderr)
    assert (good / "data" / "installed_version.txt").read_text().strip() == "9.34.0"
    page = (good / "templates" / "index.html").read_text()
    assert "lumabeat-experience.js?v=9.34.0" in page
    assert "lumabeat-experience.css?v=9.34.0" in page
    assert list((good / "backups").glob("lumabeat-9.34.0-*"))

    bad_restart = make_app(root, "bad-restart")
    result = run(bad_restart, fail_restart=True)
    assert result.returncode != 0
    assert (bad_restart / "data" / "installed_version.txt").read_text().strip() == "9.32.0"
    assert (bad_restart / "static" / "lumabeat-experience.js").read_text() == "old-js"
    assert "lumabeat-experience.js?v=9.34.0" not in (bad_restart / "templates" / "index.html").read_text()

    bad_health = make_app(root, "bad-health")
    result = run(bad_health, fail_health=True)
    assert result.returncode != 0
    assert (bad_health / "data" / "installed_version.txt").read_text().strip() == "9.32.0"
    assert (bad_health / "static" / "lumabeat-experience.css").read_text() == "old-css"
    assert "lumabeat-experience.css?v=9.34.0" not in (bad_health / "templates" / "index.html").read_text()

print("PASS: LumaBeat installation succeeds and serves the page/assets.")
print("PASS: service restart failure rolls back template, assets and marker.")
print("PASS: page health failure rolls back template, assets and marker.")
