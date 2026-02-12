"""
Production settings for Azure deployment.
This file contains security-hardened settings for production use.
"""

import logging
import os
import re
from pathlib import Path

from .settings import *  # noqa: F403

# Import BASE_DIR explicitly
BASE_DIR = Path(__file__).resolve().parent.parent

# SECURITY SETTINGS FOR PRODUCTION

# Debug must be False in production
DEBUG = False

# Generate a strong secret key for production
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY")
if not SECRET_KEY:
    raise ValueError("DJANGO_SECRET_KEY environment variable is required in production")

# Allowed hosts - restrict to your Azure domain
ALLOWED_HOSTS = [
    os.environ.get("WEBSITE_DEFAULT_HOSTNAME"),  # Azure App Service hostname
    "*.azurewebsites.net",  # Azure subdomain
    "localhost",  # For local testing
    "testkadhaishorts.azurewebsites.net",
    ".169.254.129.4",  # Azure health check IPs
    ".169.254.137.2",
    ".169.254.137.3",
    ".169.254.137.5",
]


# Also allow all Azure internal network IPs (169.254.x.x)
# These are used for health checks and internal communication
class AzureInternalIPValidator:
    """Allow Azure internal IPs (169.254.x.x) for health checks"""

    def __call__(self, host):
        if re.match(r"^169\.254\.\d+\.\d+(:\d+)?$", host):
            return True
        return False


ALLOWED_HOSTS.append(AzureInternalIPValidator())

CSRF_TRUSTED_ORIGINS = [
    (
        f"https://{os.environ.get('WEBSITE_DEFAULT_HOSTNAME')}"
        if os.environ.get("WEBSITE_DEFAULT_HOSTNAME")
        else "https://kadhaishortstest.azurewebsites.net"
    )
]
CSRF_TRUSTED_ORIGINS = [o for o in CSRF_TRUSTED_ORIGINS if o]

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = True

# HTTPS and Security Settings
SECURE_SSL_REDIRECT = True  # Redirect all HTTP to HTTPS
SECURE_HSTS_SECONDS = 31536000  # 1 year HSTS
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_BROWSER_XSS_FILTER = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"

# Session and CSRF Security
SESSION_COOKIE_SECURE = True  # HTTPS only session cookies
SESSION_COOKIE_HTTPONLY = True  # No JavaScript access to session cookies
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SECURE = True  # HTTPS only CSRF cookies
CSRF_COOKIE_HTTPONLY = False  # Allow JavaScript access for AJAX requests
CSRF_COOKIE_SAMESITE = "Lax"

# X-Frame-Options
X_FRAME_OPTIONS = "DENY"

# Database Configuration for Azure
# Azure provides connection strings via environment variables
if "AZURE_POSTGRESQL_CONNECTIONSTRING" in os.environ:
    # Parse Azure PostgreSQL connection string
    conn_str = os.environ["AZURE_POSTGRESQL_CONNECTIONSTRING"]
    conn_str_params = {
        pair.split("=")[0]: pair.split("=")[1] for pair in conn_str.split(" ")
    }

    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": conn_str_params["dbname"],
            "USER": conn_str_params["user"],
            "PASSWORD": conn_str_params["password"],
            "HOST": conn_str_params["host"],
            "PORT": conn_str_params.get("port", "5432"),
            "OPTIONS": {
                "sslmode": "require",
            },
        }
    }
elif "AZURE_SQL_CONNECTIONSTRING" in os.environ:
    # Parse Azure SQL connection string
    conn_str = os.environ["AZURE_SQL_CONNECTIONSTRING"]
    # Azure SQL connection string parsing would go here
else:
    # Default SQLite for development/testing
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

# Static Files for Azure
STATIC_URL = "/static/"
STATIC_ROOT = os.path.join(BASE_DIR, "staticfiles")

# Static files configuration for Azure
if "AZURE_STATIC_STORAGE_ACCOUNT_NAME" in os.environ:
    # Azure storage account for static files
    STATICFILES_STORAGE = "core.custom_storages.StaticStorage"
    AZURE_STATIC_ACCOUNT_NAME = os.environ.get("AZURE_STATIC_STORAGE_ACCOUNT_NAME")
    AZURE_STATIC_ACCOUNT_KEY = os.environ.get("AZURE_STATIC_STORAGE_ACCOUNT_KEY")
    AZURE_STATIC_CONTAINER = os.environ.get(
        "AZURE_STATIC_STORAGE_CONTAINER", "kadhaishortsstatic"
    )
    STATIC_URL = f"https://{AZURE_STATIC_ACCOUNT_NAME}.blob.core.windows.net/{AZURE_STATIC_CONTAINER}/"
else:
    STATICFILES_STORAGE = "whitenoise.storage.CompressedManifestStaticFilesStorage"

# Media Files - Configure for Azure Blob Storage in production
if "AZURE_STORAGE_ACCOUNT_NAME" in os.environ:
    # Azure Blob Storage configuration
    AZURE_ACCOUNT_NAME = os.environ.get("AZURE_STORAGE_ACCOUNT_NAME")
    AZURE_ACCOUNT_KEY = os.environ.get("AZURE_STORAGE_ACCOUNT_KEY")
    AZURE_CONTAINER = os.environ.get("AZURE_STORAGE_CONTAINER", "kadhaishortsmedia")

    if not all([AZURE_ACCOUNT_NAME, AZURE_ACCOUNT_KEY]):
        raise ValueError(
            "Azure Blob Storage configuration is incomplete. "
            "AZURE_STORAGE_ACCOUNT_NAME and AZURE_STORAGE_ACCOUNT_KEY are required."
        )

    AZURE_CUSTOM_DOMAIN = f"{AZURE_ACCOUNT_NAME}.blob.core.windows.net"
    MEDIA_URL = f"https://{AZURE_CUSTOM_DOMAIN}/{AZURE_CONTAINER}/"

    # Django 5.x STORAGES setting
    STORAGES = {
        "default": {
            "BACKEND": "core.custom_storages.MediaStorage",
        },
        "staticfiles": {
            "BACKEND": (
                "core.custom_storages.StaticStorage"
                if "AZURE_STATIC_STORAGE_ACCOUNT_NAME" in os.environ
                else "whitenoise.storage.CompressedManifestStaticFilesStorage"
            ),
        },
    }

    DEFAULT_FILE_STORAGE = "core.custom_storages.MediaStorage"

else:
    # Fallback to local storage
    MEDIA_URL = "/media/"
    MEDIA_ROOT = os.path.join(BASE_DIR, "media")

    logger = logging.getLogger(__name__)
    logger.warning(
        "Production environment detected but Azure Blob Storage not configured. "
        "This is not recommended for production deployments."
    )

# Logging Configuration for Azure
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "verbose": {
            "format": "{levelname} {asctime} {module} {process:d} {thread:d} {message}",
            "style": "{",
        },
        "simple": {
            "format": "{levelname} {message}",
            "style": "{",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "verbose",
        },
        "file": {
            "class": "logging.FileHandler",
            "filename": os.path.join(BASE_DIR, "logs", "django.log"),
            "formatter": "verbose",
        },
    },
    "root": {
        "handlers": ["console"],
        "level": "INFO",
    },
    "loggers": {
        "django": {
            "handlers": ["console", "file"],
            "level": "INFO",
            "propagate": False,
        },
        "contents": {
            "handlers": ["console", "file"],
            "level": "INFO",
            "propagate": False,
        },
        "user_management": {
            "handlers": ["console", "file"],
            "level": "INFO",
            "propagate": False,
        },
        "video_access": {
            "handlers": ["console", "file"],
            "level": "INFO",
            "propagate": False,
        },
        "video_security": {
            "handlers": ["console", "file"],
            "level": "INFO",
            "propagate": False,
        },
        "video_metadata": {
            "handlers": ["console", "file"],
            "level": "INFO",
            "propagate": False,
        },
        "StreamToken": {
            "handlers": ["console", "file"],
            "level": "INFO",
            "propagate": False,
        },
        "admin_dashboard": {
            "handlers": ["console", "file"],
            "level": "INFO",
            "propagate": False,
        },
    },
}

# Create logs directory if it doesn't exist
os.makedirs(os.path.join(BASE_DIR, "logs"), exist_ok=True)

# Cache Configuration for Azure Redis
if "AZURE_REDIS_CONNECTIONSTRING" in os.environ:
    CACHES = {
        "default": {
            "BACKEND": "django_redis.cache.RedisCache",
            "LOCATION": os.environ.get("AZURE_REDIS_CONNECTIONSTRING"),
            "OPTIONS": {
                "CLIENT_CLASS": "django_redis.client.DefaultClient",
                "CONNECTION_POOL_KWARGS": {"ssl_cert_reqs": None},
                "IGNORE_EXCEPTIONS": True,  # Fail gracefully if Redis is unavailable
            },
        }
    }
    # Use database sessions as fallback when Redis is unavailable
    SESSION_ENGINE = "django.contrib.sessions.backends.db"
    # SESSION_CACHE_ALIAS = "default"  # Only used with cache backend

# Email Configuration for Azure Communication Services
if os.environ.get("AZURE_COMMUNICATION_CONNECTIONSTRING"):
    EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    # Configure based on your Azure Communication Services setup
    EMAIL_HOST = os.environ.get("EMAIL_HOST")
    EMAIL_PORT = int(os.environ.get("EMAIL_PORT", 587))
    EMAIL_USE_TLS = True
    EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER")
    EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD")
    DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "noreply@yourdomain.com")

# Security Headers Middleware
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",  # For static files
    "django.contrib.sessions.middleware.SessionMiddleware",
    "corsheaders.middleware.CorsMiddleware",  # CORS for web support form - must be before CommonMiddleware
    "core.admin_locale_middleware.AdminDashboardLocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

# Performance Settings
CONN_MAX_AGE = 60  # Database connection pooling

# Azure Application Insights (if configured)
if os.environ.get("APPLICATIONINSIGHTS_CONNECTION_STRING"):
    try:
        # Safe to use INSTALLED_APPS here as it's imported from .settings
        INSTALLED_APPS = list(INSTALLED_APPS) + [  # noqa: F405
            "applicationinsights.django"
        ]
    except NameError:
        pass
    APPLICATION_INSIGHTS = {
        "ikey": os.environ.get("APPINSIGHTS_INSTRUMENTATIONKEY"),
        "connection_string": os.environ.get("APPLICATIONINSIGHTS_CONNECTION_STRING"),
    }

# CORS Settings for frontend and web support form
if "FRONTEND_URL" in os.environ:
    # Supports comma-separated multiple origins
    # Example: "https://kadhaishorts.com,https://www.kadhaishorts.com"
    CORS_ALLOWED_ORIGINS = [
        url.strip() for url in os.environ.get("FRONTEND_URL").split(",")
    ]
    CORS_ALLOW_CREDENTIALS = True

# Environment-specific RevenueCat settings
REVENUECAT_API_KEY = os.environ.get("REVENUECAT_API_KEY")
REVENUECAT_PUBLIC_KEY = os.environ.get("REVENUECAT_PUBLIC_KEY")

# Webhook Security (Authorization Header)
REVENUECAT_AUTHORIZATION_SECRET = os.environ.get("REVENUECAT_AUTHORIZATION_SECRET")

if not all(
    [REVENUECAT_API_KEY, REVENUECAT_PUBLIC_KEY, REVENUECAT_AUTHORIZATION_SECRET]
):
    raise ValueError(
        "RevenueCat configuration is incomplete. Check environment variables: "
        "REVENUECAT_API_KEY, REVENUECAT_PUBLIC_KEY, REVENUECAT_AUTHORIZATION_SECRET"
    )

# Cloudflare Stream Configuration
CLOUDFLARE_ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID")
CLOUDFLARE_API_TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN")

if not all([CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN]):
    raise ValueError(
        "Cloudflare Stream configuration is incomplete. Check environment variables."
    )
# Security: Disable unnecessary features
ADMIN_ENABLED = os.environ.get("DJANGO_ADMIN_ENABLED", "False").lower() == "true"
if not ADMIN_ENABLED:
    # Remove admin from INSTALLED_APPS
    try:
        INSTALLED_APPS = [
            app for app in INSTALLED_APPS if app != "django.contrib.admin"
        ]
    except NameError:
        pass

MSG_CENTRAL_AUTH_TOKEN = os.environ.get("MSG_CENTRAL_AUTH_TOKEN")
if not MSG_CENTRAL_AUTH_TOKEN:
    raise ValueError(
        "Message Central configuration is incomplete. Check MSG_CENTRAL_AUTH_TOKEN environment variable."
    )
