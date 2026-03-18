# Daily Check-In Reminder Notification — Implementation Plan

## Overview

Send a server-side push notification to users who haven't claimed their daily check-in reward — **even if they never opened the app that day**. Uses the existing notification provider system (`get_notification_provider()`) triggered by an Azure Timer Function.

---

## Decisions

| Decision | Answer | Implementation Impact |
|----------|--------|----------------------|
| **Primary trigger** | Azure Timer Function at 6:00 PM IST (12:30 PM UTC) | Server-side push — reaches users who never opened the app |
| **Notification provider** | `get_notification_provider()` (admin-switchable Expo/FCM) | Uses existing provider abstraction, not hardcoded to Expo |
| **Targeting** | Users who have NOT checked in today AND have active tokens | New query in `DailyCheckInService` + provider's `get_notifiable_user_ids()` |
| **Personalization** | Include streak count + next reward in notification body | Group users by streak for batch-personalized messages |
| **Deep link** | Tap opens app → triggers daily check-in popup | `data: { type: "daily_checkin_reminder" }` in notification payload |
| **Logging** | Write to `NotificationLog` after send | Reuse existing log model for audit trail |
| **Rate limiting** | Max 1 reminder per user per day | `last_checkin_date != today` query ensures this naturally |
| **Feature gating** | Feature flag: `enable_checkin_reminder_notifications` | Existing `FeatureFlag` system in `core/feature_flags.py` |
| **Spam cutoff** | Stop reminding after 7 days of inactivity | Exclude users where `last_checkin_date < today - 7 days` |

---

## Current Infrastructure

### Notification Provider System (New Since Last Plan)

The notification system now uses an **abstract provider pattern**:

```
notification/providers/
├── __init__.py   → get_notification_provider() factory
├── base.py       → NotificationProviderBase (ABC) + NotificationSendResponse
├── expo.py       → ExpoNotificationProvider
└── fcm.py        → FCMNotificationProvider
```

- **`NotificationSettings`** — singleton model, admin switches between Expo/FCM
- **`get_notification_provider()`** — returns configured provider instance
- Provider methods: `send_to_users()`, `send_to_all_users()`, `get_notifiable_user_ids()`
- **`NotificationSendResponse`** — standardized dataclass (`success`, `sent_count`, `total_tokens`, `errors`)

### Notification Queue/Log System (New)

- **`NotificationQueue`** — active scheduled notifications (with Azure queue handles for cancellation)
- **`NotificationLog`** — completed notification history (sent/failed/cancelled, with `sent_count`)
- Both support `notification_type` (broadcast/conditional) and `condition_type` (watched_show, etc.)

### What Exists

| Item | Location |
|------|----------|
| Daily check-in models | `backend/daily_checkin/models.py` — `CheckInStreak`, `CheckInHistory`, `CheckInRewardConfig` |
| Check-in service | `backend/daily_checkin/services.py` — `DailyCheckInService` |
| Check-in API endpoints | `POST /api/daily-checkin/checkin/`, `GET /api/daily-checkin/status/`, `GET /api/daily-checkin/rewards/` |
| Provider factory | `backend/notification/providers/__init__.py` — `get_notification_provider()` |
| Provider base class | `backend/notification/providers/base.py` — `NotificationProviderBase`, `NotificationSendResponse` |
| Expo provider | `backend/notification/providers/expo.py` — `ExpoNotificationProvider` |
| FCM provider | `backend/notification/providers/fcm.py` — `FCMNotificationProvider` |
| Notification log model | `backend/notification/models.py` — `NotificationLog` |
| Azure Queue utils | `backend/notification/queue_utils.py` — `queue_notification_batch()`, `get_active_user_ids()` |
| Azure Function auth | `backend/notification/permissions.py` — `IsAzureFunctionRequest` |
| Azure Timer pattern | `azurefunctions/CleanExpiredExpoTokens/` — existing cron at 2 AM UTC |
| Frontend popup hook | `frontend/src/hooks/useDailyCheckInPopup.ts` |
| Frontend check-in hook | `frontend/src/hooks/useCheckIn.ts` |
| Deep link handler | `frontend/src/hooks/useEpisodePushDeeplink.ts` |
| Notification setup | `frontend/utils/notificationUtils.js` |
| Feature flag system | `backend/core/feature_flags.py` |

### What's Missing

| Gap | Severity |
|-----|----------|
| **No query for unclaimed users** | Critical — new method on `DailyCheckInService` |
| **No reminder service** | Critical — `CheckInReminderService` using provider pattern |
| **No reminder API endpoint** | Critical — for Azure Function to trigger |
| **No Azure Timer Function** | Critical — `SendCheckInReminders` (12:30 PM UTC) |
| **No notification tap handler** | High — handle `daily_checkin_reminder` type in deep link hook |
| **No `forceShowPopup` on popup hook** | High — needed for notification tap flow |
| **No feature flag** | Medium — `enable_checkin_reminder_notifications` |
| **No iOS notification category** | Medium — `CHECKIN_REMINDER` with "Claim Now" action |
| **No analytics events** | Medium — track sent, opened, converted |

---

## Phase 1: Backend — Service Layer & API Endpoint (~1-2 days)

### 1.1 Feature Flag

**File:** `backend/core/fixtures/feature_flag_records.py`

Add to `feature_flag_records` list:

```python
{
    "key": "enable_checkin_reminder_notifications",
    "enabled": False,
    "description": (
        "Enable daily check-in reminder push notifications. "
        "When enabled, users who haven't claimed their daily check-in "
        "receive a reminder at 6 PM IST via the active notification provider."
    ),
    "scope": "global",
    "allow_posthog_override": False,
},
```

### 1.2 Service Method: Get Unclaimed Users

**File:** `backend/daily_checkin/services.py` — add to `DailyCheckInService`:

```python
@staticmethod
def get_unclaimed_users_today(max_inactive_days: int = 7) -> list:
    """
    Find users who have NOT checked in today but have checked in
    within the last `max_inactive_days` days (to avoid spamming long-gone users).

    Returns:
        List of dicts: [{"user_id", "current_streak", "next_day_number", "next_reward"}]
    """
    today = timezone.now().date()
    cutoff_date = today - timezone.timedelta(days=max_inactive_days)

    unclaimed_streaks = (
        CheckInStreak.objects.filter(
            last_checkin_date__isnull=False,
            last_checkin_date__gte=cutoff_date,  # Active within last N days
        )
        .exclude(last_checkin_date=today)
        .select_related("user")
    )

    reward_config = DailyCheckInService.get_reward_config()
    results = []

    for streak in unclaimed_streaks:
        if streak.should_reset_streak():
            next_day, current_streak = 1, 0
        else:
            next_day = ((streak.current_streak) % 7) + 1
            current_streak = streak.current_streak

        results.append({
            "user_id": streak.user_id,
            "current_streak": current_streak,
            "next_day_number": next_day,
            "next_reward": reward_config.get(next_day, 10),
        })

    return results
```

### 1.3 Reminder Notification Service

**File:** `backend/daily_checkin/notification_service.py` (new)

Uses the **provider pattern** (`get_notification_provider()`) and writes to **`NotificationLog`**:

```python
import logging
from collections import defaultdict

from core.feature_flags import is_feature_enabled
from core.posthog_client import capture_event
from notification.models import NotificationLog
from notification.providers import get_notification_provider

from .services import DailyCheckInService

logger = logging.getLogger(__name__)


class CheckInReminderService:
    """Service for sending daily check-in reminder push notifications."""

    @staticmethod
    def send_checkin_reminders() -> dict:
        """
        Send reminder notifications to all users who haven't checked in today.
        Uses admin-configured notification provider (Expo or FCM).
        Writes result to NotificationLog.
        """
        if not is_feature_enabled("enable_checkin_reminder_notifications"):
            return {"status": "disabled", "sent_count": 0}

        unclaimed = DailyCheckInService.get_unclaimed_users_today()
        if not unclaimed:
            return {"status": "success", "sent_count": 0, "message": "No unclaimed users"}

        user_ids = [u["user_id"] for u in unclaimed]
        user_data_map = {u["user_id"]: u for u in unclaimed}

        # Use admin-configured provider
        provider = get_notification_provider()

        # Filter to users with active tokens + notifications enabled
        notifiable_ids = provider.get_notifiable_user_ids(user_ids=user_ids)
        if not notifiable_ids:
            return {"status": "success", "sent_count": 0, "message": "No notifiable users"}

        # Group by streak for batch-personalized messages
        streak_groups = defaultdict(list)
        for uid in notifiable_ids:
            data = user_data_map.get(uid)
            if data:
                streak_key = (data["current_streak"], data["next_reward"])
                streak_groups[streak_key].append(uid)

        total_sent = 0
        errors = []

        for (streak_count, next_reward), group_user_ids in streak_groups.items():
            title, body = CheckInReminderService._build_message(streak_count, next_reward)

            result = provider.send_to_users(
                user_ids=group_user_ids,
                title=title,
                body=body,
                data={"type": "daily_checkin_reminder", "action": "open_checkin"},
            )

            if result.success:
                total_sent += result.sent_count
            else:
                errors.extend(result.errors)

        # Log to NotificationLog for audit trail
        NotificationLog.objects.create(
            notification_type=NotificationLog.TYPE_CONDITIONAL,
            title="Daily Check-In Reminder",
            body=f"Sent to {total_sent} users ({len(streak_groups)} streak groups)",
            target_user_count=len(notifiable_ids),
            sent_count=total_sent,
            status=(
                NotificationLog.STATUS_SENT
                if total_sent > 0
                else NotificationLog.STATUS_FAILED
            ),
        )

        # Track analytics
        try:
            capture_event(
                user_id="system",
                event_name="checkin_reminder_batch_sent",
                properties={
                    "total_unclaimed_users": len(unclaimed),
                    "total_notifiable": len(notifiable_ids),
                    "total_sent": total_sent,
                    "streak_groups": len(streak_groups),
                    "provider": provider.provider_name,
                },
            )
        except Exception:
            pass

        return {
            "status": "success",
            "total_unclaimed": len(unclaimed),
            "notifiable_users": len(notifiable_ids),
            "sent_count": total_sent,
            "provider": provider.provider_name,
            "errors": errors,
        }

    @staticmethod
    def _build_message(streak_count: int, next_reward: int) -> tuple:
        """Personalized notification title + body based on streak."""
        title = "Claim Your Daily Reward!"

        if streak_count == 0:
            body = f"Start a new streak today! Check in to earn {next_reward} coins."
        elif streak_count >= 6:
            body = (
                f"Don't break your {streak_count}-day streak! "
                f"Check in to earn {next_reward} coins."
            )
        else:
            body = (
                f"Your {streak_count}-day streak is waiting! "
                f"Claim {next_reward} coins before the day ends."
            )

        return title, body
```

### 1.4 API Endpoint

**File:** `backend/daily_checkin/views.py` — add new view:

```python
from notification.permissions import IsAzureFunctionRequest
from .notification_service import CheckInReminderService

@api_view(["POST"])
@permission_classes([IsAzureFunctionRequest])
def send_checkin_reminders(request):
    """
    Trigger daily check-in reminder notifications.
    Called by Azure Timer Function at 6:00 PM IST (12:30 PM UTC).
    Auth: X-Azure-Function-Key header.
    """
    try:
        result = CheckInReminderService.send_checkin_reminders()
        return Response(result, status=status.HTTP_200_OK)
    except Exception as e:
        logger.error(f"Error sending check-in reminders: {e}", exc_info=True)
        return Response(
            {"status": "error", "error": str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
```

**File:** `backend/daily_checkin/urls.py` — add URL:

```python
path("send-reminders/", views.send_checkin_reminders, name="send_checkin_reminders"),
```

**Final URL:** `POST /api/daily-checkin/send-reminders/`

---

## Phase 2: Azure Timer Function (~0.5 day)

### 2.1 New Function: `SendCheckInReminders`

**File:** `azurefunctions/SendCheckInReminders/__init__.py`

Same pattern as `CleanExpiredExpoTokens`:

```python
"""
Azure Timer Trigger Function for Daily Check-In Reminder Notifications

Schedule: 0 30 12 * * * (12:30 PM UTC = 6:00 PM IST daily)
Endpoint: POST {DJANGO_API_URL}/api/daily-checkin/send-reminders/
Authentication: X-Azure-Function-Key header with shared secret
"""
```

Calls `POST /api/daily-checkin/send-reminders/` with `X-Azure-Function-Key` auth, 120s timeout, retry config (3 retries, 30s delay).

### 2.2 Function Configuration

**File:** `azurefunctions/SendCheckInReminders/function.json`

```json
{
  "scriptFile": "__init__.py",
  "bindings": [
    {
      "name": "mytimer",
      "type": "timerTrigger",
      "direction": "in",
      "schedule": "0 30 12 * * *",
      "runOnStartup": false,
      "useMonitor": true
    }
  ],
  "retry": {
    "strategy": "fixedDelay",
    "maxRetryCount": 3,
    "delayInterval": "00:00:30"
  }
}
```

---

## Phase 3: Frontend — Notification Tap Handling (~1 day)

### 3.1 Add `forceShowPopup` to `useDailyCheckInPopup`

**File:** `frontend/src/hooks/useDailyCheckInPopup.ts`

```typescript
const forceShowPopup = () => {
  setShouldShowPopup(true);
};

return { shouldShowPopup, hidePopup, forceShowPopup };
```

### 3.2 Handle `daily_checkin_reminder` Notification Tap

**File:** `frontend/src/hooks/useEpisodePushDeeplink.ts`

In `stashEpisode`, intercept before episode deep link logic:

```typescript
// Handle daily check-in reminder tap
if (data.type === 'daily_checkin_reminder') {
  log('Check-in reminder tapped — navigating to home');
  if (isAuthenticated && navReady) {
    navigationRef.current?.navigate('HomeTab' as never);
  }
  return;
}
```

### 3.3 iOS Notification Category

**File:** `frontend/utils/notificationUtils.js`

Add in the `Platform.OS === "ios"` block:

```javascript
Notifications.setNotificationCategoryAsync('CHECKIN_REMINDER', [
  {
    identifier: 'CLAIM_REWARD',
    buttonTitle: 'Claim Now',
    options: { opensAppToForeground: true },
  },
]).catch((error) => {
  console.warn('[Notifications] Failed to set CHECKIN_REMINDER category:', error);
});
```

---

## Phase 4: Analytics (~0.5 day)

| Event | Where | Properties |
|-------|-------|------------|
| `checkin_reminder_batch_sent` | Backend: after batch send | `total_unclaimed`, `total_sent`, `provider`, `streak_groups` |
| `checkin_reminder_opened` | Frontend: notification tapped | `source: "push_notification"` |
| `checkin_reminder_converted` | Frontend: check-in after tap | `streak_count`, `coins_earned`, `source: "notification"` |

---

## Notification Flow

```
Azure Timer Function (12:30 PM UTC / 6:00 PM IST daily)
  │
  │  POST /api/daily-checkin/send-reminders/
  ▼
Django: CheckInReminderService.send_checkin_reminders()
  │
  │  1. Check feature flag (enable_checkin_reminder_notifications)
  │  2. Query CheckInStreak: last_checkin_date != today AND >= today-7
  │  3. get_notification_provider() → admin-configured Expo or FCM
  │  4. provider.get_notifiable_user_ids() → filter active tokens
  │  5. Group by streak → personalized messages
  │  6. provider.send_to_users() per streak group
  │  7. Write NotificationLog entry
  │  8. Track PostHog: checkin_reminder_batch_sent
  │
  ▼
User Device (even if app was never opened today)
  │
  │  "Your 5-day streak is waiting! Claim 25 coins before the day ends."
  │
  │  [Tap]
  ▼
App Opens → HomeTab → useDailyCheckInPopup fires checkAndShowPopup()
  → Popup appears → User taps "Check In" → Coins awarded
```

---

## File Changes Summary

### New Files

| File | Purpose |
|------|---------|
| `backend/daily_checkin/notification_service.py` | `CheckInReminderService` using provider pattern + `NotificationLog` |
| `azurefunctions/SendCheckInReminders/__init__.py` | Azure Timer Function (12:30 PM UTC daily) |
| `azurefunctions/SendCheckInReminders/function.json` | Timer trigger config with retry |

### Modified Files

| File | Change |
|------|--------|
| `backend/daily_checkin/services.py` | Add `get_unclaimed_users_today(max_inactive_days=7)` |
| `backend/daily_checkin/views.py` | Add `send_checkin_reminders` endpoint (Azure Function auth) |
| `backend/daily_checkin/urls.py` | Register `/send-reminders/` URL |
| `backend/core/fixtures/feature_flag_records.py` | Add `enable_checkin_reminder_notifications` flag |
| `frontend/src/hooks/useEpisodePushDeeplink.ts` | Handle `daily_checkin_reminder` type → navigate HomeTab |
| `frontend/src/hooks/useDailyCheckInPopup.ts` | Add `forceShowPopup()` export |
| `frontend/utils/notificationUtils.js` | Add `CHECKIN_REMINDER` iOS category |

---

## Key Differences from Previous Plan

| Aspect | Previous | Updated |
|--------|----------|---------|
| **Provider** | Hardcoded `ExpoPushService` | `get_notification_provider()` (admin-switchable) |
| **Token filtering** | Direct `ExpoDeviceToken` query | `provider.get_notifiable_user_ids()` |
| **Response type** | Raw dict | `NotificationSendResponse` dataclass |
| **Audit logging** | None | Writes to `NotificationLog` model |
| **Spam prevention** | None | `max_inactive_days=7` cutoff on query |
| **Queue/Log models** | Not used | Leverages existing `NotificationLog` |

---

## Edge Cases

| Case | Handling |
|------|----------|
| User never opens the app | Server push still delivered — that's the point |
| User checks in between trigger and delivery | Harmless — tapping shows "Already checked in" |
| User inactive for >7 days | Excluded by `max_inactive_days=7` cutoff — no spam |
| Admin switches provider mid-day | Next trigger uses new provider automatically |
| User has multiple devices | All active tokens receive push (provider handles batching) |
| Notifications disabled by user | Filtered by `provider.get_notifiable_user_ids()` |
| Streak broken (>1 day gap) | Message: "Start a new streak today!" |
| Azure Function runs late | Still valid — sends to whoever hasn't checked in |

---

## Rollout Plan

1. Deploy backend with feature flag **disabled**
2. Deploy Azure Function (won't send since flag is off)
3. Deploy frontend with notification tap handler
4. Enable flag for internal/demo users first
5. Monitor PostHog `checkin_reminder_*` events + `NotificationLog` in admin
6. Enable globally after 2-3 days
7. Monitor conversion rate: `checkin_reminder_converted / checkin_reminder_batch_sent`
