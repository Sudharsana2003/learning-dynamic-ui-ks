# Contributing to Kadhai Shorts Backend

## Pipeline Requirements

The CI/CD pipeline runs linting and security checks. All checks must pass before your PR can be merged.

### First-Time Setup

#### Mac / Linux
```bash
cd backend
pip install -r requirements.txt
pip install pre-commit
pre-commit install
```

#### Windows (PowerShell)
```powershell
cd backend
pip install -r requirements.txt
pip install pre-commit
pre-commit install
```

### Before Each Commit

Pre-commit hooks run automatically on `git commit`. If they fail, fix the issues and commit again.

#### Run All Checks Manually
```bash
pre-commit run --all-files
```

#### Run Individual Tools
```bash
# Format code (auto-fixes)
black .
isort .

# Check linting
flake8

# Security scan
bandit -r . -c pyproject.toml
```

### Common Errors and Fixes

| Error | Fix |
|-------|-----|
| `black` failed | Run `black .` - it auto-fixes formatting |
| `isort` failed | Run `isort .` - it auto-fixes import order |
| `flake8` E501 (line too long) | Break line to < 120 characters |
| `flake8` F401 (unused import) | Remove the unused import |
| `flake8` F841 (unused variable) | Remove or use the variable |
| `flake8` F811 (redefinition) | Remove duplicate import/definition |
| `bandit` B110 (try/except/pass) | Add `# nosec B110` comment if intentional |

### Pipeline Checks

The Azure DevOps pipeline runs these checks in order:

1. **Black** - Code formatting
2. **isort** - Import sorting
3. **Flake8** - Linting (style, unused imports, errors)
4. **Bandit** - Security vulnerabilities
5. **Tests** - Django unit tests with coverage

### Tips

- Run `pre-commit run --all-files` before pushing to catch all issues
- Use `# noqa: XXXX` to suppress specific flake8 errors (use sparingly)
- Use `# nosec BXXX` to suppress specific bandit warnings (document why)
- Max line length is 120 characters
