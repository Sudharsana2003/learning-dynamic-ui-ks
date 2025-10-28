#!/bin/bash

# PostHog Async Migration Script
# Finds all trackEvent, identifyUser, and trackScreenView calls that need await

echo "🔍 Searching for PostHog calls that need await..."
echo ""

# Function to check if a trackEvent call has .catch on subsequent lines
check_has_catch() {
    local file=$1
    local line=$2
    # Check 10 lines after the PostHog call for .catch
    local end_line=$((line + 10))
    sed -n "${line},${end_line}p" "$file" 2>/dev/null | grep -q "\.catch(" 2>/dev/null
}

# Search for trackEvent calls
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "📊 trackEvent() calls:"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

track_event_calls=0
grep -rn "trackEvent(" frontend/src/ --include="*.tsx" --include="*.ts" | \
  grep -v "await trackEvent" | \
  grep -v "import.*trackEvent" | \
  grep -v "export.*trackEvent" | \
  grep -v "^[[:space:]]*\*" | \
  grep -v "//" | \
  awk -F: '{print $1 ":" $2}' | sort -u | \
while IFS=: read -r file line_num; do
    # Extract just the line number
    line_num=$(echo "$line_num" | awk '{print $1}')
    # Check if this call has .catch() within 5 lines
    if ! check_has_catch "$file" "$line_num"; then
        echo "${file}:${line_num}"
        track_event_calls=$((track_event_calls + 1))
    fi
done

echo ""

# Search for identifyUser calls
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "👤 identifyUser() calls:"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

identify_user_calls=0
grep -rn "identifyUser(" frontend/src/ --include="*.tsx" --include="*.ts" | \
  grep -v "await identifyUser" | \
  grep -v "import.*identifyUser" | \
  grep -v "export.*identifyUser" | \
  grep -v "^[[:space:]]*\*" | \
  grep -v "//" | \
  awk -F: '{print $1 ":" $2}' | sort -u | \
while IFS=: read -r file line_num; do
    line_num=$(echo "$line_num" | awk '{print $1}')
    if ! check_has_catch "$file" "$line_num"; then
        echo "${file}:${line_num}"
        identify_user_calls=$((identify_user_calls + 1))
    fi
done

echo ""

# Search for trackScreenView calls
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "📱 trackScreenView() calls:"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

track_screen_calls=0
grep -rn "trackScreenView(" frontend/src/ --include="*.tsx" --include="*.ts" | \
  grep -v "await trackScreenView" | \
  grep -v "import.*trackScreenView" | \
  grep -v "export.*trackScreenView" | \
  grep -v "^[[:space:]]*\*" | \
  grep -v "//" | \
  awk -F: '{print $1 ":" $2}' | sort -u | \
while IFS=: read -r file line_num; do
    line_num=$(echo "$line_num" | awk '{print $1}')
    if ! check_has_catch "$file" "$line_num"; then
        echo "${file}:${line_num}"
        track_screen_calls=$((track_screen_calls + 1))
    fi
done

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "📝 Summary:"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Count calls by re-running searches (simple count)
TRACK_COUNT=$(grep -r "trackEvent(" frontend/src/ --include="*.tsx" --include="*.ts" | \
  grep -v "await trackEvent" | \
  grep -v "import.*trackEvent" | \
  grep -v "export.*trackEvent" | \
  grep -v "^[[:space:]]*\*" | \
  grep -v "//" | \
  awk -F: '{print $1 ":" $2}' | sort -u | \
  while IFS=: read -r file line_num; do
    line_num=$(echo "$line_num" | awk '{print $1}')
    if ! check_has_catch "$file" "$line_num"; then
        echo "1"
    fi
  done | wc -l | xargs)

IDENTIFY_COUNT=$(grep -r "identifyUser(" frontend/src/ --include="*.tsx" --include="*.ts" | \
  grep -v "await identifyUser" | \
  grep -v "import.*identifyUser" | \
  grep -v "export.*identifyUser" | \
  grep -v "^[[:space:]]*\*" | \
  grep -v "//" | \
  awk -F: '{print $1 ":" $2}' | sort -u | \
  while IFS=: read -r file line_num; do
    line_num=$(echo "$line_num" | awk '{print $1}')
    if ! check_has_catch "$file" "$line_num"; then
        echo "1"
    fi
  done | wc -l | xargs)

SCREEN_COUNT=$(grep -r "trackScreenView(" frontend/src/ --include="*.tsx" --include="*.ts" | \
  grep -v "await trackScreenView" | \
  grep -v "import.*trackScreenView" | \
  grep -v "export.*trackScreenView" | \
  grep -v "^[[:space:]]*\*" | \
  grep -v "//" | \
  awk -F: '{print $1 ":" $2}' | sort -u | \
  while IFS=: read -r file line_num; do
    line_num=$(echo "$line_num" | awk '{print $1}')
    if ! check_has_catch "$file" "$line_num"; then
        echo "1"
    fi
  done | wc -l | xargs)

TOTAL=$((TRACK_COUNT + IDENTIFY_COUNT + SCREEN_COUNT))

echo "trackEvent() calls needing await: $TRACK_COUNT"
echo "identifyUser() calls needing await: $IDENTIFY_COUNT"
echo "trackScreenView() calls needing await: $SCREEN_COUNT"
echo ""
echo "Total calls to update: $TOTAL"
echo ""
echo "⚠️  IMPORTANT:"
echo "   - All these calls must be prefixed with 'await'"
echo "   - Parent functions must be marked 'async'"
echo "   - Or wrap in .catch() if in non-async context"
echo ""
echo "Example fix:"
echo "  // Before"
echo "  trackEvent('video_paused', { episode_id });"
echo ""
echo "  // After (in async function)"
echo "  await trackEvent('video_paused', { episode_id });"
echo ""
echo "  // After (in non-async context like interval/render)"
echo "  trackEvent('video_paused', { episode_id }).catch(console.error);"
echo ""
