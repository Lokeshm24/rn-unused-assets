#!/usr/bin/env bash
# Runs rn-unused-assets.js on a fixture Expo project and checks the real output.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
TOOL="$HERE/rn-unused-assets.js"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

PASS=0
FAIL=0
ok()  { PASS=$((PASS + 1)); echo "ok: $1"; }
bad() { FAIL=$((FAIL + 1)); echo "FAIL: $1"; }

APP="$TMP/app"
mkdir -p "$APP"
cp -R "$HERE/tests/fixture/." "$APP/"
bash "$HERE/tests/make-assets.sh" "$APP"

# 1. full report matches the saved expected output, exit code 0 without --fail
node "$TOOL" "$APP" > "$TMP/out.txt" 2> "$TMP/err.txt"
code=$?
if [ "$code" -eq 0 ] && diff -u "$HERE/tests/expected.txt" "$TMP/out.txt" > "$TMP/diff.txt"; then
  ok "report matches tests/expected.txt"
else
  bad "report differs (exit $code)"
  cat "$TMP/diff.txt" 2>/dev/null
  echo "--- actual output ---"
  cat "$TMP/out.txt"
  cat "$TMP/err.txt"
fi

# 2. @2x/@3x files are one group, not three
if grep -q 'assets/old-banner.png (@2x, @3x, base)' "$TMP/out.txt"; then
  ok "variants grouped"
else
  bad "variants not grouped"
fi

# 3. dynamic require targets are 'maybe', never 'unused'
unused_part="$(sed -n '/^UNUSED/,/^$/p' "$TMP/out.txt")"
maybe_part="$(sed -n '/^MAYBE/,/^$/p' "$TMP/out.txt")"
if echo "$maybe_part" | grep -q 'assets/flags/fr.png' \
   && echo "$maybe_part" | grep -q 'assets/tabs/tab-home.png' \
   && ! echo "$unused_part" | grep -q 'flags/'; then
  ok "dynamic require flagged as maybe"
else
  bad "dynamic require not flagged as maybe"
fi

# 4. app.json icon, splash and font refs count as used
if ! echo "$unused_part" | grep -Eq 'icon.png|splash.png|adaptive.png|Inter-Regular'; then
  ok "app.json refs counted as used"
else
  bad "app.json refs missed"
fi

# 5. --fail exits 1 when something is unused
node "$TOOL" "$APP" --fail > /dev/null 2>&1
if [ $? -eq 1 ]; then ok "--fail exits 1 on unused assets"; else bad "--fail exit code"; fi

# 6. junk folders and hidden folders are ignored, nothing is written
mkdir -p "$APP/node_modules/pkg" "$APP/ios/Pods" "$APP/.hidden"
head -c 5000 /dev/zero > "$APP/node_modules/pkg/junk.png"
head -c 5000 /dev/zero > "$APP/ios/Pods/junk.png"
head -c 5000 /dev/zero > "$APP/.hidden/junk.png"
node "$TOOL" "$APP" > "$TMP/out2.txt" 2>&1
if cmp -s "$TMP/out.txt" "$TMP/out2.txt"; then ok "node_modules, ios and hidden folders ignored"; else bad "junk folders were scanned"; fi

# 7. a clean project passes --fail
CLEAN="$TMP/clean"
mkdir -p "$CLEAN/assets"
head -c 2048 /dev/zero > "$CLEAN/assets/a.png"
printf 'const a = require("./assets/a.png");\n' > "$CLEAN/index.js"
node "$TOOL" "$CLEAN" --fail > "$TMP/out3.txt" 2>&1
if [ $? -eq 0 ] && grep -q 'UNUSED: none' "$TMP/out3.txt"; then ok "clean project exits 0 with --fail"; else bad "clean project"; fi

# 8. bad input: missing folder and unknown option exit 2
node "$TOOL" "$TMP/does-not-exist" > /dev/null 2>&1
if [ $? -eq 2 ]; then ok "missing folder exits 2"; else bad "missing folder exit code"; fi
node "$TOOL" --nope > /dev/null 2>&1
if [ $? -eq 2 ]; then ok "unknown option exits 2"; else bad "unknown option exit code"; fi

echo
if [ "$FAIL" -ne 0 ]; then
  echo "TESTS FAILED: $FAIL"
  exit 1
fi
echo "TESTS PASSED: $PASS"
