#!/usr/bin/env bash
set -Eeuo pipefail

APP_ROOT="${MUSICVAULT_HOME:-/opt/music-vault}"
SERVICE="${MUSICVAULT_SERVICE:-music-vault.service}"
PORT="${MUSICVAULT_PORT:-8788}"
PKG_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$APP_ROOT/backups/music-vault-9.32.0-global-$STAMP"
OWNER="$(stat -c '%U' "$APP_ROOT" 2>/dev/null || echo root)"
GROUP="$(stat -c '%G' "$APP_ROOT" 2>/dev/null || echo root)"
ROLLBACK_ACTIVE=0
HAD_VERSION=0
HAD_MODULE=0
HAD_JS=0
HAD_CSS=0
STEP='initializing'

log(){ printf '[Music Vault 9.32.0] %s\n' "$*"; }
fail(){ log "ERROR at $STEP: $*" >&2; return 1; }
wait_http(){
  local attempt
  for attempt in $(seq 1 35); do
    if systemctl is-active --quiet "$SERVICE" && curl -fsS --max-time 4 "http://127.0.0.1:$PORT/" -o /tmp/mv932-health.html; then return 0; fi
    sleep 1
  done
  return 1
}
restore_database(){
  if [[ -s "$BACKUP/musicvault.db" && -s "$APP_ROOT/data/musicvault.db" ]]; then
    python3 - "$BACKUP/musicvault.db" "$APP_ROOT/data/musicvault.db" <<'PY'
import sqlite3,sys
src=sqlite3.connect(sys.argv[1],timeout=30); dst=sqlite3.connect(sys.argv[2],timeout=30)
try:
    src.backup(dst)
    if dst.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
        raise SystemExit('Restored SQLite database failed its integrity check.')
finally:
    dst.close(); src.close()
PY
  fi
}
rollback(){
  local status="$1" line="$2"
  trap - ERR
  mkdir -p "$APP_ROOT/data/updates"
  printf 'step=%s\nline=%s\nexit=%s\nbackup=%s\ntime=%s\n' "$STEP" "$line" "$status" "$BACKUP" "$(date -Is)" > "$APP_ROOT/data/updates/last-install-failure-9.32.0.txt"
  if [[ "$ROLLBACK_ACTIVE" == 1 ]]; then
    set +e
    log "FAILURE at $STEP (line $line, exit $status). Restoring the prior application, UI and database snapshot."
    systemctl stop "$SERVICE" >/dev/null 2>&1 || true
    [[ ! -f "$BACKUP/app.py" ]] || cp -a "$BACKUP/app.py" "$APP_ROOT/app.py"
    [[ ! -f "$BACKUP/templates/index.html" ]] || cp -a "$BACKUP/templates/index.html" "$APP_ROOT/templates/index.html"
    if [[ "$HAD_MODULE" == 1 ]]; then cp -a "$BACKUP/musicvault_desktop_routes.py" "$APP_ROOT/musicvault_desktop_routes.py"; else rm -f "$APP_ROOT/musicvault_desktop_routes.py"; fi
    if [[ "$HAD_JS" == 1 ]]; then cp -a "$BACKUP/static/mv932-global-experience.js" "$APP_ROOT/static/mv932-global-experience.js"; else rm -f "$APP_ROOT/static/mv932-global-experience.js"; fi
    if [[ "$HAD_CSS" == 1 ]]; then cp -a "$BACKUP/static/mv932-responsive.css" "$APP_ROOT/static/mv932-responsive.css"; else rm -f "$APP_ROOT/static/mv932-responsive.css"; fi
    restore_database || log 'WARNING: SQLite restore reported an error; retained backup is available for manual recovery.'
    if [[ "$HAD_VERSION" == 1 ]]; then cp -a "$BACKUP/data/installed_version.txt" "$APP_ROOT/data/installed_version.txt"; else rm -f "$APP_ROOT/data/installed_version.txt"; fi
    chown "$OWNER:$GROUP" "$APP_ROOT/app.py" "$APP_ROOT/templates/index.html" 2>/dev/null || true
    [[ ! -f "$APP_ROOT/musicvault_desktop_routes.py" ]] || chown "$OWNER:$GROUP" "$APP_ROOT/musicvault_desktop_routes.py" 2>/dev/null || true
    [[ ! -f "$APP_ROOT/data/installed_version.txt" ]] || chown "$OWNER:$GROUP" "$APP_ROOT/data/installed_version.txt" 2>/dev/null || true
    systemctl start "$SERVICE" || systemctl restart "$SERVICE" || true
    wait_http || log 'WARNING: previous source restored, but the app did not pass the HTTP health probe.'
    log "Rollback complete. Music files, user profiles, listening history, playlists, favorites, queue and EQ were not replaced. Backup retained at $BACKUP"
  else
    log 'Stopped during preflight. No live app files were changed.'
  fi
  exit "$status"
}
trap 'rc=$?; line=$LINENO; rollback "$rc" "$line"' ERR

STEP='package and installation preflight'
log 'Step 1/8: validating package and the existing Music Vault installation'
[[ "$(id -u)" == 0 ]] || fail 'Run the installer as root.'
[[ -s "$APP_ROOT/app.py" && -s "$APP_ROOT/data/musicvault.db" && -d "$APP_ROOT/static" && -d "$APP_ROOT/templates" ]] || fail 'Music Vault app/database layout not found; no files changed.'
CURRENT_VERSION="$(tr -d '\r\n' < "$APP_ROOT/data/installed_version.txt" 2>/dev/null || true)"
case "$CURRENT_VERSION" in
  9.29.0|9.30.0|9.31.0|9.32.0) ;;
  *) fail "This update supports a direct upgrade from 9.29.0 or later (current: ${CURRENT_VERSION:-unknown}); no files changed." ;;
esac
for file in install-update.sh patch_music_vault_global.py musicvault_desktop_routes.py mv932-global-experience.js mv932-responsive.css MUSIC_VAULT_RELEASE_VERSION.txt SHA256SUMS_9_32_0.txt tests/test_desktop_hub.py tests/test_patch.py tests/test_installer_safety.py tests/test_ui_responsive.py; do
  [[ -s "$PKG_DIR/$file" ]] || fail "Package file missing: $file"
done
(cd "$PKG_DIR" && sha256sum -c SHA256SUMS_9_32_0.txt)
[[ "$(tr -d '\r\n' < "$PKG_DIR/MUSIC_VAULT_RELEASE_VERSION.txt")" == 9.32.0 ]] || fail 'Package version marker mismatch.'
python3 - "$APP_ROOT/app.py" "$APP_ROOT/templates/index.html" <<'PY'
from pathlib import Path
import sys
app=Path(sys.argv[1]).read_text(encoding='utf-8')
html=Path(sys.argv[2]).read_text(encoding='utf-8')
for token in ('from musicvault_update_routes import register_update_routes','register_update_routes(app, BASE)','DB=DATA/\'musicvault.db\''):
    if token not in app:
        raise SystemExit('Expected stable Music Vault backend anchor missing: '+token)
for token in ('id="page-home"','id="mvAudio"','class="mobile-nav"','</head>','</body>'):
    if token not in html:
        raise SystemExit('Expected existing app/player/navigation anchor missing: '+token)
print('PASS: 9.29+ app, audio player, home page and mobile navigation anchors found.')
PY

STEP='offline release regression suite'
log 'Step 2/8: validating video/profile isolation, patch idempotency, responsive UI and installer safety'
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH="$PKG_DIR" python3 "$PKG_DIR/tests/test_desktop_hub.py"
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH="$PKG_DIR" python3 "$PKG_DIR/tests/test_patch.py"
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH="$PKG_DIR" python3 "$PKG_DIR/tests/test_installer_safety.py"
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH="$PKG_DIR" python3 "$PKG_DIR/tests/test_ui_responsive.py"
PYTHONPYCACHEPREFIX=/tmp/mv932-package-pycache python3 -m py_compile "$PKG_DIR/patch_music_vault_global.py" "$PKG_DIR/musicvault_desktop_routes.py" "$PKG_DIR/tests/test_desktop_hub.py" "$PKG_DIR/tests/test_patch.py" "$PKG_DIR/tests/test_installer_safety.py" "$PKG_DIR/tests/test_ui_responsive.py"
bash -n "$PKG_DIR/install-update.sh"
node --check "$PKG_DIR/mv932-global-experience.js"

STEP='pre-update health and preserved assets'
log 'Step 3/8: checking live playback and fingerprinting existing audio, Android and PWA assets'
systemctl is-active --quiet "$SERVICE" || fail 'Music Vault service is not active; no files changed.'
curl -fsS --max-time 8 "http://127.0.0.1:$PORT/" -o /tmp/mv932-before.html
grep -q 'id="mvAudio"' /tmp/mv932-before.html || fail 'Existing audio element was not found.'
grep -q 'class="mobile-nav"' /tmp/mv932-before.html || fail 'Existing mobile navigation was not found.'
PROTECTED=(static/mv-consolidated.js static/sw.js static/mv922-android-touch.css static/mv923-player-controls.js static/mv923-player-controls.css static/mv9241-home-repair.js static/mv9241-home-repair.css static/mv925-recent-picks.css static/mv926-ambient-cards.css static/mv927-reliability.js static/mv927-reliability.css static/mv929-experience.js static/mv929-experience.css static/mv930-player-reliability.css)
mkdir -p "$BACKUP" "$BACKUP/data" "$BACKUP/templates" "$BACKUP/static"
: > "$BACKUP/protected-assets.sha256"
for rel in "${PROTECTED[@]}"; do
  if [[ -s "$APP_ROOT/$rel" ]]; then printf '%s  %s\n' "$(sha256sum "$APP_ROOT/$rel" | awk '{print $1}')" "$rel" >> "$BACKUP/protected-assets.sha256"; fi
done

STEP='source, template, database and prior 9.32 asset backups'
log 'Step 4/8: taking a timestamped code/UI backup and SQLite online backup'
cp -a "$APP_ROOT/app.py" "$BACKUP/app.py"
cp -a "$APP_ROOT/templates/index.html" "$BACKUP/templates/index.html"
if [[ -f "$APP_ROOT/data/installed_version.txt" ]]; then HAD_VERSION=1; cp -a "$APP_ROOT/data/installed_version.txt" "$BACKUP/data/installed_version.txt"; fi
if [[ -f "$APP_ROOT/musicvault_desktop_routes.py" ]]; then HAD_MODULE=1; cp -a "$APP_ROOT/musicvault_desktop_routes.py" "$BACKUP/"; fi
if [[ -f "$APP_ROOT/static/mv932-global-experience.js" ]]; then HAD_JS=1; cp -a "$APP_ROOT/static/mv932-global-experience.js" "$BACKUP/static/"; fi
if [[ -f "$APP_ROOT/static/mv932-responsive.css" ]]; then HAD_CSS=1; cp -a "$APP_ROOT/static/mv932-responsive.css" "$BACKUP/static/"; fi
python3 - "$APP_ROOT/data/musicvault.db" "$BACKUP/musicvault.db" <<'PY'
import sqlite3,sys
src=sqlite3.connect(sys.argv[1],timeout=30); dst=sqlite3.connect(sys.argv[2],timeout=30)
try:
    src.backup(dst)
    if dst.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
        raise SystemExit('SQLite backup integrity check failed.')
finally:
    dst.close(); src.close()
print('PASS: online SQLite backup created and integrity-checked.')
PY

STEP='apply responsive global Studio and YouTube Video layer'
log 'Step 5/8: adding new routes and responsive screens without replacing the existing player'
ROLLBACK_ACTIVE=1
systemctl stop "$SERVICE"
python3 "$PKG_DIR/patch_music_vault_global.py" "$APP_ROOT"
install -o "$OWNER" -g "$GROUP" -m 0644 "$PKG_DIR/musicvault_desktop_routes.py" "$APP_ROOT/musicvault_desktop_routes.py"
install -o "$OWNER" -g "$GROUP" -m 0644 "$PKG_DIR/mv932-global-experience.js" "$APP_ROOT/static/mv932-global-experience.js"
install -o "$OWNER" -g "$GROUP" -m 0644 "$PKG_DIR/mv932-responsive.css" "$APP_ROOT/static/mv932-responsive.css"
PYTHONPYCACHEPREFIX=/tmp/mv932-app-pycache python3 -m py_compile "$APP_ROOT/app.py" "$APP_ROOT/musicvault_desktop_routes.py"
chown "$OWNER:$GROUP" "$APP_ROOT/app.py" "$APP_ROOT/templates/index.html" "$APP_ROOT/musicvault_desktop_routes.py"

STEP='restart and live API/UI smoke tests'
log 'Step 6/8: restarting Music Vault and validating pages, player and new APIs'
systemctl start "$SERVICE"
wait_http || fail 'Music Vault did not return healthy within 35 seconds.'
curl -fsS --max-time 8 "http://127.0.0.1:$PORT/" -o /tmp/mv932-after.html
grep -q 'id="mvAudio"' /tmp/mv932-after.html || fail 'Existing audio element did not survive installation.'
grep -q 'class="mobile-nav"' /tmp/mv932-after.html || fail 'Existing mobile navigation did not survive installation.'
grep -q 'mv932-global-experience.js?v=9.32.0' /tmp/mv932-after.html || fail 'Responsive Studio script link is missing.'
grep -q 'mv932-responsive.css?v=9.32.0' /tmp/mv932-after.html || fail 'Responsive global stylesheet link is missing.'
curl -fsS --max-time 8 "http://127.0.0.1:$PORT/static/mv932-global-experience.js?v=9.32.0" -o /tmp/mv932-live.js
grep -q 'page-studio' /tmp/mv932-live.js || fail 'Studio screen asset failed to serve.'
curl -fsS --max-time 8 "http://127.0.0.1:$PORT/static/mv932-responsive.css?v=9.32.0" -o /tmp/mv932-live.css
grep -q '@media(max-width:760px)' /tmp/mv932-live.css || fail 'Responsive phone stylesheet failed to serve.'
FIRST_MEMBER="$(python3 - "$APP_ROOT/data/musicvault.db" <<'PY'
import sqlite3,sys
c=sqlite3.connect(sys.argv[1])
try:
    row=c.execute('SELECT name FROM family_members ORDER BY id LIMIT 1').fetchone()
    print(row[0] if row else 'Owner')
finally: c.close()
PY
)"
curl -fsS --max-time 8 --get --data-urlencode "member=$FIRST_MEMBER" "http://127.0.0.1:$PORT/api/music-videos" -o /tmp/mv932-videos.json
curl -fsS --max-time 8 --get --data-urlencode "member=$FIRST_MEMBER" "http://127.0.0.1:$PORT/api/music-video-playlists" -o /tmp/mv932-playlists.json
python3 - /tmp/mv932-videos.json /tmp/mv932-playlists.json <<'PY'
import json,sys
for path,key in ((sys.argv[1],'items'),(sys.argv[2],'items')):
    data=json.load(open(path,encoding='utf-8'))
    if not isinstance(data,dict) or not isinstance(data.get(key),list) or 'total' not in data:
        raise SystemExit('Invalid Music Video API payload: '+path)
print('PASS: profile-scoped video and playlist APIs return valid JSON.')
PY
curl -fsS --max-time 8 "http://127.0.0.1:$PORT/api/status" -o /tmp/mv932-status.json
python3 - /tmp/mv932-status.json <<'PY'
import json,sys
value=json.load(open(sys.argv[1],encoding='utf-8'))
if not isinstance(value,dict) or 'tracks' not in value or 'player_engine' not in value:
    raise SystemExit('Existing Music Vault status/player payload is invalid.')
print('PASS: original audio status API is healthy.')
PY

STEP='preservation checks'
log 'Step 7/8: confirming all protected audio, Android and PWA assets are byte-for-byte unchanged'
while read -r expected rel; do
  [[ -z "${expected:-}" ]] && continue
  actual="$(sha256sum "$APP_ROOT/$rel" | awk '{print $1}')"
  [[ "$expected" == "$actual" ]] || fail "Protected working asset changed: $rel"
done < "$BACKUP/protected-assets.sha256"
[[ "$(systemctl is-active "$SERVICE")" == active ]] || fail 'Music Vault service is not active after verification.'

STEP='write installed version'
log 'Step 8/8: marking 9.32.0 installed only after the live smoke tests passed'
printf '9.32.0\n' > "$APP_ROOT/data/installed_version.txt"
chown "$OWNER:$GROUP" "$APP_ROOT/data/installed_version.txt"
ROLLBACK_ACTIVE=0
log 'SUCCESS: Music Vault 9.32.0 is installed and healthy.'
log 'Studio and YouTube Music Videos are available across phone, tablet and desktop.'
log 'Existing audio player, queue, EQ, profiles, playlists, favorites, Android support and PWA assets were preserved.'
log "Backup retained at $BACKUP"
