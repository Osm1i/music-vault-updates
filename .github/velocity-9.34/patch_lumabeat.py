#!/usr/bin/env python3
"""Add the LumaBeat presentation layer to the existing Music Vault template."""
from __future__ import annotations
import sys
from pathlib import Path

CSS = '<link id="lumabeat-experience-css" rel="stylesheet" href="/static/lumabeat-experience.css?v=9.34.0">'
JS = '<script id="lumabeat-experience-js" src="/static/lumabeat-experience.js?v=9.34.0" defer></script>'
MARKER = "<!-- LUMABEAT_EXPERIENCE_9_34_0 -->"

def patch(path: Path) -> bool:
    if not path.is_file():
        raise SystemExit(f"Music Vault template not found: {path}")
    original = path.read_text(encoding="utf-8")
    if MARKER in original:
        if CSS not in original or JS not in original:
            raise SystemExit("LumaBeat marker exists but asset links are incomplete; refusing to guess.")
        return False
    if "</head>" not in original or "</body>" not in original:
        raise SystemExit("Unrecognized Music Vault template: missing head/body closing tags.")
    updated = original.replace("</head>", f"{MARKER}\n{CSS}\n</head>", 1)
    updated = updated.replace("</body>", f"{JS}\n</body>", 1)
    if updated.count(MARKER) != 1 or updated.count(CSS) != 1 or updated.count(JS) != 1:
        raise SystemExit("LumaBeat patch failed uniqueness checks.")
    path.write_text(updated, encoding="utf-8")
    return True

if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/opt/music-vault/templates/index.html")
    changed = patch(target)
    print("LumaBeat interface added." if changed else "LumaBeat interface already installed.")
