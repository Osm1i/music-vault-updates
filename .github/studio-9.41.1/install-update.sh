#!/usr/bin/env bash
set -Eeuo pipefail
VERSION="9.41.1"
APP_ROOT="${MUSICVAULT_HOME:-/opt/music-vault}"
SERVICE="${MUSICVAULT_SERVICE:-music-vault.service}"
PORT="${MUSICVAULT_PORT:-8788}"
PKG_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$APP_ROOT/backups/ibaila-$VERSION-$STAMP"
DATA_DIR="$APP_ROOT/data"
VERSION_FILE="$DATA_DIR/installed_version.txt"
TEMPLATE="$APP_ROOT/templates/index.html"
LOG_FILE="${MUSICVAULT_UPDATE_LOG:-/var/log/music-vault-update-$VERSION.log}"
HEALTH_ATTEMPTS="${MUSICVAULT_HEALTH_ATTEMPTS:-120}"
HEALTH_SLEEP="${MUSICVAULT_HEALTH_SLEEP:-1}"
STAGE=""
INSTALL_STARTED=0
COMMITTED=0
fail() { echo "IBAILA INSTALL ERROR: $*" >&2; exit 1; }

[[ "$(id -u)" -eq 0 ]] || fail "Must run as root; the updater must invoke sudo."
[[ -d "$APP_ROOT" ]] || fail "Music Vault directory not found: $APP_ROOT"
[[ -f "$TEMPLATE" ]] || fail "Music Vault template not found: $TEMPLATE"
for file in patch_ibaila.py ibaila-shell.html static/ibaila-shell.js static/ibaila-features.js static/ibaila-shell.css static/sw.js SHA256SUMS_9_41_1.txt; do
  [[ -s "$PKG_DIR/$file" ]] || fail "Release package is incomplete: $file"
done
for cmd in python3 systemctl sha256sum tee install; do command -v "$cmd" >/dev/null 2>&1 || fail "$cmd is required but unavailable."; done

mkdir -p "$(dirname -- "$LOG_FILE")"
: >> "$LOG_FILE"
exec > >(tee -a "$LOG_FILE") 2>&1
echo "Starting Music Vault $VERSION (iBaila interface replacement); app=$APP_ROOT service=$SERVICE log=$LOG_FILE"
(cd "$PKG_DIR" && sha256sum -c SHA256SUMS_9_41_1.txt) || fail "Package checksum verification failed."

if [[ -s "$VERSION_FILE" ]]; then
  CURRENT="$(tr -d '\r\n ' < "$VERSION_FILE")"
  python3 - "$CURRENT" "$VERSION" <<'PY' || fail "Installed version is not supported."
import re, sys

def parse(value):
    match = re.fullmatch(r'(\d+)\.(\d+)\.(\d+)', value)
    if not match:
        raise SystemExit("Invalid installed version marker: " + value)
    return tuple(map(int, match.groups()))

current, target = parse(sys.argv[1]), parse(sys.argv[2])
if current < (9, 29, 0):
    raise SystemExit("Requires Music Vault 9.29.0 or newer; found " + sys.argv[1])
if current > target:
    raise SystemExit("Installed version is already " + sys.argv[1] + " or newer.")
PY
else
  echo "WARNING: installed version marker is missing; continuing with template/player preflight."
fi

mkdir -p "$APP_ROOT/backups" "$APP_ROOT/static" "$DATA_DIR" "$BACKUP"
cp -a "$TEMPLATE" "$BACKUP/index.html"
if [[ -f "$VERSION_FILE" ]]; then cp -a "$VERSION_FILE" "$BACKUP/installed_version.txt"; else : > "$BACKUP/version-was-absent"; fi
for name in ibaila-shell.js ibaila-features.js ibaila-shell.css sw.js oc.webmanifest; do
  if [[ -f "$APP_ROOT/static/$name" ]]; then cp -a "$APP_ROOT/static/$name" "$BACKUP/$name"; else : > "$BACKUP/$name.was-absent"; fi
done
STAGE="$(mktemp -d "$APP_ROOT/.ibaila-$VERSION-$STAMP.XXXXXX")"

rollback() {
  echo "ROLLBACK: restoring original Music Vault template, replacement assets and version marker." >&2
  cp -a "$BACKUP/index.html" "$TEMPLATE" || true
  if [[ -f "$BACKUP/installed_version.txt" ]]; then cp -a "$BACKUP/installed_version.txt" "$VERSION_FILE" || true; else rm -f "$VERSION_FILE"; fi
  for name in ibaila-shell.js ibaila-features.js ibaila-shell.css sw.js oc.webmanifest; do
    if [[ -f "$BACKUP/$name" ]]; then cp -a "$BACKUP/$name" "$APP_ROOT/static/$name" || true; else rm -f "$APP_ROOT/static/$name"; fi
  done
  systemctl restart "$SERVICE" >/dev/null 2>&1 || true
  echo "ROLLBACK COMPLETE; backup=$BACKUP" >&2
}
on_exit() {
  local rc=$?
  trap - EXIT
  if [[ "$INSTALL_STARTED" == "1" && "$COMMITTED" != "1" && "$rc" -ne 0 ]]; then set +e; rollback; fi
  [[ -z "$STAGE" ]] || rm -rf "$STAGE"
  if [[ "$rc" -ne 0 ]]; then echo "UPDATE FAILED (exit $rc); log=$LOG_FILE; backup=$BACKUP" >&2; fi
  exit "$rc"
}
trap on_exit EXIT

cp -a "$TEMPLATE" "$STAGE/index.html"
python3 "$PKG_DIR/patch_ibaila.py" "$STAGE/index.html" "$PKG_DIR/ibaila-shell.html"
grep -q 'MUSIC_VAULT_9_41_1_CLEAN_FRONTEND' "$STAGE/index.html" || fail "Staged page is missing the full-replacement marker."
grep -q 'id="ibaila-app"' "$STAGE/index.html" || fail "Staged page is missing the new visible app shell."
if grep -q 'id="ibaila-legacy-runtime"' "$STAGE/index.html"; then fail "Legacy runtime remains"; fi
grep -q 'id="mvAudio"' "$STAGE/index.html" || fail "Existing Music Vault audio element was not preserved."
install -m 0644 "$PKG_DIR/static/ibaila-shell.js" "$STAGE/ibaila-shell.js"
install -m 0644 "$PKG_DIR/static/ibaila-features.js" "$STAGE/ibaila-features.js"
install -m 0644 "$PKG_DIR/static/ibaila-shell.css" "$STAGE/ibaila-shell.css"
install -m 0644 "$PKG_DIR/static/sw.js" "$STAGE/sw.js"
cat > "$STAGE/oc.webmanifest" <<'MANIFEST'
{"id":"/","name":"OC STUDIO","short_name":"OC STUDIO","start_url":"/","scope":"/","display":"standalone","background_color":"#080810","theme_color":"#080810"}
MANIFEST
chmod 0644 "$STAGE/oc.webmanifest" 
printf '%s\n' "$VERSION" > "$STAGE/installed_version.txt"
chmod 0644 "$STAGE/installed_version.txt"

INSTALL_STARTED=1
mv -f "$STAGE/ibaila-shell.js" "$APP_ROOT/static/ibaila-shell.js"
mv -f "$STAGE/ibaila-features.js" "$APP_ROOT/static/ibaila-features.js"
mv -f "$STAGE/ibaila-shell.css" "$APP_ROOT/static/ibaila-shell.css"
mv -f "$STAGE/sw.js" "$APP_ROOT/static/sw.js"
mv -f "$STAGE/oc.webmanifest" "$APP_ROOT/static/oc.webmanifest"
mv -f "$STAGE/index.html" "$TEMPLATE"
echo "Restarting $SERVICE..."
systemctl restart "$SERVICE"
echo "Checking local HTTP on port $PORT (up to $HEALTH_ATTEMPTS attempts)"

python3 - "$PORT" "$HEALTH_ATTEMPTS" "$HEALTH_SLEEP" "$PKG_DIR" <<'PY'
from pathlib import Path
import sys, time, urllib.request
base = "http://127.0.0.1:" + sys.argv[1]
attempts = max(1, int(sys.argv[2]))
sleep_seconds = max(0, float(sys.argv[3]))
checks = {
    "/": (b'MUSIC_VAULT_9_41_1_CLEAN_FRONTEND', b'id="ibaila-app"', b'ibaila-shell.css?v=9.41.1', b'ibaila-shell.js?v=9.41.1'),
    "/static/ibaila-shell.js": (b'ibailaModeSwitch' if False else b'ibaila-app', b'playTracks'),
    "/static/ibaila-features.js": (b"__ibailaFeatures936", b"/api/music-videos", b"watchVideo"),
    "/static/sw.js": (b"9.41.1", b"caches.delete"),
    "/static/ibaila-shell.css": (b'ib-mini-player', b'mv-dock'),
}
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
started = time.monotonic()
for attempt in range(attempts):
    try:
        for path, markers in checks.items():
            request = urllib.request.Request(base + path, headers={"Cache-Control": "no-cache"})
            with opener.open(request, timeout=5) as response:
                if response.status != 200:
                    raise RuntimeError(path + " returned non-200")
                body = response.read()
            if path.startswith("/static/") and body != (Path(sys.argv[4]) / path.lstrip('/')).read_bytes():
                raise RuntimeError(path+" does not match the verified package")
            if path=="/" and (b'<title>OC STUDIO</title>' not in body or b'id="customize"' not in body or b'id="ocRadio"' not in body or b'id="ibaila-legacy-runtime"' in body or body.count(b'<script ')!=2): raise RuntimeError("Conflicting legacy runtime is still served")
            for marker in markers:
                if marker not in body:
                    raise RuntimeError(path + " missing marker " + marker.decode())
        print("PASS: replacement page and all replacement assets are being served.")
        break
    except Exception as exc:
        last = exc
        if attempt == 0 or (attempt+1)%10 == 0:
            print(f"Waiting {time.monotonic()-started:.1f}s [{attempt+1}/{attempts}] {path}: {exc}", flush=True)
        if attempt + 1 == attempts:
            raise SystemExit("Post-install health check failed: " + str(last))
        time.sleep(sleep_seconds)
PY
systemctl is-active --quiet "$SERVICE" || fail "Service inactive after HTTP verification"
mv -f "$STAGE/installed_version.txt" "$VERSION_FILE"
COMMITTED=1
echo "SUCCESS: Music Vault $VERSION interface replacement installed."
echo "One native audio player and one navigation dock. Backend, database, music files and updater preserved."
python3 - "$PORT" <<'PYMEDIA' || true
import urllib.request,urllib.parse,json,sys
base="http://127.0.0.1:"+sys.argv[1]
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def get(path,headers=None):
    return opener.open(urllib.request.Request(base+path,headers=headers or {}),timeout=12)
try:
    with get('/api/family') as r: member=json.load(r).get('active','Owner')
    with get('/api/library?'+urllib.parse.urlencode({'view':'tracks','limit':3,'member':member})) as r: data=json.load(r)
    print("LIBRARY CHECK: "+str(data.get('total',0))+" indexed tracks")
    for t in data.get('items',[])[:2]:
        try:
            with get('/api/stream/'+str(int(t['id']))+'?'+urllib.parse.urlencode({'member':member}),{'Range':'bytes=0-1'}) as r:
                print("PLAYBACK CHECK: HTTP "+str(r.status)+" "+str(r.headers.get('Content-Type'))+" (track "+str(t['id'])+")")
        except Exception as e: print("PLAYBACK WARNING: track "+str(t['id'])+": "+str(e)+"; check USB mount and permissions.")
        try:
            import os
            query=urllib.parse.urlencode({'folder':os.path.dirname(t.get('path','')),'artist':t.get('album_artist') or t.get('artist',''),'album':t.get('album',''),'member':member})
            with get('/api/art?'+query) as r: print("ARTWORK CHECK: HTTP "+str(r.status)+" "+str(r.headers.get('Content-Type')))
        except Exception as e: print("ARTWORK WARNING: "+str(e)+"; original media or cover may be missing.")
except Exception as e: print("MEDIA CHECK unavailable: "+str(e))
PYMEDIA
echo "Backup=$BACKUP"
echo "Log=$LOG_FILE"
