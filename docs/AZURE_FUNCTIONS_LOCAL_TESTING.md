# Azure Functions Local Testing Guide

Complete guide for testing Azure Functions and queue-based notification system locally before deployment.

## Prerequisites

### 1. Install Azure Functions Core Tools

```powershell
# Using winget (Windows 11)
winget install Microsoft.Azure.FunctionsCoreTools

# Or using npm
npm install -g azure-functions-core-tools@4 --unsafe-perm true

# Verify installation
func --version
# Should show: 4.x.x
```

### 2. Install Azurite (Local Azure Storage Emulator)

```powershell
# Using npm (recommended)
npm install -g azurite

# Verify installation
azurite --version
```

**Windows PATH Issue Fix:**

If `azurite --version` shows "not recognized", try these solutions:

**Option A: Restart PowerShell** (Recommended - refreshes PATH)
```powershell
# Close current terminal and open new PowerShell window
# Then try: azurite --version
```

**Option B: Use npx** (No PATH needed)
```powershell
# Use npx to run azurite directly
npx azurite --version
npx azurite --silent  # For starting azurite
```

**Option C: Add npm global bin to PATH permanently**
```powershell
# Find npm global path
npm config get prefix
# Output example: C:\Users\YourName\AppData\Roaming\npm

# Add to PATH (replace with your actual path)
$env:Path += ";C:\Users\YourName\AppData\Roaming\npm"

# Or add permanently via System Properties > Environment Variables
# Add: %APPDATA%\npm to PATH
```

**Option D: Use full path**
```powershell
# Find where azurite is installed
npm list -g azurite

# Run with full path (adjust path as needed)
& "$env:APPDATA\npm\azurite.cmd" --version
```

### 3. Install Python Dependencies for Functions

```powershell
cd azurefunctions
pip install -r requirements.txt
```

## Local Environment Setup

### Step 1: Create local.settings.json

Create `azurefunctions/local.settings.json` (not committed to git):

```json
{
  "IsEncrypted": false,
  "Values": {
    "AzureWebJobsStorage": "UseDevelopmentStorage=true",
    "FUNCTIONS_WORKER_RUNTIME": "python",
    "DJANGO_API_URL": "http://127.0.0.1:8000",
    "AZURE_FUNCTION_SECRET": "my-local-secret-123",
    "AZURE_STORAGE_CONNECTION_STRING": "UseDevelopmentStorage=true"
  }
}
```

**Important Notes:**

- **`UseDevelopmentStorage=true`**: Connects to Azurite local emulator
- **`AZURE_FUNCTION_SECRET`**: This is a **custom shared secret** you create yourself for local testing
  - For **local testing**: Use any value (e.g., `my-local-secret-123`, `test-key-456`)
  - **Must match** the same value in Django's `.env` file (Step 2)
  - For **production**: Generate a secure random key (see production setup guide)

**Generate a secure key for production** (optional, only needed for deployment):
```powershell
# Generate secure random key
python -c "import secrets; print(secrets.token_urlsafe(32))"
# Output example: xK9mP2vN4qR8sT6wY1zA3bC5dE7fG0hJ9kL2mN4pQ
```

### Step 2: Update Django Settings for Local Testing

In `backend/core/settings.py`, add environment variable for local testing:

```python
# For local Azure Function testing
AZURE_FUNCTION_SECRET = os.environ.get(
    'CUSTOMCONNSTR_AZURE_FUNCTION_SECRET',
    os.environ.get('AZURE_FUNCTION_SECRET', 'my-local-secret-123')
)
```

Create `.env` file in `backend/` directory:

```bash
AZURE_FUNCTION_SECRET=my-local-secret-123
AZURE_STORAGE_CONNECTION_STRING=UseDevelopmentStorage=true
```

**Critical**: The `AZURE_FUNCTION_SECRET` value **must match exactly** in both files:
- `azurefunctions/local.settings.json` (Step 1)
- `backend/.env` (Step 2)

This shared secret is used to authenticate Azure Function requests to Django endpoints.

## Testing Workflow

### Terminal 1: Start Azurite (Storage Emulator)

```powershell
# Option A: If PATH is configured (after restarting PowerShell)
azurite --silent --location c:\azurite --debug c:\azurite\debug.log

# Option B: Using npx (works immediately, no PATH needed)
npx azurite --silent --location c:\azurite --debug c:\azurite\debug.log

# Default endpoints:
# Blob: http://127.0.0.1:10000
# Queue: http://127.0.0.1:10001
# Table: http://127.0.0.1:10002
```

**Keep this terminal running** - Azurite must be active for queue operations.

### Terminal 2: Start Django Backend

```powershell
cd backend

# Activate virtual environment
..\\.venv\Scripts\Activate.ps1

# Run development server
python manage.py runserver
```

Django should be accessible at `http://127.0.0.1:8000`.

### Terminal 3: Start Azure Functions

```powershell
cd azurefunctions

# Start function host
func start

# You should see:
# - CleanExpiredExpoTokens: [GET,POST] http://localhost:7071/api/CleanExpiredExpoTokens
# - SendBulkNotifications: queueTrigger
```

## Testing Each Component

**Note**: You can use either **curl** (command-line) or **Postman** (GUI) for testing. Postman is recommended for easier testing and debugging.

### Test 1: Django Queue Endpoint (send_to_all_users)

**Without queue (synchronous fallback):**

**Option A: Using curl**
```powershell
# Terminal 4: Test with curl
curl -X POST http://127.0.0.1:8000/api/notifications/send-to-all/ `
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" `
  -H "Content-Type: application/json" `
  -d '{\"title\": \"Test Notification\", \"body\": \"Testing local queue\", \"notification_type\": \"expo\"}'
```

**Option B: Using Postman (Recommended)**
1. Create new request in Postman
2. Set method: **POST**
3. Set URL: `http://127.0.0.1:8000/api/notifications/send-to-all/`
4. Go to **Headers** tab:
   - Key: `Authorization` → Value: `Bearer YOUR_ACCESS_TOKEN`
   - Key: `Content-Type` → Value: `application/json`
5. Go to **Body** tab:
   - Select **raw**
   - Select **JSON** from dropdown
   - Enter:
   ```json
   {
     "title": "Test Notification",
     "body": "Testing local queue",
     "notification_type": "expo"
   }
   ```
6. Click **Send**

**Expected response (if queue unavailable):**
```json
{
  "status": "sent_synchronously",
  "message": "Notifications sent to X users (synchronous mode)",
  "users_count": X
}
```

**With Azurite running (queue mode):**

**Using curl:**
```powershell
curl -X POST http://127.0.0.1:8000/api/notifications/send-to-all/ `
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" `
  -H "Content-Type: application/json" `
  -d '{\"title\": \"Test Queue\", \"body\": \"Testing Azure Queue\", \"notification_type\": \"expo\"}'
```

**Using Postman:**
- Same setup as above, just change the body to:
```json
{
  "title": "Test Queue",
  "body": "Testing Azure Queue",
  "notification_type": "expo"
}
```

**Expected response:**
```json
{
  "status": "queued",
  "message": "Notifications queued for background processing",
  "users_count": X
}
```

**Verify queue message:**

```powershell
# Install Azure Storage Explorer or use Python
python -c "
from azure.storage.queue import QueueClient
client = QueueClient.from_connection_string('UseDevelopmentStorage=true', 'notification-queue')
messages = client.receive_messages(messages_per_page=1)
for msg in messages:
    print(f'Message: {msg.content}')
"
```

### Test 2: Queue Trigger Function (SendBulkNotifications)

**Option A: Automatic Processing (Function Host Running)**

With `func start` running in Terminal 3, the function will automatically:
1. Poll the queue every few seconds
2. Pick up messages from `notification-queue`
3. Call Django's `/send-bulk-background/` endpoint
4. Process notifications in batches

**Watch the function logs** in Terminal 3:

```
[2026-01-30T...] Executing 'Functions.SendBulkNotifications'
[2026-01-30T...] Trigger Details: MessageId: xxx, DequeueCount: 1
[2026-01-30T...] Processing notification batch...
[2026-01-30T...] Executed 'Functions.SendBulkNotifications' (Succeeded)
```

**Option B: Manual Queue Message Injection**

```python
# Create a script: test_queue_trigger.py
from azure.storage.queue import QueueClient
import json

# Connect to Azurite
client = QueueClient.from_connection_string(
    'UseDevelopmentStorage=true',
    'notification-queue'
)

# Create queue if not exists
client.create_queue()

# Send test message
message = {
    "title": "Test Title",
    "body": "Test Body",
    "data": {"test": "value"}
}
client.send_message(json.dumps(message))
print("Message sent to queue!")
```

```powershell
python test_queue_trigger.py
# Watch Terminal 3 for function execution
```

### Test 3: Timer Trigger Function (CleanExpiredExpoTokens)

**Option A: Manual HTTP Trigger (Recommended for Testing)**

**Using curl:**
```powershell
curl -X POST http://localhost:7071/api/CleanExpiredExpoTokens
```

**Using Postman:**
1. Method: **POST**
2. URL: `http://localhost:7071/api/CleanExpiredExpoTokens`
3. No headers or body required
4. Click **Send**

**Expected response:**
```json
{
  "status": "success",
  "message": "Token cleanup completed",
  "deleted_count": X,
  "deactivated_count": Y
}
```

**Option B: Modify Timer Schedule for Testing**

Edit `azurefunctions/CleanExpiredExpoTokens/function.json`:

```json
{
  "scriptFile": "__init__.py",
  "bindings": [
    {
      "name": "mytimer",
      "type": "timerTrigger",
      "direction": "in",
      "schedule": "0 */1 * * * *"  // Every 1 minute (instead of daily)
    }
  ]
}
```

Restart `func start` and wait 1 minute to see automatic execution.

**Revert schedule after testing!**

### Test 4: Background Processing Endpoint

Test the Django endpoint directly (simulating what the queue trigger calls):

**Using curl:**
```powershell
curl -X POST http://127.0.0.1:8000/api/notifications/send-bulk-background/ `
  -H "X-Azure-Function-Key: my-local-secret-123" `
  -H "Content-Type: application/json" `
  -d '{\"title\": \"Test\", \"body\": \"Direct background test\", \"data\": {}}'
```

**Using Postman:**
1. Method: **POST**
2. URL: `http://127.0.0.1:8000/api/notifications/send-bulk-background/`
3. **Headers** tab:
   - Key: `X-Azure-Function-Key` → Value: `my-local-secret-123`
   - Key: `Content-Type` → Value: `application/json`
4. **Body** tab (raw JSON):
   ```json
   {
     "title": "Test",
     "body": "Direct background test",
     "data": {}
   }
   ```
5. Click **Send**

**Expected response:**
```json
{
  "status": "success",
  "message": "Sent notifications to X users in Y batches",
  "total_users": X,
  "batches_processed": Y,
  "successful_sends": X,
  "failed_sends": 0,
  "tokens_deactivated": 0
}
```

## Getting Access Token for Testing

To get `YOUR_ACCESS_TOKEN` for Postman/curl testing:

**Method 1: From Django Admin**
1. Start Django: `python manage.py runserver`
2. Login at `http://127.0.0.1:8000/admin/`
3. Use Django shell to get token:
   ```powershell
   cd backend
   python manage.py shell
   ```
   ```python
   from rest_framework_simplejwt.tokens import RefreshToken
   from user_management.models import CustomUser

   # Get a test user
   user = CustomUser.objects.first()

   # Generate token
   refresh = RefreshToken.for_user(user)
   access_token = str(refresh.access_token)

   print(f"Access Token: {access_token}")
   ```

**Method 2: Login via API (Easier)**
1. Create test user if needed:
   ```powershell
   cd backend
   python manage.py createsuperuser
   ```
2. Login via Postman:
   - **POST** `http://127.0.0.1:8000/user/token/`
   - Body (raw JSON):
     ```json
     {
       "username": "your_username",
       "password": "your_password"
     }
     ```
   - Response will contain `access` token
   - Copy the `access` value and use it as `Bearer YOUR_ACCESS_TOKEN`

**Method 3: Use Postman Collection Variable**
1. Create a Postman Collection for all requests
2. Add a variable `{{access_token}}`
3. Set it once after login, use in all requests

## End-to-End Testing Workflow

**Complete flow simulation:**

```powershell
# Terminal 1: Azurite running
npx azurite --silent

# Terminal 2: Django running
cd backend
python manage.py runserver

# Terminal 3: Functions running
cd azurefunctions
func start

# Terminal 4: Send test notification
curl -X POST http://127.0.0.1:8000/api/notifications/send-to-all/ `
  -H "Authorization: Bearer YOUR_TOKEN" `
  -H "Content-Type: application/json" `
  -d '{\"title\": \"E2E Test\", \"body\": \"Testing full workflow\", \"notification_type\": \"expo\"}'

# Observe:
# 1. Terminal 2 (Django): "Queued X notifications"
# 2. Terminal 3 (Function): Function triggers automatically
# 3. Terminal 2 (Django): Background processing logs
# 4. Check mobile device for actual notification
```

## Debugging Tips

### View Function Logs in Detail

```powershell
# Add verbose logging to function
cd azurefunctions
func start --verbose
```

### Check Queue Contents

```python
# list_queue_messages.py
from azure.storage.queue import QueueClient

client = QueueClient.from_connection_string(
    'UseDevelopmentStorage=true',
    'notification-queue'
)

# Peek messages (doesn't dequeue)
messages = client.peek_messages(max_messages=10)
for msg in messages:
    print(f"ID: {msg.id}, Content: {msg.content}")
```

### Test Token Cleanup Logic

```python
# test_token_cleanup.py in backend/
import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
django.setup()

from notification.models import ExpoNotificationToken
from django.utils import timezone
from datetime import timedelta

# Create test tokens
user = User.objects.first()

# Expired token (>90 days)
ExpoNotificationToken.objects.create(
    user=user,
    token="ExpoToken[expired]",
    is_active=True,
    last_active=timezone.now() - timedelta(days=95)
)

# Inactive token
ExpoNotificationToken.objects.create(
    user=user,
    token="ExpoToken[inactive]",
    is_active=False,
    last_active=timezone.now() - timedelta(days=30)
)

print("Test tokens created. Run cleanup function to verify.")
```

### Common Issues

**Issue 1: "Connection refused" when calling Django**

```
Solution: Ensure Django is running on 127.0.0.1:8000
Check: curl http://127.0.0.1:8000/api/notifications/health/
```

**Issue 2: "Queue not found"**

```python
# Create queue manually
from azure.storage.queue import QueueClient
client = QueueClient.from_connection_string(
    'UseDevelopmentStorage=true',
    'notification-queue'
)
client.create_queue()
```

**Issue 3: "Azurite is not running"**

```
Error: ConnectionRefusedError: [WinError 10061]
Solution: Start Azurite in separate terminal
Check: netstat -an | findstr "10001"  // Should show LISTENING
```

**Issue 4: Function not picking up queue messages**

```
Check:
1. Azurite is running
2. AzureWebJobsStorage in local.settings.json is correct
3. Queue name matches: "notification-queue"
4. Restart func start
```

## Performance Testing Locally

**Simulate bulk load:**

```python
# test_bulk_load.py
from notification.models import ExpoNotificationToken, User
from django.utils import timezone

# Create 1000 test tokens
for i in range(1000):
    user = User.objects.create_user(
        username=f"testuser{i}",
        email=f"test{i}@example.com"
    )
    ExpoNotificationToken.objects.create(
        user=user,
        token=f"ExpoToken[test{i}]",
        is_active=True,
        last_active=timezone.now()
    )

print("Created 1000 test users with tokens")
```

```powershell
# Run bulk send
curl -X POST http://127.0.0.1:8000/api/notifications/send-to-all/ `
  -H "Authorization: Bearer YOUR_TOKEN" `
  -H "Content-Type: application/json" `
  -d '{\"title\": \"Bulk Test\", \"body\": \"Testing 1000 users\", \"notification_type\": \"expo\"}'

# Monitor processing time in Django logs
```

## Testing Checklist

Before deploying to production:

- [ ] Azurite running successfully
- [ ] Django API accessible at http://127.0.0.1:8000
- [ ] Azure Functions host started (`func start`)
- [ ] Queue endpoint returns `"status": "queued"`
- [ ] Queue trigger function processes messages automatically
- [ ] Background endpoint processes batches correctly
- [ ] Timer trigger cleans up expired tokens
- [ ] Manual HTTP trigger for timer works
- [ ] Token reactivation works (update_or_create)
- [ ] Invalid tokens are deactivated properly
- [ ] Actual notifications delivered to test device
- [ ] All terminals show expected logs
- [ ] No errors in function execution

## Next Steps

Once local testing is complete:

1. **Commit Changes** (excluding local.settings.json)
2. **Deploy via CI/CD Pipeline**
3. **Configure Production Environment Variables** (Azure Portal)
4. **Create Production Queue** (auto-created or manual)
5. **Monitor Application Insights** for errors
6. **Test with Small User Batch** in production
7. **Scale to Full User Base** after validation

## Reference

- **Azure Functions Core Tools**: https://learn.microsoft.com/en-us/azure/azure-functions/functions-run-local
- **Azurite GitHub**: https://github.com/Azure/Azurite
- **Queue Storage Python SDK**: https://learn.microsoft.com/en-us/python/api/overview/azure/storage-queue-readme
