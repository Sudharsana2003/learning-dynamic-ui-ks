# Rewards App - Earn Rewards System

## Overview
The rewards app implements the "Earn Rewards" feature allowing users to complete tasks and earn coins. Built with service layer pattern, it integrates seamlessly with the existing coin management system.

## Architecture

### Models
- **RewardTask**: Defines reward tasks with coin amounts, frequency (once/daily/weekly), and external URLs
- **UserRewardClaim**: Tracks user completion of tasks with timestamp and coins earned

### Service Layer
**RewardService** handles all business logic:
- Validates claim eligibility based on task frequency
- Checks cooldown periods for repeatable tasks
- Creates claim records atomically with coin disbursement
- Integrates with CoinAccountService for transaction consistency

### API Endpoints

**GET /api/rewards/available/**
- Lists all active reward tasks with user-specific claim status
- Returns current coin balance and total earned from rewards
- Response includes eligibility info and last claim timestamps

**POST /api/rewards/claim/**
- Claims a specific reward task
- Request body: `{"task_type": "follow_youtube"}`
- Returns success status, coins earned, new balance, and claim details

**GET /api/rewards/history/**
- Retrieves user's reward claim history
- Optional query param: `limit` (default: 50)
- Returns total claims and total coins earned

## Database Schema

### RewardTask
```sql
task_type VARCHAR(50) UNIQUE  -- e.g., 'follow_youtube', 'enable_notifications'
title VARCHAR(200)
coin_reward INTEGER
frequency VARCHAR(20)  -- 'once', 'daily', 'weekly'
is_active BOOLEAN
external_url VARCHAR(200)
created_at TIMESTAMP
updated_at TIMESTAMP
```

### UserRewardClaim
```sql
user_id FK(CustomUser)
task_id FK(RewardTask)
claimed_at TIMESTAMP
coins_earned INTEGER

-- Unique constraint for one-time tasks
UNIQUE(user, task) WHERE task.frequency = 'once'
```

## Setup Instructions

### 1. Run Migrations
```bash
cd backend
python manage.py makemigrations rewards
python manage.py migrate
```

### 2. Initialize Default Tasks
```bash
python manage.py init_reward_tasks
```

This creates the 5 default tasks:
- Turn On Notifications (+20 coins)
- Follow Us On YouTube (+50 coins)
- Follow Us On Instagram (+10 coins)
- Follow Us On Facebook (+10 coins)
- Follow Us On Twitter (+10 coins)

### 3. Verify in Admin
Navigate to `/admin/rewards/` to manage tasks and view claims.

## Usage Examples

### Frontend Integration
```typescript
// Get available rewards
const response = await apiClient.get('/api/rewards/available/');
const { rewards, current_balance } = response.data;

// Claim a reward
const claimResponse = await apiClient.post('/api/rewards/claim/', {
  task_type: 'follow_youtube'
});
if (claimResponse.data.success) {
  console.log(`Earned ${claimResponse.data.coins_earned} coins!`);
  console.log(`New balance: ${claimResponse.data.new_balance}`);
}

// Get history
const history = await apiClient.get('/api/rewards/history/');
```

### Backend Integration (Admin)
```python
from rewards.models import RewardTask
from rewards.services import RewardService

# Check if user can claim a task
can_claim, reason = RewardService._can_claim_task(user, task)

# Manually award a reward
success, message, claim = RewardService.claim_reward(user, 'follow_youtube')

# Get user's total earnings
total = RewardService.get_total_coins_earned(user)
```

## Business Logic

### Claim Eligibility Rules
1. **Task must be active** (`is_active=True`)
2. **One-time tasks**: Can only be claimed once per user (enforced by DB constraint)
3. **Daily tasks**: Can be claimed again after midnight next day
4. **Weekly tasks**: Can be claimed again 7 days after last claim

### Coin Disbursement
- All claims use atomic transactions (DB-level consistency)
- Coins added via `CoinAccountService.add_coins()`
- Transaction reason: "Reward: {task_title}"
- Reference ID: Claim ID for audit trail

### Error Handling
- Service layer returns `(success: bool, message: str, claim: UserRewardClaim|None)`
- API views translate to HTTP status codes (200 success, 400 client error)
- All operations logged for debugging

## Testing

Run the test suite:
```bash
python manage.py test rewards
```

Tests cover:
- Model creation and constraints
- Service layer claim validation
- Cooldown period logic
- API authentication and responses
- Coin disbursement integration
- Error scenarios

## Admin Interface

### RewardTask Admin
- List view: Shows order, title, coin reward, frequency, status, total claims
- Colored indicators for active/inactive status
- Can edit all fields except created_at/updated_at
- External URL for social media tasks

### UserRewardClaim Admin
- List view: User email, task title, coins earned, timestamp
- Read-only (claims cannot be modified after creation)
- No manual creation allowed (must use API/service)
- Searchable by user email and task title

## Performance Considerations

### Indexes
- `task_type` (frequent lookups)
- `is_active, order` (listing active tasks)
- `user, task` (claim validation)
- `user, claimed_at` (history queries)
- `claimed_at` (chronological ordering)

### Caching Opportunities
- Available tasks list (cache per user, invalidate on claim)
- User's total earnings (update on claim)
- Task details (rarely change)

## Security

### Authentication
- All API endpoints require JWT authentication
- User can only view/claim their own rewards

### Validation
- Task type validated against existing tasks
- Claim eligibility checked before coin disbursement
- Atomic transactions prevent partial updates

### Audit Trail
- Every claim logged with timestamp
- Coins earned snapshot (preserves historical data if task reward changes)
- Django Easy Audit tracks all model changes

## Future Enhancements

### Potential Features
1. **Referral rewards**: Award coins for referring friends
2. **Streak bonuses**: Extra coins for consecutive daily logins
3. **Time-limited tasks**: Special events with expiration dates
4. **Progress tracking**: Multi-step tasks (e.g., watch 3 episodes)
5. **Leaderboards**: Top earners per week/month
6. **Push notifications**: Remind users of available rewards

### Analytics Integration
Add PostHog events:
- `reward_task_viewed` (when user opens rewards screen)
- `reward_claimed` (successful claim with task_type)
- `reward_claim_failed` (with reason)
- Track conversion rates per task type

## API Response Examples

### Available Rewards
```json
{
  "rewards": [
    {
      "task": {
        "id": 1,
        "task_type": "follow_youtube",
        "title": "Follow Us On YouTube",
        "coin_reward": 50,
        "frequency": "once",
        "is_active": true,
        "external_url": "https://youtube.com/@kadhaishorts"
      },
      "can_claim": true,
      "reason": "Available to claim",
      "last_claimed": null
    }
  ],
  "current_balance": 150,
  "total_earned_from_rewards": 80
}
```

### Claim Reward Success
```json
{
  "success": true,
  "message": "Successfully earned 50 coins!",
  "coins_earned": 50,
  "new_balance": 200,
  "claim": {
    "id": 42,
    "task": {...},
    "claimed_at": "2026-02-06T10:30:00Z",
    "coins_earned": 50
  }
}
```

### Claim Reward Failure
```json
{
  "success": false,
  "message": "Already claimed",
  "coins_earned": null,
  "new_balance": null,
  "claim": null
}
```

## Integration Checklist

- [x] Models created (RewardTask, UserRewardClaim)
- [x] Service layer (RewardService)
- [x] API views and serializers
- [x] URL routes configured
- [x] Admin interface
- [x] Management command for initial data
- [x] Comprehensive tests
- [x] Documentation
- [ ] Migrations run on dev/staging
- [ ] Initial tasks loaded
- [ ] Frontend integration
- [ ] PostHog analytics events
- [ ] Production deployment
