#!/usr/bin/env bash
set -Eeuo pipefail
VERSION="9.34.0"
APP_ROOT="${MUSICVAULT_HOME:-/opt/music-vault}"
SERVICE="${MUSICVAULT_SERVICE:-music-vault.service}"
PORT="${MUSICVAULT_PORT:-8788}"
PKG_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$APP_ROOT/backups/lumabeat-$VERSION-$STAMP"
DATA_DIR="$APP_ROOT/data"
VERSION_FILE="$DATA_DIR/installed_version.txt"
TEMPLATE="$APP_ROOT/templates/index.html"
LOG_FILE="${MUSICVAULT_UPDATE_LOG:-/var/log/music-vault-update-$VERSION.log}"
STAGE=""
INSTALL_STARTED=0
COMMITTED=0
fail() { echo "LUMABEAT INSTALL ERROR: $*" >&2; exit 1; }

[[ "$(id -u)" -eq 0 ]] || fail "Must run as root; the updater must invoke sudo."
[[ -d "$APP_ROOT" ]] || fail "Music Vault directory not found: $APP_ROOT"
[[ -f "$TEMPLATE" ]] || fail "Music Vault template not found: $TEMPLATE"
[[ -s "$PKG_DIR/patch_lumabeat.py" && -s "$PKG_DIR/static/lumabeat-experience.js" && -s "$PKG_DIR/static/lumabeat-experience.css" ]] || fail "Release package is incomplete."
[[ -s "$PKG_DIR/SHA256SUMS_9_34_0.txt" ]] || fail "Release checksum manifest is missing."
for cmd in python3 systemctl sha256sum tee; do command -v "$cmd" >/dev/null 2>&1 || fail "$cmd is required but unavailable."; done

mkdir -p "$(dirname -- "$LOG_FILE")"
: >> "$LOG_FILE"
exec > >(tee -a "$LOG_FILE") 2>&1
echo "Starting LumaBeat $VERSION update; app=$APP_ROOT service=$SERVICE log=$LOG_FILE"
(cd "$PKG_DIR" && sha256sum -c SHA256SUMS_9_34_0.txt) || fail "Package checksum verification failed."

if [[ -s "$VERSION_FILE" ]]; then
  CURRENT="$(tr -d '\r\n ' < "$VERSION_FILE")"
  python3 - "$CURRENT" "$VERSION" <<'PY' || fail "Installed version is not supported."
import re, sys
def parse(v):
    m = re.fullmatch(r'(\d+)\.(\d+)\.(\d+)', v)
    if not m: raise SystemExit("Invalid installed version marker: " + v)
    return tuple(map(int,m.groups()))
cur, target = parse(sys.argv[1]), parse(sys.argv[2])
if cur < (9,29,0): raise SystemExit("Requires Music Vault 9.29.0 or newer; found " + sys.argv[1])
if cur >= target: raise SystemExit("Installed version is already " + sys.argv[1] + " or newer.")
PY
else
  echo "WARNING: version marker absent; continuing only after app/template preflight."
fi

mkdir -p "$APP_ROOT/backups" "$APP_ROOT/static" "$DATA_DIR" "$BACKUP"
cp -a "$TEMPLATE" "$BACKUP/index.html"
if [[ -f "$VERSION_FILE" ]]; then cp -a "$VERSION_FILE" "$BACKUP/installed_version.txt"; else : > "$BACKUP/version-was-absent"; fi
for name in lumabeat-experience.js lumabeat-experience.css; do
  if [[ -f "$APP_ROOT/static/$name" ]]; then cp -a "$APP_ROOT/static/$name" "$BACKUP/$name"; else : > "$BACKUP/$name.was-absent"; fi
done
STAGE="$(mktemp -d "$APP_ROOT/.lumabeat-$VERSION-$STAMP.XXXXXX")"

rollback() {
  echo "ROLLBACK: restoring saved template, assets and version marker." >&2
  cp -a "$BACKUP/index.html" "$TEMPLATE" || true
  if [[ -f "$BACKUP/installed_version.txt" ]]; then cp -a "$BACKUP/installed_version.txt" "$VERSION_FILE" || true; else rm -f "$VERSION_FILE"; fi
  for name in lumabeat-experience.js lumabeat-experience.css; do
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
python3 "$PKG_DIR/patch_lumabeat.py" "$STAGE/index.html"
grep -q 'lumabeat-experience.css?v=9.34.0' "$STAGE/index.html" || fail "Staged template lacks the LumaBeat CSS reference."
grep -q 'lumabeat-experience.js?v=9.34.0' "$STAGE/index.html" || fail "Staged template lacks the LumaBeat JS reference."
install -m 0644 "$PKG_DIR/static/lumabeat-experience.js" "$STAGE/lumabeat-experience.js"
install -m 0644 "$PKG_DIR/static/lumabeat-experience.css" "$STAGE/lumabeat-experience.css"
printf '%s\n' "$VERSION" > "$STAGE/installed_version.txt"
chmod 0644 "$STAGE/installed_version.txt"

INSTALL_STARTED=1
mv -f "$STAGE/lumabeat-experience.js" "$APP_ROOT/static/lumabeat-experience.js"
mv -f "$STAGE/lumabeat-experience.css" "$APP_ROOT/static/lumabeat-experience.css"
mv -f "$STAGE/index.html" "$TEMPLATE"
echo "Restarting $SERVICE..."
systemctl restart "$SERVICE"
systemctl is-active --quiet "$SERVICE" || fail "Music Vault service did not become active."

python3 - "$PORT" <<'PY'
import sys, time, urllib.request
base = "http://127.0.0.1:" + sys.argv[1]
checks = {
    "/": (b"lumabeat-experience.css?v=9.34.0", b"lumabeat-experience.js?v=9.34.0"),
    "/static/lumabeat-experience.js": (b"lumabeatModeSwitch",),
    "/static/lumabeat-experience.css": (b"lb-phone-nav",),
}
last = None
for attempt in range(12):
    try:
        for path, markers in checks.items():
            req = urllib.request.Request(base + path, headers={"Cache-Control":"no-cache"})
            with urllib.request.urlopen(req, timeout=5) as response:
                if response.status != 200: raise RuntimeError(path + " returned non-200")
                body = response.read()
            for marker in markers:
                if marker not in body: raise RuntimeError(path + " missing " + marker.decode())
        print("PASS: app page and both LumaBeat assets are served.")
        break
    except Exception as exc:
        last = exc
        if attempt == 11: raise SystemExit("Post-install health check failed: " + str(last))
        time.sleep(1)
PY
mv -f "$STAGE/installed_version.txt" "$VERSION_FILE"
COMMITTED=1
echo "SUCCESS: LumaBeat $VERSION installed in the existing Music Vault app."
echo "Music, database, profiles, playlists, favorites, history, queue, EQ, downloads, routes and service worker were not replaced."
echo "Backup=$BACKUP"
echo "Log=$LOG_FILE"
