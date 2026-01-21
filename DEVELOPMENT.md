# Developer Guide

This guide covers everything you need to develop on Kadhai Shorts. Supports both **macOS/Linux** and **Windows**.

## Quick Reference

| Task | macOS/Linux | Windows (PowerShell) |
|------|-------------|---------------------|
| Activate venv | `source .venv/bin/activate` | `.venv\Scripts\Activate.ps1` |
| Run backend | `python manage.py runserver` | `python manage.py runserver` |
| Run frontend | `npm run dev` | `npm run dev` |
| Run tests | `make test` | `make test` |
| Set env var | `export VAR=value` | `$env:VAR="value"` |

## Prerequisites

- Python 3.12+
- Node.js 18+
- npm 9+
- Git
- VS Code (recommended)

## Initial Setup

### 1. Clone and Create Virtual Environment

```bash
git clone <repo-url>
cd kadhaishorts
```

Create virtual environment at project root:

**macOS/Linux:**
```bash
python3.12 -m venv .venv
source .venv/bin/activate
```

**Windows (PowerShell):**
```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

**Windows (Command Prompt):**
```cmd
python -m venv .venv
.venv\Scripts\activate.bat
```

> **Note:** If you get a PowerShell execution policy error, run:
> `Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser`

### 2. Install Dependencies

```bash
# Backend
cd backend
pip install -r requirements.txt
pip install -r requirements-dev.txt

# Frontend
cd ../frontend
npm install
```

### 3. Environment Configuration

**macOS/Linux:**
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

**Windows (PowerShell/CMD):**
```powershell
copy backend\.env.example backend\.env
copy frontend\.env.example frontend\.env
```

Key variables to set:
- `DJANGO_SECRET_KEY` - Generate with `python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"`
- `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` - For video streaming
- `EXPO_PUBLIC_API_URL` - Backend URL for frontend

### 4. Database Setup

```bash
cd backend
python manage.py migrate
python manage.py createsuperuser  # Optional: create admin user
```

### 5. Install Pre-commit Hooks

```bash
pre-commit install
```

## Running the Project

### Backend (Django)

Always activate the virtual environment first:

**macOS/Linux:**
```bash
source .venv/bin/activate
```

**Windows (PowerShell):**
```powershell
.venv\Scripts\Activate.ps1
```

Then run the server:
```bash
cd backend
python manage.py runserver

# Server runs at http://localhost:8000
# Admin dashboard at http://localhost:8000/dashboard/
```

### Frontend (React Native Expo)

```bash
cd frontend

# Development mode (recommended)
npm run dev

# Run on specific platform
npm run ios      # iOS Simulator
npm run android  # Android Emulator
```

## Code Quality

### Pre-commit Hooks

Pre-commit runs automatically on `git commit`. To run manually:

```bash
pre-commit run --all-files
```

Hooks include:
- **Python**: black, isort, flake8, bandit
- **Frontend**: ESLint, Prettier
- **General**: trailing whitespace, YAML/JSON validation

### Backend Linting

```bash
cd backend

# Format code
black .
isort .

# Lint
flake8 .

# Security scan
bandit -r . -c pyproject.toml
```

### Frontend Linting

```bash
cd frontend

# Lint
npm run lint

# Lint and fix
npm run lint:fix

# Format
npm run format

# Type check
npm run typecheck
```

## Testing

### Backend Tests

```bash
cd backend

# Run all tests
make test

# Run specific test categories
make test-unit
make test-integration
make test-functional

# Run with coverage
make test-coverage

# Run specific module
python manage.py test tests.unit.contents
python manage.py test tests.integration.api

# Run single test file
python manage.py test tests.unit.contents.test_models
```

### Test Organization

```
backend/tests/
├── unit/           # Isolated component tests
├── integration/    # API and service integration
└── functional/     # End-to-end workflows
```

## Project Structure

```
kadhaishorts/
├── .venv/                  # Python virtual environment (at root!)
├── backend/
│   ├── contents/           # Shows, episodes, video management
│   ├── user_progress/      # Streaming, access control, watch history
│   ├── coin_management/    # Virtual currency system
│   ├── payment_integration/# RevenueCat, purchases
│   ├── user_management/    # Auth, profiles
│   ├── admin_dashboard/    # CMS with RBAC
│   ├── notification/       # Push notifications
│   ├── core/               # Settings, config
│   └── tests/              # Test suite
├── frontend/
│   └── src/
│       ├── api/            # API client
│       ├── screens/        # App screens
│       ├── components/     # UI components
│       ├── hooks/          # Custom hooks
│       ├── services/       # Business logic
│       ├── contexts/       # React contexts
│       └── utils/          # Helpers
└── docs/                   # Documentation
```

## Common Workflows

### Adding a New API Endpoint

1. Create/update view in appropriate app (e.g., `user_progress/views.py`)
2. Add URL pattern in app's `urls.py`
3. Write tests in `tests/unit/` and `tests/integration/`
4. Update API documentation if needed

### Adding a New Screen (Frontend)

1. Create screen in `frontend/src/screens/`
2. Add to navigation in `frontend/src/navigation/`
3. Add analytics tracking with `trackScreenView()`
4. Create any needed components in `frontend/src/components/`

### Database Migrations

```bash
cd backend

# Create migration after model changes
python manage.py makemigrations

# Apply migrations
python manage.py migrate

# Check migration status
python manage.py showmigrations
```

### Running Django Scripts

For standalone scripts that need Django:

**macOS/Linux:**
```bash
cd backend
DJANGO_SETTINGS_MODULE=core.settings python your_script.py
```

**Windows (PowerShell):**
```powershell
cd backend
$env:DJANGO_SETTINGS_MODULE="core.settings"; python your_script.py
```

**Windows (Command Prompt):**
```cmd
cd backend
set DJANGO_SETTINGS_MODULE=core.settings && python your_script.py
```

Or add to your script (works on all platforms):
```python
import os
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
import django
django.setup()
```

## Key Patterns

### Service Layer (Backend)

Business logic goes in services, not views:

```python
# Good: user_progress/services.py
class EpisodeUnlockService:
    @staticmethod
    def unlock_episode(user, episode):
        # Business logic here

# View just orchestrates
class UnlockView(APIView):
    def post(self, request):
        result = EpisodeUnlockService.unlock_episode(user, episode)
        return Response(result)
```

### CloudflareResponse Pattern

All Cloudflare operations return standardized responses:

```python
response = client.get_video_details(video_id)
if response.success:
    data = response.data
else:
    error = response.error
```

### PostHog Analytics (Frontend)

All tracking is async:

```typescript
// In event handlers
await trackEvent('button_clicked', { button: 'purchase' });

// In useEffect
useEffect(() => {
  (async () => {
    await trackScreenView('HomeScreen');
  })();
}, []);
```

## VS Code Setup

### Recommended Extensions

- Python (Microsoft)
- Pylance
- ESLint
- Prettier
- React Native Tools
- GitLens

### Workspace Settings

Create `.vscode/settings.json` (if not exists):

```json
{
  "python.defaultInterpreterPath": "${workspaceFolder}/.venv/bin/python",
  "python.formatting.provider": "none",
  "[python]": {
    "editor.defaultFormatter": "ms-python.black-formatter",
    "editor.formatOnSave": true
  },
  "editor.codeActionsOnSave": {
    "source.organizeImports": "explicit"
  },
  "eslint.workingDirectories": ["frontend"],
  "typescript.tsdk": "frontend/node_modules/typescript/lib"
}
```

**Windows users:** Change the Python path to:
```json
"python.defaultInterpreterPath": "${workspaceFolder}\\.venv\\Scripts\\python.exe"
```

## Troubleshooting

### "Module not found" in Backend

Ensure virtual environment is activated:

**macOS/Linux:**
```bash
source .venv/bin/activate
```

**Windows:**
```powershell
.venv\Scripts\Activate.ps1
```

### Django Settings Module Error

**macOS/Linux:**
```bash
export DJANGO_SETTINGS_MODULE=core.settings
```

**Windows (PowerShell):**
```powershell
$env:DJANGO_SETTINGS_MODULE="core.settings"
```

**Windows (Command Prompt):**
```cmd
set DJANGO_SETTINGS_MODULE=core.settings
```

### ESLint Errors on Commit

Run lint fix first:
```bash
cd frontend
npm run lint:fix
```

### Pre-commit Hook Failures

Run pre-commit manually to see details:
```bash
pre-commit run --all-files
```

### Windows: PowerShell Execution Policy Error

If you can't activate the virtual environment:
```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
```

### Windows: Line Ending Issues

If you see `^M` characters or Git shows all files as modified:
```bash
git config core.autocrlf true
```

Or add to `.gitattributes`:
```
* text=auto eol=lf
*.bat text eol=crlf
*.ps1 text eol=crlf
```

## Documentation

- **CLAUDE.md** - AI assistant reference
- **docs/** - Feature documentation
- **.github/copilot-instructions.md** - Comprehensive coding guide
- **backend/tests/README.md** - Testing details

## Getting Help

- Check existing documentation in `docs/`
- Review `.github/copilot-instructions.md` for architectural patterns
- Run `make help` in `backend/tests/` for test commands
