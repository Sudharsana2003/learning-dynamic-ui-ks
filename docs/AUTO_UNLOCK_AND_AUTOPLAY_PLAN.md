# Auto-Unlock & Autoplay Next Video — Implementation Plan

## Overview

Two new user preferences that enhance the video watching experience:

1. **Auto-unlock**: When scrolling to a locked episode, automatically spend coins and unlock it (no modal) if the user has sufficient balance.
2. **Autoplay next**: When the current video finishes, automatically scroll to the next episode instead of replaying.

Both preferences are toggleable from **Settings page** and from the **Unlock Episode Modal** (as checkboxes).

---

## Backend Changes

### 1. New Model Field

**File:** `backend/user_management/models.py`

Add a new field alongside the existing `auto_unlock_enabled`:

```python
auto_play_next_enabled = models.BooleanField(
    default=True,
    help_text="Automatically advance to the next episode when the current one finishes",
)
```

- `auto_unlock_enabled` already exists (default: `False`)
- `auto_play_next_enabled` is new (default: `True`)
- Requires a new migration (e.g. `python manage.py makemigrations user_management --name auto_play_next_enabled`)

### 2. Serializer

**File:** `backend/user_management/serializers.py`

Add `auto_play_next_enabled` to `UserProfileSerializer.Meta.fields`. This makes it readable and writable via the existing `PATCH /user/profile/update/` endpoint.

### 3. Admin

**File:** `backend/user_management/admin.py`

Add `auto_play_next_enabled` to `list_display` and the "Preferences" fieldset.

---

## Frontend Changes

### 1. UserPreferencesContext

**File:** `frontend/src/contexts/UserPreferencesContext.tsx`

- New state: `autoPlayNextEnabled` (default: `true`)
- Loaded from `AsyncStorage` on mount, synced from backend on login via `syncFromBackend()`
- `setAutoPlayNextEnabled(bool)` — updates state, persists to AsyncStorage, PATCHes backend, registers PostHog super property

> **Note:** Currently all user preferences use `AsyncStorage` (async, slower). Consider migrating to MMKV (`CacheStore`) for synchronous reads and better performance — the MMKV infrastructure already exists for content caching. This would avoid async gaps on app launch where preferences briefly show defaults before loading. However, MMKV requires NitroModules and does not work in Expo Go — the existing fallback is an in-memory `Map` (no persistence across restarts). Only viable for dev builds.
- Both preferences registered as super properties on initial load:
  ```typescript
  registerSuperProperties({
    zoom_to_fill: zoomToFill,
    auto_unlock_enabled: autoUnlockEnabled,
    auto_play_next_enabled: autoPlayNextEnabled,
  });
  ```

### 2. Auto-Unlock Logic

**File:** `frontend/src/screens/VideoScreen.tsx`

Modify the lock-check `useEffect` (currently always shows the unlock modal).

When a locked episode becomes active:
- If `autoUnlockEnabled && hasEnoughCoins && !isUnlocking`:
  - Silently calls `spendCoins()` API
  - Sets stream data from response for immediate playback
  - Calls `markEpisodeUnlocked()`
  - **No modal shown**
  - On failure: rolls back balance, falls back to showing the unlock modal
- Otherwise: shows the unlock modal as before

### 3. Autoplay Next Logic

**File:** `frontend/src/screens/VideoScreen.tsx`

Modify the `triggerAutoPlay` callback (currently replays the video from the beginning).

When video finishes:
- If `autoPlayNextEnabled && onAdvanceToNext` callback exists:
  - Calls `onAdvanceToNext()` which scrolls to the next episode
  - If no next episode (last in list): falls through to replay
- Otherwise: replays current video from beginning (existing behavior)

**Prop chain:**
- `VideoFeedScreen` creates `handleAdvanceToNext(currentIndex)` → uses `handleSelectEpisode(nextEpisode.id)` to scroll
- Passed through `VideoFeedItem` → `VideoScreen` as `onAdvanceToNext` prop

**New prop on `VideoScreenProps`:**
```typescript
onAdvanceToNext?: () => void;
```

**New prop on `VideoFeedItemProps`:**
```typescript
onAdvanceToNext?: (currentIndex: number) => void;
```

### 4. Settings Page

**File:** `frontend/src/screens/SettingsScreen.tsx`

Two new Switch toggles between Theme and Clear Cache:
- "Auto-unlock episodes" — toggles `autoUnlockEnabled`
- "Autoplay next video" — toggles `autoPlayNextEnabled`

Both fire `trackEvent` on toggle with `{ enabled, source: 'settings' }`.

### 5. Unlock Modal Checkboxes

**File:** `frontend/src/components/video/UnlockEpisodeModal.tsx`

Two checkboxes at the bottom of the card (only shown when `coinSystemEnabled`):
- "Auto-unlock episodes"
- "Autoplay next video"

Styled as small checkboxes with checkmark. Both fire `trackEvent` on toggle with `{ enabled, source: 'unlock_modal' }`.

---

## PostHog Tracking

### Super Properties (attached to every event)
| Property | Type | Description |
|----------|------|-------------|
| `auto_unlock_enabled` | boolean | Current auto-unlock preference |
| `auto_play_next_enabled` | boolean | Current autoplay-next preference |

### Toggle Events (fired on user action)
| Event | Properties | When |
|-------|-----------|------|
| `auto_unlock_toggled` | `{ enabled, source }` | User toggles auto-unlock (settings or unlock modal) |
| `auto_play_next_toggled` | `{ enabled, source }` | User toggles autoplay-next (settings or unlock modal) |

`source` is either `'settings'` or `'unlock_modal'`.

---

## Files to Modify

| File | Change |
|------|--------|
| `backend/user_management/models.py` | Add `auto_play_next_enabled` field |
| `backend/user_management/serializers.py` | Add field to serializer |
| `backend/user_management/admin.py` | Add to list_display + fieldset |
| New migration file | `makemigrations` after model change |
| `frontend/src/contexts/UserPreferencesContext.tsx` | New preference state, backend sync, super properties |
| `frontend/src/screens/VideoScreen.tsx` | Auto-unlock logic, autoplay-next in triggerAutoPlay |
| `frontend/src/screens/VideoFeedScreen.tsx` | `handleAdvanceToNext` callback |
| `frontend/src/components/VideoFeedItem.tsx` | Pass-through `onAdvanceToNext` prop |
| `frontend/src/components/video/UnlockEpisodeModal.tsx` | Checkbox toggles for both preferences |
| `frontend/src/screens/SettingsScreen.tsx` | Switch toggles for both preferences |

---

## Testing Checklist

- [ ] **Auto-unlock (happy path):** Enable auto-unlock in settings → scroll to locked episode with sufficient coins → episode unlocks silently and plays
- [ ] **Auto-unlock (insufficient coins):** Scroll to locked episode without enough coins → unlock modal shows as normal
- [ ] **Auto-unlock (API failure):** Simulate network error → modal falls back, balance rolls back
- [ ] **Auto-unlock off:** Disable in settings → scroll to locked episode → modal shows as before
- [ ] **Autoplay next (happy path):** Enable autoplay → watch video to end → auto-scrolls to next episode
- [ ] **Autoplay next (last episode):** Watch last episode to end → replays from beginning
- [ ] **Autoplay next off:** Disable → watch video to end → replays current video
- [ ] **Settings toggles:** Both switches reflect current state, changes persist across app restart
- [ ] **Unlock modal checkboxes:** Both checkboxes reflect current state, toggling updates settings
- [ ] **Backend sync:** Change preference → kill app → reopen → preference persists (synced via profile endpoint)
- [ ] **PostHog:** Verify super properties appear on events, toggle events fire with correct source
- [ ] **Migration:** `python manage.py migrate` runs cleanly
