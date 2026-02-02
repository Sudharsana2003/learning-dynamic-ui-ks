"""
Environment-specific Django settings loader.
This file determines which settings to use based on environment variables.
"""

import os

# Determine which settings file to use
ENVIRONMENT = os.environ.get("DJANGO_ENVIRONMENT", "development").lower()

if ENVIRONMENT == "production":
    from .production import *  # noqa: F401, F403
elif ENVIRONMENT == "testing":
    from .settings import *  # noqa: F401, F403

    # Override for testing - use PostgreSQL if DATABASE_URL is set (CI parallel tests)
    DATABASE_URL = os.environ.get("DATABASE_URL")
    if DATABASE_URL:
        DATABASES = {
            "default": {
                "ENGINE": "django.db.backends.postgresql",
                "NAME": os.environ.get("PGDATABASE", "test_db"),
                "USER": os.environ.get("PGUSER", "test_user"),
                "PASSWORD": os.environ.get("PGPASSWORD", "test_password"),
                "HOST": os.environ.get("PGHOST", "localhost"),
                "PORT": os.environ.get("PGPORT", "5432"),
            }
        }
    else:
        # SQLite in-memory for local testing
        DATABASES = {
            "default": {
                "ENGINE": "django.db.backends.sqlite3",
                "NAME": ":memory:",
            }
        }
    # Disable external services during testing
    CELERY_TASK_ALWAYS_EAGER = True
    EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
else:
    # Development settings (default)
    from .settings import *  # noqa: F401, F403
