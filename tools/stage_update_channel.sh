#!/usr/bin/env bash
# JC-418 (P2-2 / JC-37 spec section 4): stage the store APK and write BOTH update channels' version.json WITH its sha256.
# Replaces the manual version.json edit (PUBLISHING.md step 3). Writes files only; publishes nothing.
# Usage: bash tools/stage_update_channel.sh <version> <versionCode> [apk-path]   (NOTES="..." sets the banner notes)
# Reads siteSlug, publicUpdatePath, updateChannelPath and publishSiteDir from app/config.local.json (GG_CONFIG overrides
# the path, for tests). Prints no slug, path or URL.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
CFG=${GG_CONFIG:-$ROOT/app/config.local.json}
[ -f "$CFG" ] || { echo "missing app/config.local.json" >&2; exit 1; }
[ $# -ge 2 ] || { echo "usage: $0 <version> <versionCode> [apk-path]" >&2; exit 2; }
V=$1; CODE=$2; APK=${3:-$ROOT/dist/GalaxyGridiron-v$V.apk}
[[ "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "bad version" >&2; exit 2; }
[[ "$CODE" =~ ^[1-9][0-9]{0,8}$ ]] || { echo "bad versionCode" >&2; exit 2; }
[ -f "$APK" ] || { echo "APK not found" >&2; exit 1; }
cfg() { jq -r "$1 // empty" "$CFG"; }
SLUG=$(cfg .siteSlug); PUBPATH=$(cfg .publicUpdatePath); PRIV=$(cfg .updateChannelPath)
PUB=$(cfg .publishSiteDir); PUB=${PUB:-$ROOT/publish-site}
[ -n "$SLUG" ] && [ -n "$PUBPATH" ] || { echo "siteSlug/publicUpdatePath missing in config" >&2; exit 1; }
safe() { [[ "$1" =~ ^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$ ]] && [[ "$1" != *..* ]]; }
safe "$PUBPATH" || { echo "publicUpdatePath has unexpected characters" >&2; exit 1; }
[ -z "$PRIV" ] || safe "$PRIV" || { echo "updateChannelPath has unexpected characters" >&2; exit 1; }
NAME=GalaxyGridiron-v$V.apk
mkdir -p "$PUB/$PUBPATH"
cp "$APK" "$PUB/$PUBPATH/$NAME"
HEX=$(sha256sum -b "$PUB/$PUBPATH/$NAME" | awk '{print tolower($1)}')
[[ "$HEX" =~ ^[0-9a-f]{64}$ ]] || { echo "could not hash the APK" >&2; exit 1; }
printf '%s  %s\n' "$HEX" "$NAME" > "$PUB/$PUBPATH/$NAME.sha256"
URL="https://$SLUG.here.now/$PUBPATH/$NAME"
write() {
  local dir=$1; mkdir -p "$dir"
  jq -n --argjson c "$CODE" --arg v "$V" --arg u "$URL" --arg n "${NOTES:-}" --arg h "$HEX" \
    '{versionCode:$c, versionName:$v, apkUrl:$u, notes:$n, sha256:$h}' > "$dir/version.json.tmp"
  mv "$dir/version.json.tmp" "$dir/version.json"
}
write "$PUB/$PUBPATH"
[ -z "$PRIV" ] || write "$PUB/$PRIV"
bash "$ROOT/tools/check_update_channel.sh" "$APK"
echo "staged update channel(s) for v$V (sha256 ${HEX:0:12}…)"
