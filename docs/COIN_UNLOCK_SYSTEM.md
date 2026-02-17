# Coin Unlock & Episode Access System

## Table of Contents
- [System Overview](#system-overview)
- [Architecture](#architecture)
- [Access Control Flow](#access-control-flow)
- [Unlock Validation Fix](#unlock-validation-fix)
- [API Reference](#api-reference)
- [Maintenance & Tools](#maintenance--tools)
- [Testing](#testing)

---

## System Overview

Kadhai Shorts uses a coin-based economy for episode access with three primary access methods:
1. **Subscription** - Premium users get unlimited access to all content
2. **Coin Unlocks** - Users purchase episodes individually using coins
3. **Free Episodes** - Episodes with `coin_cost=0` are freely accessible

### Core Models

#### 1. UserCoin (`coin_management/models.py`)
Tracks user's coin balance and transaction history.

```python
UserCoin:
  - balance: Current coins available
  - lifetime_earned: Total coins ever acquired
  - lifetime_spent: Total coins ever spent
```

#### 2. CoinTransaction (`coin_management/models.py`)
Records every coin movement with transaction types:
- `purchased` - Coins bought via RevenueCat
- `spent` - Coins used to unlock episodes
- `earned` - Coins earned (future feature)
- `bonus` - Promotional coins
- `refund` - Refunded transactions
- `admin_adjustment` - Admin-initiated changes

#### 3. UserEpisodeUnlock (`user_progress/models.py`)
Tracks which episodes users have unlocked.

```python
UserEpisodeUnlock:
  - user: ForeignKey to User
  - episode: ForeignKey to Episode
  - coins_spent: Amount spent (0 for free/admin)
  - unlock_method: 'free' | 'coins' | 'admin' | 'promotion'
  - unlocked_at: Timestamp

  # Validation method
  def is_valid_unlock():
    # Free unlocks only valid if episode still free
    # Paid unlocks (coins/admin/promo) always valid
```

#### 4. UserSubscription (`payment_integration/models.py`)
Premium subscription status for unlimited access.

---

## Architecture

### Service Layer Pattern

Business logic is centralized in service classes, not views:

```
Views (API Layer)
    ↓
Services (Business Logic)
    ├─ CoinAccountService (coin_management/services.py)
    ├─ EpisodeUnlockService (user_progress/services.py)
    ├─ PaymentService (payment_integration/services.py)
    └─ SubscriptionService (payment_integration/services.py)
    ↓
Models (Data Layer)
```

### Key Services

#### CoinAccountService
```python
# Coin operations
has_sufficient_coins(user, amount) → bool
get_balance(user) → int
add_coins(user, amount, ...) → (balance, transaction)
spend_coins(user, amount, ...) → (balance, transaction)
refund_purchase(user, amount, ...) → (balance, transaction)
```

#### EpisodeUnlockService
```python
# Unlock operations
unlock_episode(user, episode, method) → UserEpisodeUnlock
is_episode_unlocked(user, episode) → bool  # Validates unlock
check_episode_access(user, episode_id) → dict
get_user_unlocks(user, validate=True) → QuerySet

# Maintenance utilities
get_invalid_unlocks(user=None) → list
cleanup_invalid_unlocks(user=None, dry_run=True) → dict
```

#### SubscriptionService
```python
# Subscription operations
get_active_subscription(user) → UserSubscription | None
create_subscription(user, plan, ...) → UserSubscription
check_content_access(user) → dict
```

---

## Access Control Flow

### Episode Access Priority

```
┌─────────────────────────────────────────────────────────┐
│ User requests episode access                            │
└─────────────────────────────────────────────────────────┘
                         ↓
┌─────────────────────────────────────────────────────────┐
│ 1. SUBSCRIPTION CHECK (Priority)                        │
│    ├─ Active subscription? → ✅ GRANT ACCESS            │
│    │   (Bypass all unlock checks)                       │
│    └─ No subscription → Continue to step 2              │
└─────────────────────────────────────────────────────────┘
                         ↓
┌─────────────────────────────────────────────────────────┐
│ 2. UNLOCK RECORD CHECK                                  │
│    ├─ Has unlock record?                                │
│    │   ├─ YES → Validate unlock (step 3)                │
│    │   └─ NO → Check episode cost (step 4)              │
└─────────────────────────────────────────────────────────┘
                         ↓
┌─────────────────────────────────────────────────────────┐
│ 3. UNLOCK VALIDATION                                    │
│    Unlock Method → Validity Check:                      │
│    ├─ 'coins' → ✅ ALWAYS VALID (user paid)            │
│    ├─ 'admin' → ✅ ALWAYS VALID (admin granted)        │
│    ├─ 'promotion' → ✅ ALWAYS VALID (promo granted)    │
│    └─ 'free' → Check current episode cost:             │
│        ├─ coin_cost == 0 → ✅ VALID                     │
│        └─ coin_cost > 0 → ❌ INVALID (episode now paid) │
│                                                          │
│    If valid unlock → ✅ GRANT ACCESS                    │
│    If invalid unlock → Continue to step 4               │
└─────────────────────────────────────────────────────────┘
                         ↓
┌─────────────────────────────────────────────────────────┐
│ 4. EPISODE COST CHECK                                   │
│    ├─ coin_cost == 0 (Free)                             │
│    │   → Auto-create 'free' unlock → ✅ GRANT ACCESS    │
│    └─ coin_cost > 0 (Paid)                              │
│        ├─ User has sufficient coins → Show unlock prompt│
│        └─ Insufficient coins → Show "Get Coins" prompt  │
│        → ❌ DENY ACCESS (requires unlock)               │
└─────────────────────────────────────────────────────────┘
```

### Business Rules

| Unlock Method | Episode Free (cost=0) | Episode Paid (cost>0) | Notes |
|---------------|----------------------|----------------------|--------|
| **free** | ✅ Valid | ❌ Invalid | Auto-created for free episodes, invalidated if price changes |
| **coins** | ✅ Valid | ✅ Valid | User paid - always valid even if price changes |
| **admin** | ✅ Valid | ✅ Valid | Admin granted - permanent access |
| **promotion** | ✅ Valid | ✅ Valid | Promotional access - permanent |
| **subscription** | ✅ Bypass | ✅ Bypass | Full access, no unlock records needed |

---

## Unlock Validation Fix

### Problem Identified (Critical Bug)

**Issue**: When an episode was changed from free (`coin_cost=0`) to paid (`coin_cost>0`), users who previously received a free auto-unlock retained access to the now-paid episode.

**Impact**:
- ❌ Revenue loss (users accessing paid content for free)
- ❌ Unfair access (non-paying users accessing paid content)
- ❌ Subscription devaluation (why subscribe if free unlocks persist?)

**Root Cause**: No validation checked if free unlocks were still valid against the current episode cost.

### Solution Implemented

#### 1. Model Enhancement (`user_progress/models.py:40-57`)

Added `is_valid_unlock()` method to `UserEpisodeUnlock`:

```python
def is_valid_unlock(self):
    """
    Check if unlock is still valid based on current episode cost.

    Free unlocks are only valid if episode is still free.
    Paid unlocks (coins, admin, promotion) remain valid even if cost changes.

    Returns:
        bool: True if unlock is still valid, False otherwise
    """
    # Paid/granted unlocks are always valid
    if self.unlock_method in ["coins", "admin", "promotion"]:
        return True

    # Free unlocks only valid if episode is still free
    if self.unlock_method == "free":
        return self.episode.coin_cost == 0

    # Unknown method - default to invalid for safety
    return False
```

#### 2. Service Layer Updates (`user_progress/services.py`)

**Enhanced Methods**:

```python
# Now validates unlock before returning access
@staticmethod
def is_episode_unlocked(user, episode):
    unlock = UserEpisodeUnlock.objects.filter(user=user, episode=episode).first()
    if not unlock:
        return False
    return unlock.is_valid_unlock()  # ✨ NEW: Validation

# Subscription priority + unlock validation
@staticmethod
def check_episode_access(user, episode_id):
    # 1. Check subscription FIRST (bypass unlocks)
    active_subscription = subscription_service.get_active_subscription(user)
    if active_subscription:
        return {"has_access": True, "has_subscription": True, ...}

    # 2. Check for valid unlock
    if existing_unlock and existing_unlock.is_valid_unlock():
        return {"has_access": True, "already_unlocked": True, ...}

    # 3. Log invalid unlocks for monitoring
    if existing_unlock and not existing_unlock.is_valid_unlock():
        logger.info(f"Invalid unlock: method={unlock.unlock_method}, cost={episode.coin_cost}")

    # 4. Continue with free/paid logic...

# Deletes invalid unlocks before re-unlocking
@staticmethod
def unlock_episode(user, episode, unlock_method='coins'):
    existing_unlock = UserEpisodeUnlock.objects.filter(user=user, episode=episode).first()

    # Delete invalid unlock (e.g., free unlock on now-paid episode)
    if existing_unlock and not existing_unlock.is_valid_unlock():
        logger.info(f"Removing invalid unlock: {existing_unlock.unlock_method}")
        existing_unlock.delete()

    # Proceed with new unlock...

# Filters to valid unlocks only
@staticmethod
def get_user_unlocks(user, episode=None, validate=True):
    # Filter in Python to only valid unlocks
    if validate:
        valid_unlock_ids = [unlock.id for unlock in unlocks if unlock.is_valid_unlock()]
        queryset = UserEpisodeUnlock.objects.filter(id__in=valid_unlock_ids)
```

**New Utility Methods**:

```python
# Find all invalid unlock records for auditing
@staticmethod
def get_invalid_unlocks(user=None) → list[UserEpisodeUnlock]

# Remove invalid unlock records (with dry-run option)
@staticmethod
def cleanup_invalid_unlocks(user=None, dry_run=True) → dict
```

#### 3. API View Updates (`user_progress/views.py:114-147`)

```python
# GET /user_progress/episode-unlocks/check-access/{episode_id}/
def check_access(request, episode_id):
    # 1. Check subscription FIRST
    active_subscription = subscription_service.get_active_subscription(request.user)
    if active_subscription:
        return Response({
            "has_access": True,
            "has_subscription": True,  # ✨ NEW FIELD
            "access_reason": "Premium subscription active",
            ...
        })

    # 2. Validate existing unlock
    if existing_unlock and existing_unlock.is_valid_unlock():
        return Response({
            "has_access": True,
            "already_unlocked": True,
            ...
        })

    # 3. Continue with free/paid logic...
```

### Example Scenarios

#### Scenario 1: Episode Changed from Free to Paid
```python
# Initial state
episode.coin_cost = 0  # FREE
unlock = UserEpisodeUnlock(user=user, episode=episode, unlock_method='free')
unlock.is_valid_unlock()  # ✅ True

# Admin changes episode to paid
episode.coin_cost = 10  # PAID
episode.save()

# Unlock becomes invalid
unlock.is_valid_unlock()  # ❌ False
is_episode_unlocked(user, episode)  # ❌ False
check_episode_access(user, episode.id)  # {"has_access": False, ...}

# User must re-unlock with coins
unlock_episode(user, episode, method='coins')  # Deletes old unlock, creates new
```

#### Scenario 2: User with Subscription
```python
# User has active subscription
subscription = UserSubscription(user=user, status='active', ...)

# Access check bypasses unlock validation
check_episode_access(user, episode.id)
# Returns: {"has_access": True, "has_subscription": True, ...}

# No unlock record needed - full access to all episodes
```

#### Scenario 3: Paid Unlock Remains Valid
```python
# User unlocks with coins
episode.coin_cost = 10
unlock = unlock_episode(user, episode, method='coins')
unlock.is_valid_unlock()  # ✅ True

# Admin changes price
episode.coin_cost = 20  # Price increased
unlock.is_valid_unlock()  # ✅ Still True (user already paid)

episode.coin_cost = 0  # Now free
unlock.is_valid_unlock()  # ✅ Still True (user paid, keeps access)
```

---

## API Reference

### Episode Access Check

**Endpoint**: `GET /user_progress/episode-unlocks/check-access/{episode_id}/`

**Response**:
```json
{
  "episode_id": 123,
  "has_access": true,
  "access_reason": "Already unlocked",
  "coin_cost": 10,
  "user_balance": 50,
  "can_afford": true,
  "already_unlocked": true,
  "has_subscription": false,
  "unlock_method": "coins"
}
```

**Response Fields**:
- `has_access`: Boolean - Can user access this episode?
- `access_reason`: String - Why access granted/denied
- `coin_cost`: Integer - Current unlock cost for episode
- `user_balance`: Integer - User's current coin balance
- `can_afford`: Boolean - Can user afford to unlock?
- `already_unlocked`: Boolean - Episode already unlocked (with valid unlock)?
- `has_subscription`: Boolean - Access via active subscription?
- `unlock_method`: String - How was it unlocked (if applicable)

**Access Reasons**:
- `"Premium subscription active"` - Subscription access
- `"Already unlocked"` - Valid unlock exists
- `"Free episode"` - Episode is free (coin_cost=0)
- `"Episode is not Unlocked - Can unlock"` - Paid, user can afford
- `"Episode is not Unlocked - Insufficient coins"` - Paid, user cannot afford

### Episode Unlock

**Endpoint**: `POST /user_progress/episode-unlocks/unlock/`

**Request**:
```json
{
  "episode_id": 123,
  "unlock_method": "coins"
}
```

**Success Response** (201):
```json
{
  "id": 456,
  "episode_id": 123,
  "coins_spent": 10,
  "unlock_method": "coins",
  "unlocked_at": "2026-02-10T12:00:00Z",
  "episode_details": {...}
}
```

**Error Response** (400):
```json
{
  "error": "Insufficient coins. Required: 10"
}
```

### Subscription Status

**Endpoint**: `GET /api/payments/subscription/status/`

**Response**:
```json
{
  "has_active_subscription": true,
  "plan_name": "Premium Monthly",
  "expires_at": "2026-03-10T12:00:00Z",
  "status": "active"
}
```

### Coin Purchase Flow

1. **Get Coin Packages**: `GET /api/payments/coin-packages/`
2. **Create Order**: `POST /api/payments/create-order/`
3. **Complete Purchase** (after RevenueCat verification):
   - Frontend: `POST /api/payments/verify/` (with transaction IDs)
   - Webhook: `POST /api/payments/webhooks/revenuecat/` (auto-processing)
4. **Check Order Status**: `GET /api/payments/order/{order_id}/status/`

---

## Maintenance & Tools

### Management Command: Cleanup Invalid Unlocks

**Purpose**: Remove unlock records that are no longer valid (e.g., free unlocks on now-paid episodes).

**Usage**:
```bash
cd backend

# Preview invalid unlocks (dry run - no changes)
python manage.py cleanup_invalid_unlocks --dry-run

# Actually delete invalid unlocks
python manage.py cleanup_invalid_unlocks
```

**Output Example**:
```
Found 3 invalid unlock(s):
  - User: john@example.com
    Episode: Episode 5
    Unlock method: free
    Coins spent: 0
    Current episode cost: 10
    Unlocked at: 2026-01-15 10:30:00

This will DELETE the above unlock records.
Are you sure? Type 'yes' to continue: yes
Successfully deleted 3 invalid unlock(s)
```

### Monitoring Invalid Unlocks

**In Django Shell**:
```python
from user_progress.services import EpisodeUnlockService

# Get all invalid unlocks
invalid = EpisodeUnlockService.get_invalid_unlocks()
print(f"Found {len(invalid)} invalid unlocks")

# Get invalid unlocks for specific user
invalid_for_user = EpisodeUnlockService.get_invalid_unlocks(user=user)

# Cleanup with dry run
result = EpisodeUnlockService.cleanup_invalid_unlocks(dry_run=True)
print(result)  # {'invalid_count': 3, 'deleted': 0, 'dry_run': True}

# Actual cleanup
result = EpisodeUnlockService.cleanup_invalid_unlocks(dry_run=False)
print(result)  # {'invalid_count': 3, 'deleted': 3}
```

### Recommended Maintenance Schedule

1. **Weekly**: Run `--dry-run` to monitor invalid unlock count
2. **Monthly**: Clean up invalid unlocks (after user notification if many affected)
3. **On Episode Pricing Changes**: Check for affected users before making episode paid

---

## Testing

### Unit Tests

**Location**: `backend/tests/unit/user_progress/test_unlock_validation.py`

**Run Tests**:
```bash
cd backend
pytest tests/unit/user_progress/test_unlock_validation.py -v
```

**Test Coverage** (11 test cases):
- ✅ Free unlock on free episode is valid
- ✅ Free unlock on paid episode is invalid
- ✅ Coin unlock remains valid after price change
- ✅ Admin unlock always valid regardless of price
- ✅ Promotion unlock always valid
- ✅ `is_episode_unlocked()` validates correctly
- ✅ `check_episode_access()` rejects invalid unlocks
- ✅ `unlock_episode()` deletes invalid unlock before re-unlocking
- ✅ `get_invalid_unlocks()` finds all invalid records
- ✅ `cleanup_invalid_unlocks()` dry run works
- ✅ `cleanup_invalid_unlocks()` actually deletes

### Manual Testing

**Scenario: Episode Changed from Free to Paid**

1. Setup:
   ```python
   # Create free episode
   episode = Episode.objects.create(
       title="Test Episode",
       coin_cost=0,  # FREE
       is_active=True
   )
   ```

2. User accesses episode:
   ```bash
   POST /user_progress/video/stream/
   # Auto-creates free unlock
   ```

3. Admin changes episode to paid:
   ```python
   episode.coin_cost = 10
   episode.save()
   ```

4. Verify access denied:
   ```bash
   GET /user_progress/episode-unlocks/check-access/{episode_id}/

   # Expected response:
   {
     "has_access": false,
     "already_unlocked": false,
     "access_reason": "Episode is not Unlocked - Insufficient coins",
     "coin_cost": 10
   }
   ```

5. User unlocks with coins:
   ```bash
   POST /user_progress/episode-unlocks/unlock/
   {"episode_id": 123, "unlock_method": "coins"}

   # Old free unlock deleted, new coin unlock created
   ```

---

## Deployment Checklist

### Pre-Deployment
- [ ] Run all tests: `pytest tests/unit/user_progress/test_unlock_validation.py -v`
- [ ] Check for invalid unlocks: `python manage.py cleanup_invalid_unlocks --dry-run`
- [ ] Review affected user count
- [ ] Prepare user communication if many affected

### Deployment
- [ ] Deploy backend changes
- [ ] Verify API endpoints respond correctly
- [ ] Test subscription bypass works
- [ ] Test free unlock invalidation works

### Post-Deployment
- [ ] Monitor unlock attempt metrics
- [ ] Track coin purchase conversions
- [ ] Watch subscription sign-up rate
- [ ] Clean up invalid unlocks: `python manage.py cleanup_invalid_unlocks`

---

## Key Takeaways

### Access Priority
1. **Subscription** → Full access (bypass all unlock checks)
2. **Valid unlock** → Access granted
3. **Free episode** → Auto-unlock + access
4. **Paid episode** → Requires unlock or subscription

### Unlock Validity Rules
- **Free unlocks**: Valid only if episode is still free
- **Paid unlocks**: Always valid (user purchased access)
- **Admin/Promo unlocks**: Always valid (granted access)
- **Subscriptions**: Bypass unlock system entirely

### Revenue Protection
- ✅ Free unlocks automatically invalidated when episode becomes paid
- ✅ Users must re-unlock with coins or subscribe
- ✅ Paid unlocks remain valid (user keeps purchased access)
- ✅ No retroactive charges (fair to users)

---

## Support & Troubleshooting

### Common Issues

**Issue**: User says "I could watch this before, now I can't"
- **Cause**: Episode changed from free to paid
- **Solution**: Explain new pricing, offer coin packages or subscription

**Issue**: High number of invalid unlocks found
- **Cause**: Many episodes changed from free to paid
- **Solution**:
  1. Notify affected users in advance
  2. Offer promotional coin packages
  3. Run cleanup after notification period

**Issue**: User with subscription can't access episode
- **Cause**: Subscription expired or not properly synced
- **Solution**: Check subscription status endpoint, verify with RevenueCat

### Logging

All validation failures are logged:
```python
logger.info(f"Invalid unlock found: user={user.id}, episode={episode.id}, method={unlock.unlock_method}, current_cost={episode.coin_cost}")
```

Monitor these logs to identify pricing change impacts.

---

**Last Updated**: 2026-02-10
**Version**: 1.0
**Status**: Production Ready ✅
