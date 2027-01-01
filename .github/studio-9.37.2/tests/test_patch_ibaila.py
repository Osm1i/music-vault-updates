from __future__ import annotations
import importlib.util
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("patch_ibaila", ROOT / "patch_ibaila.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

fixture = '''<!doctype html><html><head><title>Old App</title>
<style>body{background:red}</style><link rel="stylesheet" href="old.css">
<script id="head-recovery">window.oldHeadRecovery=true;</script></head>
<body class="old-startup pending"><main id="old-shell">Old visible UI</main>
<audio id="mvAudio"></audio><script>window.oldPlayerBridge=true;</script>
<script defer src="/static/old-player.js"></script></body></html>'''

with tempfile.TemporaryDirectory(prefix="ibaila-patch-test-") as tmp:
    template = Path(tmp) / "index.html"
    template.write_text(fixture, encoding="utf-8")
    assert module.patch(template, ROOT / "ibaila-shell.html") is True
    result = template.read_text(encoding="utf-8")
    assert module.MARKER in result
    assert 'id="ibaila-app"' in result
    assert 'id="ibaila-legacy-runtime"' in result
    assert 'id="ibaila-critical-guard"' in result
    assert 'id="ibaila-features-js"' in result
    assert 'inert' in result
    assert result.index('id="ibaila-legacy-runtime"') < result.index('window.oldHeadRecovery=true')
    assert result.index('window.oldPlayerBridge=true') < result.index('id="ibaila-shell-js"')
    assert 'id="mvAudio"' in result
    assert 'window.oldHeadRecovery=true' in result
    assert 'window.oldPlayerBridge=true' in result
    assert '/static/old-player.js' in result
    assert '<style>' not in result
    assert 'rel="stylesheet" href="old.css"' not in result
    assert 'class="ibaila-body"' in result
    assert module.patch(template, ROOT / "ibaila-shell.html") is False

print("PASS: replacement shell owns the visible document.")
print("PASS: legacy DOM and scripts remain inside the inert off-screen runtime.")
print("PASS: the inline visibility guard works without the external stylesheet.")
print("PASS: legacy inline and linked styles are removed and patching is idempotent.")


with tempfile.TemporaryDirectory() as tmp:
    page=Path(tmp)/'index.html'
    page.write_text(fixture)
    module.patch(page,ROOT/'ibaila-shell.html')
    page.write_text(page.read_text().replace('9_37_2','9_36_0').replace('9.37.2','9.36.0'))
    module.patch(page,ROOT/'ibaila-shell.html')
    for token in ['ibaila-app','ibaila-legacy-runtime','mvAudio','ibaila-shell-js','ibaila-features-js']:
        assert page.read_text().count('id="'+token+'"')==1,token
    assert 'data-focus' in page.read_text()

    prior=page.read_text().replace('9_37_2','9_36_0').replace('9.37.2','9.36.0')
    for gap in ['<!-- intermediary -->','<script>window.extra="</div>"</script>', '<script id="ibaila-features-js" src="/static/ibaila-features.js"></script>']:
        page.write_text(prior.replace('<script id="ibaila-shell-js"',gap+'<script id="ibaila-shell-js"'))
        module.patch(page,ROOT/'ibaila-shell.html')
        result=page.read_text()
        for token in ['ibaila-app','ibaila-legacy-runtime','mvAudio','ibaila-shell-js','ibaila-features-js']:
            assert result.count('id="'+token+'"')==1,token
        assert 'window.oldPlayerBridge=true' in result
        if 'window.extra' in gap: assert 'window.extra' in result
    broken=prior.replace('id="mvAudio"','id="missing"')
    page.write_text(broken)
    try: module.patch(page,ROOT/'ibaila-shell.html')
    except SystemExit: assert page.read_text()==broken
    else: raise AssertionError('Missing player accepted')
