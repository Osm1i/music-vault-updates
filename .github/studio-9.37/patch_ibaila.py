#!/usr/bin/env python3
"""Replace Music Vault's visible document with the new iBaila-style shell.

The old body is retained off-screen as a compatibility runtime so existing
player/database/updater scripts and their expected element IDs continue to work.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

VERSION = "9.37.0"
MARKER = "<!-- MUSIC_VAULT_9_37_0_IBAILA_REPLACEMENT -->"
CSS = f'<link id="ibaila-shell-css" rel="stylesheet" href="/static/ibaila-shell.css?v={VERSION}">'
JS = (f'<script id="ibaila-shell-js" src="/static/ibaila-shell.js?v={VERSION}" defer></script>' + f'<script id="ibaila-features-js" src="/static/ibaila-features.js?v={VERSION}" defer></script>')


def extract_scripts(text: str) -> tuple[str, list[str]]:
    scripts: list[str] = []
    pattern = re.compile(r"<script\b[^>]*>.*?</script\s*>", re.IGNORECASE | re.DOTALL)
    cleaned = pattern.sub(lambda match: scripts.append(match.group(0)) or "", text)
    return cleaned, scripts


def replace_one(pattern: str, replacement: str, text: str, label: str) -> str:
    updated, count = re.subn(pattern, replacement, text, count=1, flags=re.IGNORECASE | re.DOTALL)
    if count != 1:
        raise SystemExit(f"Unrecognized Music Vault template: expected exactly one {label}.")
    return updated


def patch(template: Path, shell_file: Path) -> bool:
    if not template.is_file():
        raise SystemExit(f"Music Vault template not found: {template}")
    if not shell_file.is_file():
        raise SystemExit(f"Replacement shell is missing: {shell_file}")
    original = template.read_text(encoding="utf-8")
    if MARKER in original:
        if CSS not in original or JS not in original or 'id="ibaila-app"' not in original:
            raise SystemExit("Replacement marker exists but the shell references are incomplete; refusing to overwrite.")
        return False

    head_match = re.search(r"<head\b[^>]*>(.*?)</head\s*>", original, re.IGNORECASE | re.DOTALL)
    body_match = re.search(r"<body\b([^>]*)>(.*?)</body\s*>", original, re.IGNORECASE | re.DOTALL)
    if not head_match or not body_match:
        raise SystemExit("Unrecognized Music Vault template: head/body section is missing.")

    head_markup, body_markup = head_match.group(1), body_match.group(2)
    if 'id="ibaila-app"' in body_markup:
        # Extract only the previous compatibility subtree. Never nest app shells.
        before,sep,after=body_markup.partition('<div id="ibaila-legacy-runtime"')
        end=after.rfind('<script id="ibaila-shell-js"')
        if not sep or end<0: raise SystemExit("Unknown prior shell")
        body_markup=after[:end].split('>',1)[1].rstrip()
        if not body_markup.endswith('</div>'): raise SystemExit("Invalid runtime")
        body_markup=body_markup[:-6]
        head_markup=re.sub(r'<style id="ibaila-critical-guard".*?</style>', '', head_markup, flags=re.S)
    # Head recovery scripts are retained, but moved after the old DOM so they
    # cannot apply their legacy scroll/startup treatment to the new document.
    head_markup, head_scripts = extract_scripts(head_markup)
    body_markup, body_scripts = extract_scripts(body_markup)
    all_scripts = head_scripts + body_scripts

    # Remove all old inline and linked styles. The replacement owns the entire
    # visible design; legacy styles must not leak back into it.
    style_pattern = re.compile(r"<style\b[^>]*>.*?</style\s*>", re.IGNORECASE | re.DOTALL)
    head_markup = style_pattern.sub("", head_markup)
    body_markup = style_pattern.sub("", body_markup)
    stylesheet_pattern = re.compile(
        r"<link\b(?=[^>]*\brel\s*=\s*['\"]?stylesheet\b)[^>]*>",
        re.IGNORECASE | re.DOTALL,
    )
    head_markup = stylesheet_pattern.sub("", head_markup)

    # Keep the document's useful metadata/title but give the replacement a
    # dedicated stylesheet and clean body class.
    if re.search(r"<title\b[^>]*>.*?</title\s*>", head_markup, re.IGNORECASE | re.DOTALL):
        head_markup = re.sub(r"<title\b[^>]*>.*?</title\s*>", "<title>Music Vault</title>", head_markup, count=1, flags=re.IGNORECASE | re.DOTALL)
    else:
        head_markup += "<title>Music Vault</title>"
    critical_style = """<style id="ibaila-critical-guard">
[hidden]{display:none!important}
#ibaila-app{position:relative;isolation:isolate;min-height:100vh}
#ibaila-legacy-runtime{position:fixed!important;left:-100000px!important;top:0!important;width:1px!important;height:1px!important;max-width:1px!important;max-height:1px!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important;visibility:hidden!important;z-index:-1000!important;contain:strict!important}
#ibaila-legacy-runtime,#ibaila-legacy-runtime *{visibility:hidden!important;pointer-events:none!important}
#ibaila-legacy-runtime audio{visibility:hidden!important;pointer-events:none!important}
.ib-ambient{pointer-events:none!important}
</style>"""
    head_markup = head_markup.rstrip() + "\n" + critical_style + "\n" + MARKER + "\n" + CSS + "\n"

    shell = shell_file.read_text(encoding="utf-8")
    # Legacy markup is retained for the existing audio element, JS IDs, API
    # helpers, downloader and updater. It is not visible or interactive.
    legacy_style = (
        "position:fixed!important;left:-100000px!important;top:0!important;"
        "width:1px!important;height:1px!important;max-width:1px!important;"
        "max-height:1px!important;overflow:hidden!important;opacity:0!important;"
        "pointer-events:none!important;visibility:hidden!important;"
        "z-index:-1000!important;contain:strict!important"
    )
    scripts = "\n".join(all_scripts)
    legacy = (
        '<div id="ibaila-legacy-runtime" class="ib-legacy-runtime" aria-hidden="true" inert '
        + 'style="' + legacy_style + '">'
        + body_markup + "\n" + scripts + "</div>"
    )
    body = (
        '<body class="ibaila-body">\n' + shell + "\n" + legacy + "\n" + JS + "\n</body>"
    )

    html = original[:head_match.start()] + "<head>" + head_markup + "</head>" + original[head_match.end():]
    body_match = re.search(r"<body\b([^>]*)>(.*?)</body\s*>", html, re.IGNORECASE | re.DOTALL)
    if not body_match:
        raise SystemExit("Could not rebuild the document body.")
    html = html[:body_match.start()] + body + html[body_match.end():]

    checks = {
        "visible replacement shell": 'id="ibaila-app"',
        "hidden compatibility runtime": 'id="ibaila-legacy-runtime"',
        "existing audio element": 'id="mvAudio"',
        "replacement stylesheet": CSS,
        "replacement controller": JS,
        "replacement marker": MARKER,
    }
    for label, token in checks.items():
        if token not in html:
            raise SystemExit(f"Replacement validation failed: {label} was not retained.")
    if re.search(r"<style\b", head_markup.replace(critical_style, "") + body_markup, re.IGNORECASE) or stylesheet_pattern.search(head_markup.replace(CSS, "")):
        raise SystemExit("Replacement validation failed: a legacy stylesheet remains visible.")

    template.write_text(html, encoding="utf-8")
    return True


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Usage: patch_ibaila.py <templates/index.html> <ibaila-shell.html>")
    changed = patch(Path(sys.argv[1]), Path(sys.argv[2]))
    print("Music Vault visible interface replaced with iBaila shell." if changed else "iBaila replacement is already installed.")

