# API Changes - Unlock Validation Fix

## Overview
Fixed issue where users with free episode unlocks retained access after episode became paid.

## API Endpoint Changes

### 1. Check Access Endpoint (Enhanced)

**Endpoint**: `GET /user_progress/episode-unlocks/check-access/{episode_id}/`

**New Response Field**:
```json
{
  "episode_id": 123,
  "has_access": true/false,
  "access_reason": "string",
  "coin_cost": 10,
  "user_balance": 50,
  "can_afford": true/false,
  "already_unlocked": true/false,
  "has_subscription": true/false,  // ← NEW
  "unlock_method": "free|coins|admin|promotion"  // optional
}
```

**New Field Explanation**:
- `has_subscription`: Boolean indicating if access is granted via active subscription
  - `true` → User has premium subscription, full access to all content
  - `false` → User relies on unlock-based access

### 2. Unlock Validation Logic Changes

#### Before (Buggy Behavior)
```
User has free unlock (episode was free)
    ↓
Episode changed to paid
    ↓
❌ User still has access (BUG!)
```

#### After (Fixed Behavior)
```
User has free unlock (episode was free)
    ↓
Episode changed to paid
    ↓
✅ Free unlock becomes invalid
    ↓
✅ User must unlock with coins or subscribe
```

### 3. Access Priority Order (NEW)

The access check now follows this priority:

```
1. Active Subscription → Grant access (bypass unlock checks)
   ↓
2. Valid Unlock → Grant access
   ├─ coins: Always valid
   ├─ admin: Always valid
   ├─ promotion: Always valid
   └─ free: Only valid if episode is still free
   ↓
3. Free Episode → Auto-create unlock and grant access
   ↓
4. Paid Episode + No Valid Unlock → Deny access
```

## Frontend Integration Guide

### Scenario 1: User with Subscription

**API Response**:
```json
{
  "has_access": true,
  "has_subscription": true,
  "access_reason": "Premium subscription active",
  "already_unlocked": false
}
```

**Frontend Action**:
- ✅ Show "Play" button
- ✅ Show subscription badge
- ✅ No coin cost display needed

### Scenario 2: User with Valid Unlock

**API Response**:
```json
{
  "has_access": true,
  "already_unlocked": true,
  "unlock_method": "coins",
  "has_subscription": false
}
```

**Frontend Action**:
- ✅ Show "Play" button
- ✅ Show "Unlocked" badge
- ✅ Optionally show unlock method

### Scenario 3: User with Invalid Free Unlock (Episode Now Paid)

**API Response**:
```json
{
  "has_access": false,
  "access_reason": "Episode is not Unlocked - Insufficient coins",
  "already_unlocked": false,  // ← Important: false now!
  "coin_cost": 10,
  "user_balance": 5,
  "can_afford": false,
  "has_subscription": false
}
```

**Frontend Action**:
- ❌ Show "Unlock" button (not "Play")
- 💰 Show coin cost: "10 coins"
- 💳 Show "Get Coins" button if `can_afford: false`
- 📱 Show "Subscribe" option

### Scenario 4: Free Episode

**API Response**:
```json
{
  "has_access": true,
  "access_reason": "Free episode",
  "coin_cost": 0,
  "already_unlocked": false,
  "has_subscription": false
}
```

**Frontend Action**:
- ✅ Show "Play" button
- ✅ Show "Free" badge
- ℹ️ Note: Unlock record will be auto-created on first stream

## UI/UX Recommendations

### Episode Card/List Display

```typescript
// Pseudo-code for episode card logic
function renderEpisodeAction(episode, accessData) {
  if (accessData.has_subscription) {
    return <PlayButton badge="Premium" />;
  }

  if (accessData.already_unlocked) {
    return <PlayButton badge="Unlocked" />;
  }

  if (accessData.has_access && accessData.coin_cost === 0) {
    return <PlayButton badge="Free" />;
  }

  if (!accessData.has_access && accessData.coin_cost > 0) {
    return (
      <UnlockButton
        cost={accessData.coin_cost}
        canAfford={accessData.can_afford}
      />
    );
  }
}
```

### User Communication

When a previously-free episode becomes paid:

**Good Messages**:
- ✅ "This episode now requires coins to unlock"
- ✅ "Unlock this episode for 10 coins"
- ✅ "Subscribe to access all episodes"

**Avoid**:
- ❌ "You lost access to this episode" (negative)
- ❌ "Your unlock expired" (confusing)

## Testing Checklist for Frontend

- [ ] User with subscription sees all episodes as playable
- [ ] User with coin unlock can play episode even if price changed
- [ ] User with free unlock CANNOT play episode after it becomes paid
- [ ] Free episodes auto-unlock on first stream
- [ ] "Unlock" button shows correct coin cost
- [ ] "Get Coins" flow works when `can_afford: false`
- [ ] Subscription prompt appears appropriately

## Migration Notes for Existing Users

### What Changed for Users?

**Scenario**: User previously accessed free episodes, which later became paid

**Before Fix**:
- User still had access (bug)

**After Fix**:
- User must unlock with coins or subscribe
- No retroactive charges (fair)
- Old free unlock silently invalidated

### Expected User Behavior Changes

1. **Increased Unlock Attempts**:
   - Users trying to play previously-free episodes
   - May see unlock required

2. **Increased Coin Purchases**:
   - Users unlocking newly-paid episodes
   - Monitor conversion rates

3. **Subscription Inquiries**:
   - Users may ask about subscription benefits
   - Opportunity to upsell

## Backend Changes Summary

| Aspect | Change |
|--------|--------|
| **Free Unlock Validation** | Only valid if episode is still free |
| **Paid Unlock Validation** | Always valid (coins/admin/promo) |
| **Subscription Priority** | Checked first, bypasses all unlock checks |
| **Access Reason Field** | More descriptive messages |
| **has_subscription Field** | New field in response |

## API Backward Compatibility

✅ **Fully Backward Compatible**
- All existing fields remain unchanged
- Only added new optional field (`has_subscription`)
- Existing clients will continue to work
- Enhanced validation is transparent to API consumers

## Support Resources

### For Debugging

1. **Check Unlock Status**:
   ```bash
   GET /user_progress/episode-unlocks/?episode_id={id}
   ```

2. **Check Subscription Status**:
   ```bash
   GET /api/payments/subscription/status/
   ```

3. **Check Coin Balance**:
   ```bash
   GET /api/payments/user/dashboard/
   ```

### Common Issues

**Issue**: User says "I could watch this before, now I can't"
- **Check**: Was episode free before, now paid?
- **Solution**: Explain episode pricing, offer coins or subscription

**Issue**: `already_unlocked: true` but `has_access: false`
- **Check**: Backend logs for invalid unlock detection
- **Solution**: This shouldn't happen with fix, report as bug

**Issue**: User with subscription can't access episode
- **Check**: Subscription status endpoint
- **Solution**: Verify subscription is actually active

## Contact

For questions or issues with this change:
- Backend team: Unlock validation logic
- Frontend team: UI/UX for access states
- Product team: Pricing strategy for free→paid transitions
