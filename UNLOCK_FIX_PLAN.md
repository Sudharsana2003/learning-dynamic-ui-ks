# Coin Unlock Validation Fix

## Problem
When an episode is changed from free (coin_cost=0) to paid (coin_cost>0), users who previously got a free auto-unlock still have access. This is a critical bug.

## Root Cause
- System auto-creates unlock records with `unlock_method='free'` when `coin_cost=0`
- If admin later changes episode to paid, the old unlock record is still valid
- No validation checks if free unlocks are still valid against current `coin_cost`

## Solution Strategy

### 1. Create Unlock Validation Helper
Add method to check if an unlock record is still valid:
- `unlock_method='free'` → Only valid if `episode.coin_cost == 0`
- `unlock_method='coins'` → Always valid (user paid for it)
- `unlock_method='admin'` → Always valid (admin granted)
- `unlock_method='promotion'` → Always valid (promotion granted)

### 2. Update Access Check Logic
**File: `user_progress/services.py`**
- Modify `is_episode_unlocked()` to validate unlock records
- Modify `check_episode_access()` to use validated unlocks

**File: `user_progress/views.py`**
- Update `check_access` endpoint to validate unlocks
- Update `unlock_episode` to prevent re-unlocking paid episodes

### 3. Subscription Bypass
Users with active subscriptions should bypass all unlock checks

### 4. Files to Modify

#### A. `user_progress/models.py`
Add method to `UserEpisodeUnlock`:
```python
def is_valid_unlock(self):
    """Check if unlock is still valid based on current episode cost"""
    if self.unlock_method in ['coins', 'admin', 'promotion']:
        return True
    if self.unlock_method == 'free':
        return self.episode.coin_cost == 0
    return False
```

#### B. `user_progress/services.py`
Update methods:
- `is_episode_unlocked()` - Add validation
- `check_episode_access()` - Add validation
- `get_user_unlocks()` - Filter to valid unlocks only

#### C. `user_progress/views.py`
- `EpisodeUnlockViewSet.check_access()` - Validate existing unlocks
- `EpisodeVideoStreamView.post()` - Don't auto-create for paid episodes

## Implementation Order
1. Add `is_valid_unlock()` method to model
2. Update service layer methods
3. Update view endpoints
4. Add tests for edge cases
5. Consider data migration for existing invalid unlocks

## Edge Cases to Handle
1. Episode changed from free → paid → free again
2. User with subscription expires (should lose access to non-unlocked paid content)
3. Bulk unlock operations (admin panel)
4. Race conditions (episode cost changed during unlock)
