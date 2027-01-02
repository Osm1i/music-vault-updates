#!/usr/bin/env python3
"""Install one frontend, not a hidden second app. Preserve the server and its data."""
from pathlib import Path
import re,sys
VERSION="9.41.2"
MARKER="<!-- MUSIC_VAULT_9_41_2_CLEAN_FRONTEND -->"
def patch(template: Path, shell_file: Path) -> bool:
    original=template.read_text(encoding="utf-8")
    shell=shell_file.read_text(encoding="utf-8")
    if MARKER in original:
        if original.count('id="mvAudio"')!=1 or 'ibaila-legacy-runtime' in original: raise SystemExit('Invalid existing clean frontend')
        # Rebuild even if the marker was written ahead of the content.
    if not re.search(r'<body\b',original,re.I) or not re.search(r'<audio\b[^>]*\bid=["\']mvAudio["\']',original,re.I):
        raise SystemExit("Unrecognized Music Vault template; original left untouched.")
    if shell.count('id="ibaila-app"')!=1 or '<script' in shell.lower() or 'id="mvAudio"' in shell: raise SystemExit('Invalid replacement shell')
    # Only standard PWA metadata from the actual installation, not legacy scripts/styles.
    head=re.search(r'<head\b[^>]*>(.*?)</head\s*>',original,re.I|re.S)
    if not head: raise SystemExit('Missing head')
    links=[]
    for tag in re.findall(r'<link\b[^>]*>',head[1],re.I):
        if re.search(r'\brel\s*=\s*["\'](?:manifest|apple-touch-icon|icon|shortcut icon)["\']',tag,re.I) and re.search(r'\bhref\s*=\s*["\']/static/[\w./?=\-]+["\']',tag,re.I):
            if "manifest" not in tag.lower(): links.append(tag)
    links.append('<link rel="manifest" href="/static/oc.webmanifest">')
    html='''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0e0b1a"><meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="OC STUDIO"><title>OC STUDIO</title>'''+''.join(links)+f'''
{MARKER}
<style>[hidden]{{display:none!important}}.ib-ambient,.ib-player-backdrop{{pointer-events:none!important}}</style>
<link rel="stylesheet" href="/static/ibaila-shell.css?v={VERSION}">
</head><body class="ibaila-body">
{shell}
<audio id="mvAudio" preload="metadata" playsinline></audio>
<script defer src="/static/ibaila-shell.js?v={VERSION}"></script>
<script defer src="/static/ibaila-features.js?v={VERSION}"></script>
</body></html>'''
    if html == original: return False
    template.write_text(html,encoding='utf-8')
    return True
if __name__=='__main__':
    if len(sys.argv)!=3: raise SystemExit('Usage: patch_ibaila.py template shell')
    print('Clean frontend installed.' if patch(Path(sys.argv[1]),Path(sys.argv[2])) else 'Clean frontend already present.')
