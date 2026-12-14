#!/usr/bin/env bash
# JC-418: tests for stage_update_channel.sh / check_update_channel.sh with a mock config and fixture bytes (no real values).
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
PASS=0; FAIL=0
ok() { PASS=$((PASS+1)); echo "  ok $1"; }
bad() { FAIL=$((FAIL+1)); echo "  FAIL $1"; }
export GG_CONFIG=$TMP/config.json
jq -n --arg d "$TMP/site" '{siteSlug:"mock-site", publicUpdatePath:"store", updateChannelPath:"mock-private-channel", publishSiteDir:$d}' > "$GG_CONFIG"
printf 'fixture apk bytes' > "$TMP/a.apk"; printf 'other bytes' > "$TMP/b.apk"
HEX=$(sha256sum "$TMP/a.apk" | cut -d' ' -f1)

NOTES="mock notes" bash "$ROOT/tools/stage_update_channel.sh" 0.0.99 99 "$TMP/a.apk" >/dev/null 2>&1 && ok "stage writes both channels" || bad "stage writes both channels"
for ch in store mock-private-channel; do
  [ "$(jq -r .sha256 "$TMP/site/$ch/version.json")" = "$HEX" ] && ok "$ch version.json has sha256" || bad "$ch version.json has sha256"
  [ "$(jq -r .versionCode "$TMP/site/$ch/version.json")" = 99 ] && ok "$ch versionCode is a number" || bad "$ch versionCode"
done
[ "$(jq -r .apkUrl "$TMP/site/store/version.json")" = "https://mock-site.here.now/store/GalaxyGridiron-v0.0.99.apk" ] && ok "apkUrl on the site" || bad "apkUrl"
grep -q "^$HEX  GalaxyGridiron-v0.0.99.apk$" "$TMP/site/store/GalaxyGridiron-v0.0.99.apk.sha256" && ok "sidecar in sha256sum format" || bad "sidecar"
bash "$ROOT/tools/check_update_channel.sh" "$TMP/a.apk" >/dev/null 2>&1 && ok "check passes for the release APK" || bad "check passes"
bash "$ROOT/tools/check_update_channel.sh" "$TMP/b.apk" >/dev/null 2>&1 && bad "check rejects a different release APK" || ok "check rejects a different release APK"

cp "$TMP/b.apk" "$TMP/site/store/GalaxyGridiron-v0.0.99.apk"
bash "$ROOT/tools/check_update_channel.sh" >/dev/null 2>&1 && bad "check rejects a swapped staged APK" || ok "check rejects a swapped staged APK"
cp "$TMP/a.apk" "$TMP/site/store/GalaxyGridiron-v0.0.99.apk"

jq 'del(.sha256)' "$TMP/site/mock-private-channel/version.json" > "$TMP/v" && mv "$TMP/v" "$TMP/site/mock-private-channel/version.json"
bash "$ROOT/tools/check_update_channel.sh" >/dev/null 2>&1 && bad "check rejects a channel without sha256" || ok "check rejects a channel without sha256"
NOTES= bash "$ROOT/tools/stage_update_channel.sh" 0.0.99 99 "$TMP/a.apk" >/dev/null 2>&1

jq '.sha256 |= ascii_upcase' "$TMP/site/store/version.json" > "$TMP/v" && mv "$TMP/v" "$TMP/site/store/version.json"
bash "$ROOT/tools/check_update_channel.sh" >/dev/null 2>&1 && bad "check rejects non-lowercase hex" || ok "check rejects non-lowercase hex"
NOTES= bash "$ROOT/tools/stage_update_channel.sh" 0.0.99 99 "$TMP/a.apk" >/dev/null 2>&1

jq '.apkUrl="https://evil.example/store/GalaxyGridiron-v0.0.99.apk"' "$TMP/site/store/version.json" > "$TMP/v" && mv "$TMP/v" "$TMP/site/store/version.json"
bash "$ROOT/tools/check_update_channel.sh" >/dev/null 2>&1 && bad "check rejects an off-site apkUrl" || ok "check rejects an off-site apkUrl"
NOTES= bash "$ROOT/tools/stage_update_channel.sh" 0.0.99 99 "$TMP/a.apk" >/dev/null 2>&1

jq '.apkUrl="https://mock-site.here.now/../x.apk"' "$TMP/site/store/version.json" > "$TMP/v" && mv "$TMP/v" "$TMP/site/store/version.json"
bash "$ROOT/tools/check_update_channel.sh" >/dev/null 2>&1 && bad "check rejects a .. path" || ok "check rejects a .. path"

printf 'x' > "$TMP/site/store/GalaxyGridiron-v0.0.99.apk.sha256"
NOTES= bash "$ROOT/tools/stage_update_channel.sh" 0.0.99 99 "$TMP/a.apk" >/dev/null 2>&1
echo "0000  GalaxyGridiron-v0.0.99.apk" > "$TMP/site/store/GalaxyGridiron-v0.0.99.apk.sha256"
bash "$ROOT/tools/check_update_channel.sh" >/dev/null 2>&1 && bad "check rejects a wrong sidecar" || ok "check rejects a wrong sidecar"

bash "$ROOT/tools/stage_update_channel.sh" 0.0.99 abc "$TMP/a.apk" >/dev/null 2>&1 && bad "stage rejects a bad versionCode" || ok "stage rejects a bad versionCode"
OUT=$(NOTES= bash "$ROOT/tools/stage_update_channel.sh" 0.0.99 99 "$TMP/a.apk" 2>&1)
echo "$OUT" | grep -q "mock-site\|mock-private-channel" && bad "output prints no slug or path" || ok "output prints no slug or path"

echo "$PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
