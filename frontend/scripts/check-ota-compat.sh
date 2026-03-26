#!/bin/bash
# Check if a branch is OTA-compatible with a target branch.
# Usage: ./scripts/check-ota-compat.sh [target-branch]
# Example: ./scripts/check-ota-compat.sh main
#
# Exit codes:
#   0 = OTA-safe
#   1 = Needs new binary build (or unknown)

set -e

TARGET=${1:-main}
CURRENT=$(git branch --show-current)

echo ""
echo "======================================================"
echo "  OTA Compatibility Check"
echo "  Current: $CURRENT → Target: $TARGET"
echo "======================================================"
echo ""

WARNINGS=0

# ─── 1. Native config file changes ────────────────────────

echo "▸ Checking native config files..."

NATIVE_FILES=(
  "app.json"
  "app.config.ts"
  "app.config.js"
  "withCapturePrevention.js"
)

for file in "${NATIVE_FILES[@]}"; do
  DIFF=$(git diff "$TARGET"..HEAD -- "$file" 2>/dev/null || true)
  if [ -n "$DIFF" ]; then
    echo "  ⚠  Changed: $file"
    WARNINGS=$((WARNINGS + 1))
  fi
done

# Check for any .plugin.js files
PLUGIN_DIFF=$(git diff --name-only "$TARGET"..HEAD -- '*.plugin.js' 2>/dev/null || true)
if [ -n "$PLUGIN_DIFF" ]; then
  echo "  ⚠  Changed plugin files: $PLUGIN_DIFF"
  WARNINGS=$((WARNINGS + 1))
fi

# Check ios/ and android/ directories
for dir in "ios/" "android/"; do
  DIR_DIFF=$(git diff --name-only "$TARGET"..HEAD -- "$dir" 2>/dev/null || true)
  if [ -n "$DIR_DIFF" ]; then
    echo "  ⚠  Changed native directory: $dir"
    WARNINGS=$((WARNINGS + 1))
  fi
done

if [ $WARNINGS -eq 0 ]; then
  echo "  ✅ No native config file changes"
fi

echo ""

# ─── 2. package.json dependency changes ───────────────────

echo "▸ Checking dependency changes..."

PKG_DIFF=$(git diff "$TARGET"..HEAD -- package.json 2>/dev/null || true)
if [ -z "$PKG_DIFF" ]; then
  echo "  ✅ No dependency changes"
else
  # Extract added/removed/changed lines (skip metadata like version)
  ADDED=$(echo "$PKG_DIFF" | grep '^\+' | grep -v '^\+\+\+' | grep -v '"version"' | grep -v '"name"' || true)
  REMOVED=$(echo "$PKG_DIFF" | grep '^\-' | grep -v '^\-\-\-' | grep -v '"version"' | grep -v '"name"' || true)

  if [ -n "$ADDED" ] || [ -n "$REMOVED" ]; then
    echo "  ⚠  Dependencies changed:"
    if [ -n "$ADDED" ]; then
      echo "$ADDED" | head -15 | sed 's/^/    /'
    fi
    if [ -n "$REMOVED" ]; then
      echo "$REMOVED" | head -15 | sed 's/^/    /'
    fi
    echo ""
    echo "  → Check if any of these have native code (ios/ or android/ in node_modules)"
    WARNINGS=$((WARNINGS + 1))
  else
    echo "  ✅ Only metadata changes in package.json"
  fi
fi

echo ""

# ─── 3. app.json plugin section changes ──────────────────

echo "▸ Checking Expo plugins..."

PLUGIN_CHANGES=$(git diff "$TARGET"..HEAD -- app.json 2>/dev/null | grep -E '(plugins|permissions|infoPlist|entitlements|intentFilters)' || true)
if [ -z "$PLUGIN_CHANGES" ]; then
  echo "  ✅ No plugin/permission changes in app.json"
else
  echo "  ❌ Plugin or permission changes detected:"
  echo "$PLUGIN_CHANGES" | sed 's/^/    /'
  WARNINGS=$((WARNINGS + 1))
fi

echo ""

# ─── 4. Fingerprint comparison (if available) ────────────

echo "▸ Checking Expo fingerprint..."

if npx @expo/fingerprint --help > /dev/null 2>&1; then
  echo "  Running fingerprint comparison (this may take a moment)..."

  # Save current state
  STASH_RESULT=$(git stash 2>&1 || true)
  STASHED=false
  if echo "$STASH_RESULT" | grep -q "Saved"; then
    STASHED=true
  fi

  # Get target fingerprint
  git checkout -q "$TARGET" 2>/dev/null
  TARGET_FP=$(npx @expo/fingerprint 2>/dev/null || echo "error")

  # Get current fingerprint
  git checkout -q "$CURRENT" 2>/dev/null
  if [ "$STASHED" = true ]; then
    git stash pop -q 2>/dev/null || true
  fi
  CURRENT_FP=$(npx @expo/fingerprint 2>/dev/null || echo "error")

  if [ "$TARGET_FP" = "error" ] || [ "$CURRENT_FP" = "error" ]; then
    echo "  ⏭  Fingerprint comparison failed (non-blocking)"
  elif [ "$TARGET_FP" = "$CURRENT_FP" ]; then
    echo "  ✅ Fingerprints match — native surface area is identical"
  else
    echo "  ❌ Fingerprints differ — native code has changed"
    echo "     Target ($TARGET): ${TARGET_FP:0:16}..."
    echo "     Current ($CURRENT): ${CURRENT_FP:0:16}..."
    WARNINGS=$((WARNINGS + 1))
  fi
else
  echo "  ⏭  @expo/fingerprint not available (install: npx expo install @expo/fingerprint)"
fi

echo ""

# ─── 5. Summary ──────────────────────────────────────────

echo "======================================================"
if [ $WARNINGS -eq 0 ]; then
  echo "  ✅ RESULT: Branch is OTA-safe toward $TARGET"
  echo ""
  echo "  Safe to publish:"
  echo "    eas update --channel preview --message \"your message\""
  echo "    eas update --channel production --message \"your message\""
  echo "======================================================"
  exit 0
else
  echo "  ⚠  RESULT: $WARNINGS warning(s) found — may need new binary build"
  echo ""
  echo "  Review the warnings above. If any involve native code:"
  echo "    eas build --profile production --platform all"
  echo "  Then publish OTA targeting the new binary."
  echo "======================================================"
  exit 1
fi
