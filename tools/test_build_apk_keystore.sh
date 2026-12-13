#!/usr/bin/env bash
# JC-121: release builds fail loudly when keystorePath is missing.
# Mock values only; never reads or prints a real secret or private path.
# Run: bash tools/test_build_apk_keystore.sh
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
PASS=0; FAIL=0
t() {
  local n=$1; shift
  if "$@"; then PASS=$((PASS+1)); echo "  ✓ $n"
  else FAIL=$((FAIL+1)); echo "  ✗ $n"
  fi
}

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
chmod 700 "$TMP"

# Distinct mock values, never taken from config.local.json.
MOCK_PASS='mock-jc121-keystore-password-aaaa'
MOCK_PATH='keys/mock-jc121-test.keystore'

# Copy only the release script into an isolated tree so the test never
# touches the real app/config.local.json or runs gradle/sign.
cp "$ROOT/build-apk.sh" "$TMP/build-apk.sh"
chmod +x "$TMP/build-apk.sh"
mkdir -p "$TMP/app"

write_cfg() {
  jq -n --arg ks "$MOCK_PASS" --arg path "$MOCK_PATH" "$1" > "$TMP/app/config.local.json"
  chmod 600 "$TMP/app/config.local.json"
}

LAST_RC=0
run_build() {
  local out
  set +e
  out=$(GG_BUILD_APK_STUB=1 bash "$TMP/build-apk.sh" 2>&1)
  LAST_RC=$?
  set -e
  printf '%s' "$out" > "$TMP/last.out"
}

# Failure output must name the missing setting and must not print a
# keystore path, a password, or the old default keystore filename.
fail_ok() {
  [ "$LAST_RC" -ne 0 ] \
    && grep -q 'missing keystorePath' "$TMP/last.out" \
    && grep -q 'release' "$TMP/last.out" \
    && ! grep -F -q "$MOCK_PASS" "$TMP/last.out" \
    && ! grep -F -q "$MOCK_PATH" "$TMP/last.out" \
    && ! grep -q 'galaxy-gridiron.keystore' "$TMP/last.out"
}

echo 'release build without keystorePath'
write_cfg '{keystorePassword:$ks}'
run_build
t 'omitted keystorePath exits non-zero and names the setting, with no path or password' fail_ok

write_cfg '{keystorePassword:$ks, keystorePath:null}'
run_build
t 'null keystorePath exits non-zero and names the setting, with no path or password' fail_ok

write_cfg '{keystorePassword:$ks, keystorePath:""}'
run_build
t 'empty keystorePath exits non-zero and names the setting, with no path or password' fail_ok

write_cfg '{keystorePassword:$ks, keystorePath:"   "}'
run_build
t 'whitespace keystorePath exits non-zero and names the setting, with no path or password' fail_ok

echo 'release build with keystorePath set (gradle/sign stubbed)'
write_cfg '{keystorePassword:$ks, keystorePath:$path}'
run_build
t 'set keystorePath proceeds past the check under the gradle stub' \
  bash -c '[ "$0" -eq 0 ] && grep -q "keystorePath check passed" "$1"' "$LAST_RC" "$TMP/last.out"
t 'set keystorePath does not print a path or password' \
  bash -c '! grep -F -q "$0" "$2" && ! grep -F -q "$1" "$2" && ! grep -q "galaxy-gridiron.keystore" "$2"' \
    "$MOCK_PASS" "$MOCK_PATH" "$TMP/last.out"

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
