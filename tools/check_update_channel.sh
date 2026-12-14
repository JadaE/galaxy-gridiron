#!/usr/bin/env bash
# JC-418 (P2-2 / JC-37 spec section 4.5): fail unless every staged update channel's version.json carries a sha256 that
# matches the APK it points to (and its .sha256 sidecar), and, when given, the release APK itself.
# Usage: bash tools/check_update_channel.sh [release-apk]   (GG_CONFIG overrides the config path, for tests)
# Prints no slug, path or URL.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
CFG=${GG_CONFIG:-$ROOT/app/config.local.json}
[ -f "$CFG" ] || { echo "missing app/config.local.json" >&2; exit 1; }
cfg() { jq -r "$1 // empty" "$CFG"; }
SLUG=$(cfg .siteSlug); PUBPATH=$(cfg .publicUpdatePath); PRIV=$(cfg .updateChannelPath)
PUB=$(cfg .publishSiteDir); PUB=${PUB:-$ROOT/publish-site}
WANT=""
if [ $# -ge 1 ]; then [ -f "$1" ] || { echo "release APK not found" >&2; exit 1; }; WANT=$(sha256sum -b "$1" | awk '{print tolower($1)}'); fi
fail() { echo "update channel check FAILED ($1): $2" >&2; exit 1; }
check() {
  local label=$1 f=$2/version.json
  [ -f "$f" ] || fail "$label" "version.json missing"
  local h u rel apk side
  h=$(jq -r '.sha256 // empty' "$f"); u=$(jq -r '.apkUrl // empty' "$f")
  [[ "$h" =~ ^[0-9a-f]{64}$ ]] || fail "$label" "sha256 missing or not 64 lowercase hex"
  [[ "$u" == "https://$SLUG.here.now/"* ]] || fail "$label" "apkUrl is not on the site"
  rel=${u#"https://$SLUG.here.now/"}
  [[ "$rel" =~ ^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*\.apk$ ]] && [[ "$rel" != *..* ]] || fail "$label" "apkUrl path is unexpected"
  apk=$PUB/$rel
  [ -f "$apk" ] || fail "$label" "the APK it points to is not staged"
  [ "$(sha256sum -b "$apk" | awk '{print tolower($1)}')" = "$h" ] || fail "$label" "staged APK hash != version.json sha256"
  side=$apk.sha256
  [ -f "$side" ] || fail "$label" "sidecar .sha256 missing"
  [ "$(awk 'NR==1{print tolower($1)}' "$side")" = "$h" ] || fail "$label" "sidecar != version.json sha256"
  [ -z "$WANT" ] || [ "$WANT" = "$h" ] || fail "$label" "release APK hash != version.json sha256"
}
[ -n "$SLUG" ] && [ -n "$PUBPATH" ] || fail config "siteSlug/publicUpdatePath missing"
check public "$PUB/$PUBPATH"
[ -z "$PRIV" ] || check private "$PUB/$PRIV"
echo "update channel check OK"
