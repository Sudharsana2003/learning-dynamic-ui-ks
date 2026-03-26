# OTA Updates Guide — Kadhai Shorts

## Table of Contents

1. [Overview](#overview)
2. [Current State](#current-state)
3. [How Expo EAS Updates Work](#how-expo-eas-updates-work)
4. [How to Use OTA Updates (Step-by-Step)](#how-to-use-ota-updates-step-by-step)
5. [Pitfalls & Known Failures](#pitfalls--known-failures)
6. [Successes & Why OTA Is Worth It](#successes--why-ota-is-worth-it)
7. [Dynamic Component Strategies](#dynamic-component-strategies)
8. [Making Screens OTA-Aware](#making-screens-ota-aware)
9. [Testing OTA Compatibility Between Branches](#testing-ota-compatibility-between-branches)
10. [Action Items & Recommendations](#action-items--recommendations)
11. [References](#references)

---

## Overview

Expo EAS Update delivers JavaScript, asset, and styling changes to production apps **without an app store submission**. It cannot deliver native code changes (new native modules, native config changes, Expo plugin additions).

Kadhai Shorts uses `expo-updates@~29.0.10` with 3 EAS channels (`development`, `preview`, `production`) and a backend-driven force-update system via `AppVersionConfig`.

---

## Current State

### What We Have

| Component | Status | Location |
|-----------|--------|----------|
| `expo-updates` package | Installed (v29.0.10) | `frontend/package.json` |
| OTA check on startup | Auto-fetch + reload | `frontend/App.tsx:303-328` |
| `runtimeVersion` policy | **NOT DEFINED** (gap) | `frontend/app.json` |
| EAS channels | 3 defined | `frontend/eas.json` |
| Backend version check | Force/dismissable update | `frontend/src/hooks/useVersionCheck.ts` |
| Update popup UI | Force + dismissable modes | `frontend/src/components/AppUpdatePopUp.tsx` |
| Feature flags | Remote toggle for coin/IAP/membership | `frontend/src/services/FeatureFlagService.ts` |
| AppState listeners | Auth refresh, analytics, push tokens | `App.tsx`, `AuthManager.ts`, `useAnalytics.ts` |

### Current OTA Flow (App.tsx:303-328)

```
App launches
  → __DEV__? → skip
  → dynamic import('expo-updates')
  → checkForUpdateAsync()
  → if available: fetchUpdateAsync() → reloadAsync() (immediate restart)
```

**Problems with current flow:**
- No user warning before reload — app restarts mid-session
- No foreground re-check — only runs on cold start
- No retry on failure — single attempt, silent fail
- No analytics — we don't track OTA adoption or failures
- No `runtimeVersion` — relies on Expo defaults, risking mismatch

---

## How Expo EAS Updates Work

### The Two-Launch Cycle (Default)

```
Launch 1: App checks for update → downloads in background → applies on NEXT launch
Launch 2: User sees the new code
```

Kadhai Shorts overrides this by calling `reloadAsync()` immediately, which restarts the app as soon as the update downloads. This is aggressive but ensures users get fixes fast.

### Runtime Version Matching

Every EAS Update targets a specific `runtimeVersion`. The installed binary also has a `runtimeVersion`. If they don't match, the update is **silently ignored**.

```
Binary runtimeVersion: "1.0.0"
Update runtimeVersion: "1.0.0"  → ✅ Applied
Update runtimeVersion: "1.0.1"  → ❌ Ignored (no error shown to user)
```

### Channel → Branch Mapping

```
eas.json channel    →  receives updates published to that channel
─────────────────────────────────────────────────────────
development         →  dev builds (Expo Dev Client)
preview             →  internal testing (TestFlight / internal track)
production          →  live app store builds
```

Publish with: `eas update --channel production --message "fix: payment crash"`

---

## How to Use OTA Updates (Step-by-Step)

This is the practical guide. If you've never published an OTA update, start here.

### Prerequisites

```bash
# 1. Install eas-cli (already installed: eas-cli/16.32.0)
npm install -g eas-cli

# 2. Log in to your Expo account
eas login
# Enter your Expo credentials (the account that owns "kadhaishorts" under "victopia")

# 3. Verify you're logged in and see the project
eas whoami
# Should show your Expo username

# 4. Verify project is linked
cd frontend
eas project:info
# Should show: kadhaishorts (owner: victopia)
```

### Scenario 1: Push a Bug Fix to Production

You found a JS bug in production. Here's how to ship a fix in minutes instead of days.

```bash
# Step 1: Make sure you're on the right branch with the fix
cd frontend
git status
# Ensure your fix is committed

# Step 2: Verify the fix is OTA-safe (no native changes)
git diff main..HEAD -- app.json app.config.ts package.json
# If this shows changes to plugins, native deps, or permissions → STOP, you need a new binary

# Step 3: Publish the update to preview channel FIRST (test it)
eas update --channel preview --message "fix: payment verification crash on Android"

# Output will look like:
# ✔ Published update group: 01234567-89ab-cdef-0123-456789abcdef
#   - Android: https://u.expo.dev/update/...
#   - iOS: https://u.expo.dev/update/...

# Step 4: Test on a preview build
# Open your TestFlight / internal track build (built with channel=preview)
# Kill the app completely, reopen it
# The fix should apply (our code auto-fetches and reloads)

# Step 5: Publish to production
eas update --channel production --message "fix: payment verification crash on Android"

# Step 6: Verify it's live
eas update:list --channel production --limit 5
# Should show your update at the top
```

### Scenario 2: Push a Quick UI Tweak

Changed button text, adjusted spacing, fixed a color — pure cosmetic.

```bash
# Same flow, but you can skip preview testing for trivial changes
cd frontend
eas update --channel production --message "ui: adjust episode unlock sheet spacing"
```

### Scenario 3: Roll Back a Bad Update

You pushed an OTA that breaks something. Two options:

```bash
# Option A: Roll forward (push another fix)
# Make your fix, commit it, then:
eas update --channel production --message "fix: revert broken home screen layout"

# Option B: Republish the previous good state
# Find the last good commit
git log --oneline -10

# Check out that commit and publish from it
git checkout <good-commit-hash>
cd frontend
eas update --channel production --message "rollback: revert to pre-broken state"
git checkout main  # go back to main
```

### Scenario 4: Test an Update on a Specific Build

```bash
# List all builds and their channels
eas build:list --limit 10

# List updates on a channel
eas update:list --channel preview --limit 10

# Delete a bad update (removes it so no more users get it)
eas update:delete --group <update-group-id>
```

### Day-to-Day Commands Reference

```bash
# ─── PUBLISHING ───────────────────────────────────────────────

# Publish to preview (always test here first)
eas update --channel preview --message "description of change"

# Publish to production
eas update --channel production --message "description of change"

# Publish from a specific branch (useful in CI)
eas update --channel production --branch main --message "description"

# ─── MONITORING ───────────────────────────────────────────────

# See recent updates on a channel
eas update:list --channel production --limit 10

# See details of a specific update group
eas update:view <update-group-id>

# See which branches map to which channels
eas channel:list

# ─── CLEANUP ──────────────────────────────────────────────────

# Delete an update (stop serving it)
eas update:delete --group <update-group-id>

# ─── DEBUGGING ────────────────────────────────────────────────

# Check if your project config is valid
npx expo-doctor

# See what runtimeVersion your current code would produce
# (once we add fingerprint policy)
npx @expo/fingerprint
```

### What Happens on the User's Device

When you run `eas update --channel production`:

```
1. Update is uploaded to Expo's CDN (takes ~30 seconds)
2. User opens the app (cold start)
3. App.tsx:303-328 runs:
   a. checkForUpdateAsync() → finds your update
   b. fetchUpdateAsync() → downloads the JS bundle (~2-5 seconds on 4G)
   c. reloadAsync() → app restarts with new code
4. User sees the fix immediately after restart
```

**If the user is already using the app:**
- They won't get the update until they kill and reopen
- Our current code only checks on cold start (no foreground re-check)
- This is a gap we should fix (see Action Items)

**If the update crashes:**
- Expo's error recovery detects the crash (before root component renders)
- Automatically rolls back to the previous working update
- User experiences a brief flash but lands on working code

### When to Use OTA vs App Store Release

```
Use OTA when:
  ✅ Bug fix in JS/TS code
  ✅ UI layout or styling change
  ✅ Text/copy change
  ✅ Analytics fix
  ✅ Cache logic update
  ✅ API response handling update
  ✅ Feature flag logic change
  ✅ New images/icons (imported in JS)

Use App Store release when:
  ❌ Added/removed/upgraded a native package (check package.json diff)
  ❌ Changed app.json plugins, permissions, or infoPlist
  ❌ Changed withCapturePrevention.js or any build plugin
  ❌ Changed app icon, splash screen (native resources)
  ❌ Need to change environment variables (.env)
  ❌ Upgraded Expo SDK version
  ❌ Changed anything in ios/ or android/ directories

Not sure? Run the OTA compatibility check:
  → See "Testing OTA Compatibility Between Branches" section
```

### Adding OTA Scripts to package.json

Add these to `frontend/package.json` for convenience:

```json
{
  "scripts": {
    "ota:preview": "eas update --channel preview",
    "ota:production": "eas update --channel production",
    "ota:list": "eas update:list --channel production --limit 10",
    "ota:check": "./scripts/check-ota-compat.sh main"
  }
}
```

Then use:
```bash
npm run ota:preview -- --message "fix: home screen crash"
npm run ota:production -- --message "fix: home screen crash"
npm run ota:list
npm run ota:check
```

### Common Mistakes (and How to Avoid Them)

| Mistake | What happens | How to avoid |
|---------|-------------|--------------|
| Publishing to `production` without testing on `preview` | Broken update goes to all users | Always `--channel preview` first |
| Forgetting to commit before `eas update` | Publishes dirty/partial state | `git status` before publishing |
| Publishing after adding a native dep | Users who get the update crash on launch | Run OTA compat check first |
| Publishing from wrong branch | Unfinished feature goes live | Verify `git branch` before publishing |
| Not checking `eas update:list` after | No idea if publish succeeded | Always verify after publish |
| Thinking users get it instantly | Bug stays live for hours | Users must cold-start; consider foreground check |

---

## Pitfalls & Known Failures

### 1. Runtime Version Mismatch (Silent Failure)

**What happens:** You publish an OTA update, but no users receive it. Zero errors in your dashboard.

**Why:** The update's `runtimeVersion` doesn't match installed binaries. This happens when:
- You added/removed/upgraded a native dependency (e.g., added `expo-camera`)
- You upgraded Expo SDK (51→52, 52→53, etc.)
- You changed an Expo plugin in `app.json` (e.g., modified `expo-video` config)
- You're using `fingerprint` policy with monorepos and the fingerprint drifted

**Impact on Kadhai Shorts:** We have NO `runtimeVersion` defined. This means Expo uses a default that may not catch native changes reliably.

**Fix:** Define `runtimeVersion` policy explicitly (see [Action Items](#action-items--recommendations)).

### 2. .env Values Baked at Build Time

**What happens:** You change `API_BASE_URL` or a feature toggle in `.env`, publish an OTA, and nothing changes.

**Why:** Environment variables from `eas env:pull` are embedded during `eas build`, not during `eas update`. OTA updates carry JS bundles and assets — not environment files.

**Impact on Kadhai Shorts:** If we ever need to switch API endpoints or change build-time config, OTA won't help. Must use feature flags (which we already have via `FeatureFlagService`) or a new binary.

### 3. Asset Crashes

**What happens:** App crashes on a screen that references a new image or font added in the OTA update.

**Why:** The binary was built without that asset. The OTA bundle references it, but it doesn't exist on disk. Works fine in dev because Metro bundles everything dynamically.

**Impact on Kadhai Shorts:** Adding new images to home sections, new icons in payment UI, or new fonts would crash if delivered via OTA without the asset being in the original binary's `assetBundlePatterns`.

**Fix:** Either include assets in the update bundle (they auto-include if imported in JS) or verify asset presence before rendering.

### 4. Native Boundary Violation (Hard Crash)

**What happens:** App crashes on launch after OTA update. Error recovery kicks in and rolls back, but users experience a flash crash.

**Why:** The JS bundle calls a native module that doesn't exist in the installed binary. Examples:
- Added `react-native-mmkv` and pushed OTA before building
- Upgraded `expo-video` to a version with new native APIs
- Added a new Expo plugin to `app.json`

**Impact on Kadhai Shorts:** Our native surface area includes: `react-native-mmkv` (NitroModules), `expo-video`, `expo-secure-store`, `expo-notifications`, `expo-live-activity`, `expo-background-fetch`, `expo-apple-authentication`, `@react-native-google-signin`, `expo-alternate-app-icons`, `react-native-purchases` (RevenueCat). Any changes to these require a new binary.

### 5. Immediate Reload Disrupts User Session

**What happens:** User is watching a video or mid-purchase, app suddenly restarts.

**Why:** Our current `App.tsx` calls `reloadAsync()` immediately after fetching an update — no user prompt.

**Impact on Kadhai Shorts:** This is **critical** for us because:
- Video playback sessions can be 30+ minutes
- Payment flows (RevenueCat purchase → backend verify) are multi-step and non-idempotent from the user's perspective
- A reload mid-purchase could leave the user confused (even though our backend is idempotent)

### 6. Update Adoption Is Not Instant

**What happens:** You push a critical fix at 10% rollout. After 2 hours, adoption is still at 3%.

**Why:** Even with immediate reload, users must cold-start the app to trigger the check. Background users, users in long sessions, and users who swipe-kill never trigger the check until next open.

**Impact on Kadhai Shorts:** For critical payment or streaming fixes, we can't rely on OTA alone for instant rollout. Need backend-side fallbacks (feature flags, graceful degradation).

### 7. Channel Mishaps

**What happens:** Untested code goes to production users.

**Why:** Published to wrong channel (`eas update --channel production` instead of `--channel preview`). No confirmation prompt.

**Fix:** CI/CD pipeline should enforce channel based on branch name. Never publish to production manually.

---

## Successes & Why OTA Is Worth It

### Real-World Wins

- **MTA Mobile (NYC Transit):** 350K DAU, pushes emergency fixes within minutes of bug reports. Zero app store delay.
- **Deployment speed:** Teams report 12-15 minute OTA deploys vs. 1-3 day app store review cycles.
- **SDK 55 bundle diffing:** 75% smaller update downloads — critical for users on slow Indian mobile networks.
- **Automatic rollback:** If an OTA update crashes before root component renders, `expo-updates` rolls back to the last working version automatically.

### What OTA Is Perfect For

| Use Case | Example in Kadhai Shorts |
|----------|--------------------------|
| Bug fixes in JS logic | Fix payment verification error handling |
| UI tweaks | Adjust home screen layout, fix spacing |
| Copy changes | Update episode unlock sheet text |
| Analytics fixes | Fix broken PostHog event tracking |
| Cache logic updates | Adjust TTLs, fix cache key bugs |
| API response handling | Handle new response fields gracefully |
| Feature flag logic | Update flag evaluation logic |

### What OTA Cannot Do

| Use Case | Why Not |
|----------|---------|
| Add `expo-camera` | New native module |
| Upgrade `expo-video` | Native API change |
| Change app icon | Native resource |
| Add push notification category | Native config (`infoPlist`) |
| Change `react-native-mmkv` version | NitroModules native code |
| Add deep link scheme | Native `intentFilters` change |

---

## Dynamic Component Strategies

There are three tiers for keeping UI dynamic, each with different trade-offs. They are **not mutually exclusive** — the right approach is to use all three where they make sense.

```
┌──────────────────────────────────────────────────────────────────────┐
│                     DYNAMISM SPECTRUM                                │
│                                                                      │
│  OTA-Friendly RN          Server-Driven UI           WebView         │
│  ──────────────          ────────────────           ──────────       │
│  Full RN code             JSON → RN components       HTML/CSS/JS     │
│  Delivered via EAS        Delivered via API           Delivered via   │
│  Update                   response                   web server      │
│                                                                      │
│  Update speed:            Update speed:               Update speed:  │
│  Minutes (OTA publish)    Instant (API change)        Instant (deploy│
│                                                       web server)    │
│                                                                      │
│  Capabilities:            Capabilities:               Capabilities:  │
│  Full RN power            Limited to registered       Full web power │
│  Animations, gestures,    component library           but no native  │
│  native modules           Layouts, text, images,      access without │
│                           actions                     bridge         │
│                                                                      │
│  Risk:                    Risk:                       Risk:          │
│  Runtime mismatch         Schema mismatch,            Performance,   │
│  Native boundary          limited expressiveness      bridge bugs,   │
│  violations                                           UX mismatch    │
└──────────────────────────────────────────────────────────────────────┘
```

### Strategy 1: OTA-Friendly React Native Components

Standard React Native code delivered via `eas update`. This is what we do today.

**Best for:** Complex interactive screens — video player, seekbar, gesture-heavy UI, anything that needs `react-native-reanimated`, native module access, or tight native integration.

**Update latency:** Minutes (publish OTA → user cold starts app → update downloads → reload).

**Constraints:**
- Cannot change native modules or Expo plugins
- User must restart app (or we trigger `reloadAsync()`)
- Rollout is not instant — depends on user session behavior

**Where to use in Kadhai Shorts:**
- Video player and feed (`VideoScreen`, `VideoFeedItem`)
- DraggableSeekbar, gesture-based controls
- Anything using `react-native-reanimated`, `expo-video`, MMKV
- Navigation structure, tab bar

**Example — safe OTA change:**
```typescript
// Changing sort order of home sections — pure JS logic
// ✅ OTA-safe: no native deps, just data transformation
const sortedSections = sections.sort((a, b) => a.priority - b.priority);
```

### Strategy 2: Server-Driven UI (SDUI)

The server returns a JSON schema describing **what to render**, and the client has a registry of pre-built components that it maps to. The client is a "dumb renderer" — it doesn't decide layout or content, the server does.

**Best for:** Content-heavy screens where layout and sections change frequently — home screen, promotional banners, onboarding, marketing surfaces.

**Update latency:** Instant — next API call renders the new UI. No OTA, no app store.

**How it works:**

```
Server response:
{
  "screen": "home",
  "sections": [
    {
      "type": "hero_banner",
      "props": { "title": "New Release", "image_url": "...", "show_id": 42 }
    },
    {
      "type": "horizontal_rail",
      "props": { "title": "Continue Watching", "items": [...] }
    },
    {
      "type": "promotion_card",
      "props": { "text": "Unlock full series for ₹15", "action": "navigate_to_unlock" }
    }
  ]
}

Client renderer:
const COMPONENT_REGISTRY = {
  hero_banner: HeroBannerSection,
  horizontal_rail: HorizontalRailSection,
  promotion_card: PromotionCardSection,
  genre_grid: GenreGridSection,
  // ... pre-built RN components
};

function SDUIRenderer({ sections }) {
  return sections.map(section => {
    const Component = COMPONENT_REGISTRY[section.type];
    if (!Component) return null;  // Unknown type → skip gracefully
    return <Component key={section.id} {...section.props} />;
  });
}
```

**Key design principles (learned from Airbnb, Shopify, Delivery Hero):**

| Principle | Detail |
|-----------|--------|
| **Component registry** | Client pre-builds a fixed set of components. Server picks from this set. Client ignores unknown types. |
| **Sections as atoms** | Each section is self-contained — own data, own layout. Sections can be reordered, added, removed server-side. |
| **Actions as intents** | Don't send raw URLs. Send action intents (`navigate_to_show`, `open_purchase_sheet`) that the client maps to native navigation. |
| **Versioned schema** | Include a `schema_version` in responses. Client can gracefully degrade if server sends a newer schema than client understands. |
| **Fallback for unknown** | `if (!COMPONENT_REGISTRY[type]) return null` — the client renders what it can, skips what it can't. |

**Where to use in Kadhai Shorts:**

| Screen / Area | SDUI Candidate? | Reasoning |
|--------------|-----------------|-----------|
| Home screen sections | **Yes — strong** | Sections already come from API. Make the API return layout instructions, not just data. |
| Promotional banners | **Yes — strong** | Marketing can push new promotions without any code change. |
| Episode unlock sheet | **Partial** | Price and CTA text from server, but purchase flow stays native. |
| Onboarding screens | **Yes** | Iterate on onboarding copy/layout without releases. |
| Video player | **No** | Too interactive, needs native modules. |
| Settings | **No** | Rarely changes, not worth the abstraction. |

**Existing SDUI-adjacent patterns we already have:**
- Home API returns sections with types — we already render based on section type
- Feature flags control which UI elements appear
- `FeatureFlagService` toggles monetization mode

**Gap to close:** Our home API returns **data**, not **layout**. To move to SDUI, the API would also specify: section order, section type (component to render), section props (title, subtitle, action), and visibility rules.

**Frameworks to consider:**
- [Rise Tools](https://rise.tools/docs/intro) — SDUI framework built specifically for React Native, supports real-time updates via WebSocket
- [Nativeblocks](https://nativeblocks.io/) — Visual SDUI editor with RN support
- Custom implementation — often simpler for focused use cases (just a JSON schema + component registry)

**Recommendation for Kadhai Shorts:** Start custom (component registry pattern) rather than adopting a framework. Our home screen already fetches sections from API — extend the response format to include layout hints. Graduate to Rise Tools only if we need real-time updates or visual editing.

### Strategy 3: WebView Screens

Embed a web page (hosted on your own server) inside the app using `react-native-webview`. The web page is a full HTML/CSS/JS app that communicates with the native shell via a message bridge.

**Best for:** Screens that change frequently, don't need native performance, and benefit from web deployment speed — promotional pages, help/FAQ, payment information pages, terms & conditions, admin-facing screens inside the app.

**Update latency:** Instant — deploy your web server, all app instances see the change on next load.

**Architecture:**

```
┌─────────────────────────────┐
│ React Native App            │
│                             │
│  ┌───────────────────────┐  │
│  │ WebView               │  │
│  │ ┌───────────────────┐ │  │
│  │ │ Your web page      │ │  │
│  │ │ (HTML/CSS/JS)      │ │  │
│  │ └───────────────────┘ │  │
│  └───────────┬───────────┘  │
│              │ postMessage  │
│              ▼              │
│  ┌───────────────────────┐  │
│  │ Native Bridge Handler │  │
│  │ • navigate(screen)    │  │
│  │ • getAuthToken()      │  │
│  │ • purchase(productId) │  │
│  │ • getTheme()          │  │
│  └───────────────────────┘  │
└─────────────────────────────┘
```

**Communication pattern (typed message bridge):**

```typescript
// === Native side (React Native) ===
type BridgeMessage =
  | { action: 'navigate'; payload: { screen: string; params?: object } }
  | { action: 'purchase'; payload: { productId: string } }
  | { action: 'getAuthToken'; requestId: string }
  | { action: 'close' };

function handleWebViewMessage(event: WebViewMessageEvent) {
  const message: BridgeMessage = JSON.parse(event.nativeEvent.data);

  switch (message.action) {
    case 'navigate':
      navigation.navigate(message.payload.screen, message.payload.params);
      break;
    case 'purchase':
      PurchaseService.purchaseCoinPackage(message.payload.productId, callbacks);
      break;
    case 'getAuthToken':
      const token = await AuthManager.getValidToken();
      webViewRef.current?.injectJavaScript(
        `window.handleNativeResponse(${JSON.stringify({ requestId: message.requestId, token })})`
      );
      break;
    case 'close':
      navigation.goBack();
      break;
  }
}

// === Web side (inside WebView) ===
function sendToNative(message: BridgeMessage) {
  if (window.ReactNativeWebView) {
    window.ReactNativeWebView.postMessage(JSON.stringify(message));
  } else {
    // Fallback for browser testing
    console.log('Bridge message:', message);
  }
}
```

**Where to use in Kadhai Shorts:**

| Screen / Area | WebView Candidate? | Reasoning |
|--------------|-------------------|-----------|
| Coin purchase page | **Partial** | Product listing & marketing copy via WebView, but actual RevenueCat purchase MUST stay native (App Store policy) |
| Promotional/offer pages | **Yes — strong** | Weekend pass offers, referral pages, seasonal campaigns. Deploy and iterate without any app update. |
| Help / FAQ / Support | **Yes — strong** | Content-heavy, changes often, no native features needed. |
| Terms & Privacy | **Yes** | Legal text changes shouldn't require app updates. |
| Payment receipt / history | **Possible** | Read-only, could be web-rendered. |
| Home screen | **No** | Performance-critical, needs smooth scrolling, animations. |
| Video player | **No** | Needs native video APIs, gestures. |
| Episode unlock sheet | **No** | Small component, tightly coupled to native purchase flow. |

**Critical constraints:**
- **App Store policy:** Actual IAP transactions MUST go through native StoreKit/Billing. WebView can show product info and trigger the purchase via bridge, but the purchase itself happens native-side.
- **Performance:** WebView has ~200-500ms load time. Not suitable for primary navigation screens.
- **Theming:** Web page must match app's dark/light theme. Pass theme via URL params or bridge.
- **Auth:** Web page needs auth token. Inject via bridge, never via URL query params (security risk).
- **Offline:** WebView screens **do not work offline**. Every WebView screen needs a native fallback. See below.

**Shopify's approach (Mobile Bridge):** Shopify's [Mobile Bridge](https://shopify.engineering/mobilebridge-native-webviews) injects a typed bridge object into WebViews, enabling request-response callbacks and clean separation. Their non-performance-critical features (settings, help, merchant tools) are WebView-based for rapid iteration while keeping the core shopping experience native.

#### Offline Fallback Strategy for WebView Screens

WebView screens fetch HTML from a remote server. If the user has no internet, the WebView shows a blank white screen or a browser error page. Every WebView screen **must** have a native fallback.

**Three fallback tiers (pick per screen):**

```
Tier 1 — Hide entirely
  When offline, don't render the WebView at all.
  Best for: optional content like promo banners, campaigns.
  The screen works fine without it — user just doesn't see the promo.

Tier 2 — Placeholder component
  Replace the WebView with a static native RN component that shows
  meaningful but limited content (cached text, last-known state, etc.).
  Best for: help/FAQ (show cached articles), referral page (show referral code only).

Tier 3 — "Connect to Internet" screen
  Replace the WebView with a full-screen native component that tells
  the user they need connectivity for this feature.
  Best for: screens that are entirely web-dependent and have no meaningful
  offline state — e.g., detailed support pages, interactive forms.
```

**Implementation pattern:**

```typescript
import { useNetInfo } from '@react-native-community/netinfo';
// OR use the existing useNetworkCheck hook

interface WebViewScreenProps {
  url: string;
  fallback: 'hide' | 'placeholder' | 'connect-prompt';
  placeholderComponent?: React.ReactNode;
}

function WebViewScreen({ url, fallback, placeholderComponent }: WebViewScreenProps) {
  const { isConnected } = useNetInfo();

  // Tier 1: Hide entirely — render nothing
  if (!isConnected && fallback === 'hide') {
    return null;
  }

  // Tier 2: Show placeholder component
  if (!isConnected && fallback === 'placeholder') {
    return placeholderComponent ?? <OfflinePlaceholder />;
  }

  // Tier 3: Show "Connect to Internet" prompt
  if (!isConnected && fallback === 'connect-prompt') {
    return <ConnectToInternetScreen />;
  }

  // Online — render WebView
  return (
    <WebView
      source={{ uri: url }}
      onError={() => {
        // WebView loaded but page failed (server down, 500, etc.)
        // Show the same fallback as offline
      }}
    />
  );
}

// Reusable "Connect to Internet" component
function ConnectToInternetScreen() {
  return (
    <View style={styles.container}>
      <WifiOffIcon />
      <Text style={styles.title}>No Internet Connection</Text>
      <Text style={styles.subtitle}>
        Connect to the internet to view this page
      </Text>
    </View>
  );
}

// Reusable offline placeholder (shows last-known content or generic message)
function OfflinePlaceholder() {
  return (
    <View style={styles.container}>
      <Text style={styles.subtitle}>Content unavailable offline</Text>
    </View>
  );
}
```

**Fallback assignment per screen:**

| WebView Screen | Fallback Tier | Reasoning |
|----------------|--------------|-----------|
| Promo banner (in home) | **Tier 1 — Hide** | Home screen works fine without it. Just don't show the banner. |
| Help / FAQ | **Tier 2 — Placeholder** | Show cached FAQ titles or "FAQ unavailable offline" |
| Referral page | **Tier 2 — Placeholder** | Show referral code (cached locally) without the full web page |
| Campaign landing page | **Tier 3 — Connect prompt** | Entirely server-dependent, no meaningful offline state |
| Terms & Privacy | **Tier 2 — Placeholder** | Cache the last-fetched HTML locally, show stale version offline |
| Support / Contact | **Tier 3 — Connect prompt** | Needs server to submit tickets |

**Additional offline considerations:**
- **Re-check on reconnect:** When `isConnected` flips back to `true`, automatically reload the WebView (use `useNetInfo` listener or `AppState` change + connectivity check)
- **Loading timeout:** If WebView takes >5 seconds to load even when "online" (flaky connection), show the fallback with a retry button
- **Cache HTML locally:** For critical WebView screens (terms, FAQ), cache the HTML response in MMKV on successful loads. Serve from cache when offline. Stale content is better than no content.
- **Don't flash:** If connectivity check is async and takes 100-200ms, show a skeleton/shimmer first rather than flashing the WebView → fallback

### Strategy Comparison for Kadhai Shorts Screens

| Screen | OTA RN | SDUI | WebView | Recommendation |
|--------|--------|------|---------|----------------|
| **Home screen layout** | Current | Best fit | No | Migrate to SDUI for section ordering & promo injection |
| **Home screen components** | Best fit | - | No | Keep as OTA RN (smooth scroll, animations) |
| **Video player** | Best fit | No | No | Stay native RN, OTA for JS fixes |
| **Episode unlock sheet** | Best fit | Partial | No | Keep native, server-driven pricing/copy |
| **Coin purchase modal** | Current | Partial | Partial | SDUI for package display, native for purchase |
| **Promotional campaigns** | Slow | Possible | Best fit | WebView — deploy campaigns in hours, not days |
| **Help / FAQ** | Overkill | No | Best fit | WebView — content changes constantly |
| **Referral page** | Current | Possible | Best fit | WebView — marketing controls it directly |
| **Onboarding** | Current | Best fit | Possible | SDUI — iterate on flow without releases |
| **Settings** | Best fit | No | No | Rarely changes, stay native RN |

### Hybrid Approach (Recommended)

Use all three strategies in layers:

```
Layer 1 — Native RN (OTA-updatable):
  Core experience: video player, feed, navigation, purchase flows
  Updated via: eas update (minutes)

Layer 2 — Server-Driven UI:
  Home screen section layout, promotional surfaces, onboarding
  Updated via: API response changes (instant, no client deploy)

Layer 3 — WebView:
  Help, FAQ, campaigns, referral pages, legal content
  Updated via: Web server deploy (instant)

All three coexist. A single screen can mix them:
  HomeScreen = SDUI layout + OTA-delivered RN section components
  UnlockSheet = Native purchase flow + server-driven pricing text
  PromoBanner = WebView inside a native modal
```

---

## Making Screens OTA-Aware

"OTA-aware" means a screen **gracefully handles** the transition between old and new code, data shape changes, and mid-session reloads.

### General Principles

1. **Never reload during critical flows** — defer OTA apply until user is in a safe state
2. **Feature flags over hardcoded logic** — toggle behavior remotely without any update
3. **Validate API responses** — don't assume response shapes; new fields or removed fields shouldn't crash
4. **Cache versioning** — old cached data from pre-update should not crash new code
5. **Optimistic UI with rollback** — payment and unlock flows should handle interrupted state

### Home Screen (`HomeScreen.tsx`)

**Current risks:**
- OTA reload during home data fetch → partial state, potential blank screen
- New section types added server-side → old code doesn't know how to render them
- Cache from old version → new code expects different data shape

**Recommendations:**

```
1. SAFE RELOAD WINDOW
   - Only allow OTA reload when home screen is idle (not mid-fetch, not mid-scroll)
   - Use a "pending update" state: download update, defer reload until safe

2. UNKNOWN SECTION TYPE HANDLING
   - HomeScreen should skip/ignore section types it doesn't recognize
   - Server can deploy new section types; old app versions just don't show them
   - Example: if (section.type === 'unknown') return null;

3. CACHE MIGRATION
   - HomeCacheService should include a cache version key
   - On app update (detected via Updates.manifest), invalidate stale caches
   - Prevents old-format cached data from crashing new parsing code

4. FEATURE FLAG REFRESH ON FOREGROUND
   - Already partially implemented via useCacheRefreshEvents
   - Add: FeatureFlagService.refreshFlags() on app foreground
   - Ensures post-OTA feature flag state is fresh

5. LOADING/ERROR STATES
   - Ensure home screen has proper skeleton/shimmer during re-fetch after OTA
   - Don't show blank screen if cache is invalidated post-update
```

### Payment Pages (Coin Purchase, IAP Content Purchase)

**Current risks:**
- OTA reload mid-purchase → RevenueCat transaction completes, but frontend never calls `verifyPurchase()`
- Price/package changes via OTA → UI shows old prices from cache
- Feature flag change (coin → IAP switch) mid-session → wrong purchase flow triggered

**Recommendations:**

```
1. BLOCK OTA RELOAD DURING PURCHASE
   - Set a global flag: isPurchaseInProgress = true
   - OTA check should DEFER reloadAsync() while this flag is true
   - Apply update only after purchase completes or fails

2. PURCHASE RECOVERY ON LAUNCH
   - On app start (post-OTA reload), check for pending RevenueCat transactions
   - Call restorePurchases() to sync any purchases that completed during reload
   - PurchaseService and ContentPurchaseService should handle this

3. STALE PACKAGE CACHE
   - Coin packages and content purchase packages should refresh on foreground
   - Don't cache RevenueCat offerings longer than session duration
   - Price changes from App Store Connect propagate via RevenueCat, not our cache

4. FEATURE FLAG GUARD
   - Before showing any purchase UI, re-check feature flags
   - Don't rely on cached flag state for monetization mode decision
   - isCoinSystemEnabled() vs isShowLevelUnlockEnabled() must be fresh

5. IDEMPOTENT VERIFICATION
   - Already implemented (webhook + client verify pattern)
   - Document: if OTA reloads mid-purchase, the webhook path handles it
   - User may see "purchase successful" on next launch via restorePurchases()
```

### Video Screen (`VideoScreen.tsx`)

**Current risks:**
- OTA reload during playback → video stops, user loses position
- Stream URL cache (30-min TTL) may reference old format after update
- Episode unlock state in MMKV may conflict with new unlock logic

**Recommendations:**

```
1. BLOCK OTA DURING PLAYBACK
   - If video is actively playing (player.status === 'playing'), defer reload
   - Show a subtle banner: "Update available — will apply when you're done"
   - Apply on next navigation away from video screen

2. STREAM CACHE COMPATIBILITY
   - Stream cache keys already include language code
   - Add: invalidate stream cache on OTA update detection
   - New code might construct stream URLs differently

3. EPISODE UNLOCK RECONCILIATION
   - Already have cross-device reconciliation (reconcileUnlock)
   - Same mechanism handles post-OTA state: if backend says unlocked but
     MMKV says locked, bust the cache
   - No additional work needed here

4. SEEKBAR / PROGRESS PERSISTENCE
   - Save watch position to backend before OTA reload
   - On resume, fetch last position and seek to it
   - useVideoCache already handles position; ensure it persists pre-reload
```

### Episode Unlock Sheet (`EpisodeUnlockSheet.tsx`)

**Current risks:**
- Package prices change server-side, but cached offerings show old price
- Monetization mode switches (coin → IAP) while sheet is open

**Recommendations:**

```
1. FRESH DATA ON SHEET OPEN
   - Fetch packages/offerings each time the sheet opens, not from cache
   - Show loading spinner while fetching (already implemented)

2. MONETIZATION MODE CHECK
   - Re-check isTicketMode on sheet open, not on screen mount
   - If mode changed mid-session (feature flag refresh), close sheet and re-evaluate

3. PURCHASE BUTTON GUARD
   - Disable purchase button while any OTA update is being applied
   - Prevent race condition between reload and purchase initiation
```

### Profile & Settings Screens

**Lower risk** — mostly read-only. Recommendations:

```
1. VERSION DISPLAY
   - Show both app version AND OTA update ID (Updates.manifest?.id)
   - Helps debug which JS bundle the user is actually running
   - Add to settings/about screen

2. MANUAL UPDATE CHECK
   - Add "Check for updates" button in settings
   - Calls checkForUpdateAsync() with user-facing feedback
   - Good for support: "tap Check for Updates and tell us what you see"
```

---

## Testing OTA Compatibility Between Branches

This section describes how to verify that a feature branch can be safely delivered as an OTA update to binaries built from another branch (typically `main` or `production`).

### Concept: "OTA-Proof" Branch

A branch is **OTA-proof toward a target branch** if:
1. It has **no native code changes** compared to the target
2. Its `runtimeVersion` fingerprint **matches** the target's binary
3. It introduces **no new assets** that aren't bundled in the target binary (or are included in the update bundle)
4. Its JS bundle **doesn't reference native modules** absent from the target binary

### Method 1: Expo Fingerprint Comparison (Recommended)

The `@expo/fingerprint` tool computes a hash of your project's **native surface area** — everything that would require a new binary build.

```bash
# Install (one-time)
npx expo install @expo/fingerprint

# Step 1: Get fingerprint of the target branch (what's in production)
git stash  # or commit your work
git checkout main
cd frontend
npx @expo/fingerprint --json > /tmp/fingerprint-main.json

# Step 2: Get fingerprint of your feature branch
git checkout feature/my-branch
npx @expo/fingerprint --json > /tmp/fingerprint-feature.json

# Step 3: Compare
npx @expo/fingerprint --diff /tmp/fingerprint-main.json /tmp/fingerprint-feature.json
```

**Reading the output:**

```
# ✅ OTA-safe — no native diff
No differences found

# ❌ NOT OTA-safe — native changes detected
Differences found:
  - ios.infoPlist.NSCameraUsageDescription (added)
  - android.permissions (changed: added CAMERA)
  - expoModules (changed: added expo-camera@15.0.0)
```

If the diff is empty, the branch is OTA-proof. If it shows changes, you need a new binary build.

### Method 2: Manual Native Diff Checklist

When `@expo/fingerprint` isn't available or you want a quick manual check:

```bash
# From your feature branch, diff against target
git diff main..HEAD -- \
  frontend/app.json \
  frontend/app.config.ts \
  frontend/eas.json \
  frontend/package.json \
  frontend/ios/ \
  frontend/android/ \
  frontend/withCapturePrevention.js \
  frontend/*.plugin.js
```

**Check each changed file:**

| File | OTA-safe changes | Requires new binary |
|------|-----------------|---------------------|
| `app.json` | `version` bump, `splash` image | New `plugins`, `permissions`, `infoPlist` keys |
| `app.config.ts` | JS logic, env var reads | New Expo config plugins |
| `package.json` | JS-only deps (`lodash`, `dayjs`) | Native deps (`expo-camera`, `react-native-*`) |
| `eas.json` | Channel names, submit config | - |
| `ios/` or `android/` | - (shouldn't exist in managed workflow) | Any changes |
| Plugin files (`with*.js`) | - | Any changes (they modify native code) |

### Method 3: Dependency-Level Native Check

```bash
# List all dependency changes between branches
git diff main..HEAD -- frontend/package.json | grep '"[+-]'

# For each added/changed/removed package, check if it has native code:
# Option A: Check if the package has ios/ or android/ directories
ls node_modules/<package-name>/ios 2>/dev/null && echo "NATIVE" || echo "JS-only"
ls node_modules/<package-name>/android 2>/dev/null && echo "NATIVE" || echo "JS-only"

# Option B: Check the expo module config
cat node_modules/<package-name>/expo-module.config.json 2>/dev/null
# If this file exists, the package has native code
```

### Method 4: CI/CD Automated Check (Recommended for Teams)

Add this to your CI pipeline to automatically flag PRs that are NOT OTA-safe:

```yaml
# .github/workflows/ota-check.yml
name: OTA Compatibility Check

on:
  pull_request:
    branches: [main]
    paths:
      - 'frontend/**'

jobs:
  ota-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0  # Full history for diff

      - uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Install dependencies
        working-directory: frontend
        run: npm ci

      - name: Get base branch fingerprint
        run: |
          git checkout ${{ github.base_ref }}
          cd frontend
          npx @expo/fingerprint --json > /tmp/base-fingerprint.json

      - name: Get PR branch fingerprint
        run: |
          git checkout ${{ github.head_ref }}
          cd frontend
          npx @expo/fingerprint --json > /tmp/pr-fingerprint.json

      - name: Compare fingerprints
        id: fingerprint-diff
        run: |
          cd frontend
          DIFF=$(npx @expo/fingerprint --diff /tmp/base-fingerprint.json /tmp/pr-fingerprint.json 2>&1)
          if [ -z "$DIFF" ] || echo "$DIFF" | grep -q "No differences"; then
            echo "ota_safe=true" >> $GITHUB_OUTPUT
            echo "✅ This PR is OTA-safe. Can be delivered as an OTA update."
          else
            echo "ota_safe=false" >> $GITHUB_OUTPUT
            echo "⚠️ This PR has native changes. Requires a new binary build."
            echo "$DIFF"
          fi

      - name: Add PR label
        uses: actions/github-script@v7
        with:
          script: |
            const otaSafe = '${{ steps.fingerprint-diff.outputs.ota_safe }}' === 'true';
            const label = otaSafe ? 'ota-safe' : 'needs-binary-build';
            const removeLabel = otaSafe ? 'needs-binary-build' : 'ota-safe';

            try {
              await github.rest.issues.removeLabel({
                owner: context.repo.owner,
                repo: context.repo.repo,
                issue_number: context.issue.number,
                name: removeLabel
              });
            } catch (e) { /* label didn't exist */ }

            await github.rest.issues.addLabels({
              owner: context.repo.owner,
              repo: context.repo.repo,
              issue_number: context.issue.number,
              labels: [label]
            });
```

### Method 5: Quick Local Script

Save this as `frontend/scripts/check-ota-compat.sh`:

```bash
#!/bin/bash
# Usage: ./scripts/check-ota-compat.sh [target-branch]
# Example: ./scripts/check-ota-compat.sh main

set -e

TARGET=${1:-main}
CURRENT=$(git branch --show-current)

echo "🔍 Checking OTA compatibility: $CURRENT → $TARGET"
echo ""

# 1. Check native file changes
echo "=== Native File Changes ==="
NATIVE_DIFF=$(git diff "$TARGET"..HEAD -- \
  app.json \
  app.config.ts \
  package.json \
  ios/ android/ \
  withCapturePrevention.js \
  '*.plugin.js' \
  2>/dev/null || true)

if [ -z "$NATIVE_DIFF" ]; then
  echo "✅ No changes to native config files"
else
  echo "⚠️  Changes detected in native config files:"
  git diff --name-only "$TARGET"..HEAD -- \
    app.json app.config.ts package.json \
    ios/ android/ \
    withCapturePrevention.js '*.plugin.js' 2>/dev/null
fi

echo ""

# 2. Check package.json for native deps
echo "=== Dependency Changes ==="
PKG_DIFF=$(git diff "$TARGET"..HEAD -- package.json)
if [ -z "$PKG_DIFF" ]; then
  echo "✅ No dependency changes"
else
  echo "Changed dependencies:"
  git diff "$TARGET"..HEAD -- package.json | grep '^\+.*"' | grep -v '^\+\+\+' | head -20
  echo ""
  echo "⚠️  Verify each changed dependency is JS-only (no native code)"
fi

echo ""

# 3. Check app.json plugin changes
echo "=== Plugin Changes ==="
PLUGIN_DIFF=$(git diff "$TARGET"..HEAD -- app.json | grep -A2 -B2 'plugins' || true)
if [ -z "$PLUGIN_DIFF" ]; then
  echo "✅ No plugin changes"
else
  echo "⚠️  Plugin changes detected:"
  echo "$PLUGIN_DIFF"
fi

echo ""

# 4. Fingerprint comparison (if available)
echo "=== Fingerprint Comparison ==="
if command -v npx &> /dev/null && npx @expo/fingerprint --help &> /dev/null 2>&1; then
  npx @expo/fingerprint --json > /tmp/fp-current.json
  git stash -q 2>/dev/null || true
  git checkout -q "$TARGET"
  npx @expo/fingerprint --json > /tmp/fp-target.json
  git checkout -q "$CURRENT"
  git stash pop -q 2>/dev/null || true

  RESULT=$(npx @expo/fingerprint --diff /tmp/fp-target.json /tmp/fp-current.json 2>&1)
  if [ -z "$RESULT" ] || echo "$RESULT" | grep -q "No differences"; then
    echo "✅ Fingerprints match — branch is OTA-safe"
  else
    echo "❌ Fingerprints differ — needs new binary build"
    echo "$RESULT"
  fi
else
  echo "⏭️  @expo/fingerprint not available, skipping (install with: npx expo install @expo/fingerprint)"
fi

echo ""
echo "=== Summary ==="
if [ -z "$NATIVE_DIFF" ] && [ -z "$PKG_DIFF" ] && [ -z "$PLUGIN_DIFF" ]; then
  echo "✅ Branch appears OTA-safe toward $TARGET"
  echo "   Safe to publish with: eas update --channel production"
else
  echo "⚠️  Branch may require a new binary build"
  echo "   Review the warnings above before publishing OTA"
fi
```

### Decision Flowchart

```
Is my branch OTA-safe toward [target]?
│
├─ Did I change app.json plugins/permissions/infoPlist?
│  └─ YES → ❌ Need new binary
│
├─ Did I add/remove/upgrade a package with native code?
│  └─ YES → ❌ Need new binary
│
├─ Did I change withCapturePrevention.js or any *.plugin.js?
│  └─ YES → ❌ Need new binary
│
├─ Did I change ios/ or android/ directories?
│  └─ YES → ❌ Need new binary
│
├─ Did I change .env variables that are read at build time?
│  └─ YES → ⚠️ OTA won't pick up env changes (use feature flags instead)
│
├─ Did I add new image/font assets?
│  └─ YES → ✅ OK if imported in JS (bundled with update)
│  └─ YES → ❌ NOT OK if referenced in native config (app icon, splash)
│
└─ Only JS/TS changes, style changes, or new JS-only deps?
   └─ YES → ✅ OTA-safe
```

---

## Action Items & Recommendations

### Critical (Do Now)

#### 1. Define `runtimeVersion` in app.json

```jsonc
// frontend/app.json → expo section
{
  "runtimeVersion": {
    "policy": "fingerprint"
  }
}
```

The `fingerprint` policy auto-computes a hash of the native surface area. Updates are only delivered to binaries with matching fingerprints. This is the single most important change to prevent silent OTA failures.

#### 2. Add User-Prompted Reload (Replace Silent Restart)

Replace the current aggressive `reloadAsync()` in `App.tsx:303-328` with a flow that:
- Downloads the update silently
- Sets a `pendingUpdate` flag
- Shows a non-intrusive prompt when user is in a safe state (not mid-video, not mid-purchase)
- Calls `reloadAsync()` only when user accepts or navigates to a safe screen

#### 3. Block OTA Reload During Purchases

Add a global `isPurchaseInProgress` flag (in `PurchaseService` and `ContentPurchaseService`) that the OTA check respects. Never reload while a purchase flow is active.

#### 4. Add Purchase Recovery on Launch

After any app restart (including OTA reload), call `Purchases.restoreTransactions()` to catch any transactions that completed during the reload window.

### Important (Do Soon)

#### 5. Add OTA Analytics

Track these events in PostHog:
- `ota_update_available` — update detected
- `ota_update_downloaded` — update fetched
- `ota_update_applied` — reloadAsync called
- `ota_update_deferred` — user was in unsafe state, deferred
- `ota_update_failed` — check or fetch threw error

#### 6. Feature Flag Refresh on Foreground

Call `FeatureFlagService.refreshFlags()` when app returns to foreground (add to existing `AppState` listener in `AuthManager.ts` or create dedicated hook). This ensures monetization mode (coin vs IAP) is always current.

#### 7. Cache Version Tag

Add a `cacheSchemaVersion` to `CacheStore`. When the app detects a new OTA update was applied (compare `Updates.manifest?.id` to stored value), invalidate all caches to prevent old-format data from crashing new parsing logic.

#### 8. Show OTA Update ID in Settings

Display `Updates.manifest?.id` (truncated) and `Updates.createdAt` in the app's settings/about screen. Invaluable for debugging support tickets — "which JS bundle is this user actually running?"

### Nice to Have

#### 9. CI Fingerprint Check

Add the GitHub Actions workflow from [Method 4](#method-4-cicd-automated-check-recommended-for-teams) to automatically label PRs as `ota-safe` or `needs-binary-build`.

#### 10. Staged Rollout Process

Document a release process:
```
1. Merge to main
2. eas update --channel production --rollout-percentage 5
3. Monitor PostHog for 1 hour (error rates, playback failures)
4. Increase to 25% → 50% → 100%
5. If errors spike: eas update:rollback --channel production
```

---

## References

### Expo OTA Updates
- [Expo EAS Update Documentation](https://docs.expo.dev/eas-update/introduction/)
- [How EAS Update Works](https://docs.expo.dev/eas-update/how-it-works/)
- [Runtime Versions and Updates](https://docs.expo.dev/eas-update/runtime-versions/)
- [Error Recovery](https://docs.expo.dev/eas-update/error-recovery/)
- [EAS Update Debugging](https://docs.expo.dev/eas-update/debug/)
- [The Production Playbook for OTA Updates](https://expo.dev/blog/the-production-playbook-for-ota-updates)
- [5 OTA Best Practices](https://expo.dev/blog/5-ota-update-best-practices-every-mobile-team-should-know)
- [Make EAS Updates Apply Immediately](https://medium.com/@cathylai_40144/make-eas-updates-apply-immediately-a-practical-guide-for-expo-react-native-add65dadff48)

### Server-Driven UI
- [Airbnb's Server-Driven UI System (Ghost Platform)](https://medium.com/airbnb-engineering/a-deep-dive-into-airbnbs-server-driven-ui-system-842244c5f5)
- [Shopify: Server-Driven UI in Shop App](https://shopify.engineering/server-driven-ui-in-shop-app)
- [Rise Tools — SDUI Framework for React Native](https://rise.tools/docs/intro)
- [Nativeblocks — Visual SDUI Platform](https://nativeblocks.io/)
- [SDUI: What Airbnb, Netflix, and Lyft Learned](https://medium.com/@aubreyhaskett/server-driven-ui-what-airbnb-netflix-and-lyft-learned-building-dynamic-mobile-experiences-20e346265305)
- [Delivery Hero's SDUI Platform](https://tech.deliveryhero.com/blog/primer-on-delivery-heros-server-driven-ui-platform/)
- [SDUI with React Native and Django](https://medium.com/@vaidyashripad8623/server-driven-ui-react-native-and-django-d63ad4ead2ec)
- [MobileNativeFoundation SDUI Discussion](https://github.com/MobileNativeFoundation/discussions/discussions/47)

### WebView Hybrid Approach
- [Shopify Mobile Bridge: Making WebViews Feel Native](https://shopify.engineering/mobilebridge-native-webviews)
- [React Native WebView Communication Guide](https://github.com/react-native-webview/react-native-webview/blob/master/docs/Guide.md)
- [Hybrid Application: Native-like Experience with WebView (Tata 1mg)](https://medium.com/1mgofficial/hybrid-application-native-like-experience-with-webview-9896f61881cb)
