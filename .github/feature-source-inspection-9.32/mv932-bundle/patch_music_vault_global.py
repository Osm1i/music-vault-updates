#!/usr/bin/env python3
"""Idempotently wire Music Vault's responsive Studio + YouTube Videos layer."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

APP_MARKER = "MUSIC_VAULT_9_32_0_GLOBAL_STUDIO"
HTML_CSS_MARKER = f"<!-- {APP_MARKER}-CSS -->"
HTML_JS_MARKER = f"<!-- {APP_MARKER}-JS -->"
CSS_LINK = '<link id="mv932-responsive-css" rel="stylesheet" href="/static/mv932-responsive.css?v=9.32.0">'
JS_LINK = '<script id="mv932-global-js" src="/static/mv932-global-experience.js?v=9.32.0" defer></script>'


def _atomic_write(path: Path, text: str) -> None:
    stat = path.stat()
    fd, temp_name = tempfile.mkstemp(prefix=f".{path.name}.mv932-", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(temp_name, stat.st_mode & 0o777)
        try:
            os.chown(temp_name, stat.st_uid, stat.st_gid)
        except PermissionError:
            pass
        os.replace(temp_name, path)
    finally:
        try:
            os.unlink(temp_name)
        except FileNotFoundError:
            pass


def _replace_once(text: str, anchor: str, replacement: str, label: str) -> str:
    count = text.count(anchor)
    if count != 1:
        raise SystemExit(f"Expected exactly one {label} anchor; found {count}.")
    return text.replace(anchor, replacement, 1)


def patch(root: Path) -> None:
    app_path = root / "app.py"
    html_path = root / "templates" / "index.html"
    if not app_path.is_file() or not html_path.is_file():
        raise SystemExit("Music Vault app.py or templates/index.html is missing.")

    app_text = app_path.read_text(encoding="utf-8")
    html_text = html_path.read_text(encoding="utf-8")

    import_line = "from musicvault_update_routes import register_update_routes"
    register_line = "register_update_routes(app, BASE)"
    if "from musicvault_desktop_routes import register_music_video_routes" not in app_text:
        app_text = _replace_once(
            app_text,
            import_line,
            import_line + "\nfrom musicvault_desktop_routes import register_music_video_routes",
            "update-route import",
        )
    if f"# {APP_MARKER}" not in app_text:
        app_text = _replace_once(
            app_text,
            register_line,
            register_line + f"\n# {APP_MARKER}\nregister_music_video_routes(app, DB)",
            "database route registration",
        )
    elif "register_music_video_routes(app, DB)" not in app_text:
        raise SystemExit("Existing 9.32 marker found without its route registration; refusing an unsafe repair.")

    if HTML_CSS_MARKER not in html_text:
        html_text = _replace_once(
            html_text,
            "</head>",
            CSS_LINK + HTML_CSS_MARKER + "\n</head>",
            "HTML head",
        )
    if HTML_JS_MARKER not in html_text:
        html_text = _replace_once(
            html_text,
            "</body>",
            JS_LINK + HTML_JS_MARKER + "\n</body>",
            "HTML body",
        )

    if app_text != app_path.read_text(encoding="utf-8"):
        _atomic_write(app_path, app_text)
    if html_text != html_path.read_text(encoding="utf-8"):
        _atomic_write(html_path, html_text)
    print("PASS: responsive Studio + YouTube Video hooks are wired additively and idempotently.")


if __name__ == "__main__":
    import sys
    patch(Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve())
