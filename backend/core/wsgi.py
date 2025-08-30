"""
WSGI config for core project.

It exposes the WSGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/5.2/howto/deployment/wsgi/
"""

import os

from django.core.wsgi import get_wsgi_application
from sentry_sdk.integrations.django import DjangoIntegration
from sentry_sdk.integrations.logging import LoggingIntegration
import sentry_sdk

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.auto_settings")

sentry_sdk.init(
    dsn=os.environ.get(
        "SENTRY_DSN",
        "https://e60315f8bc28a5496f224859c09d5bcf@o4508449362411521.ingest.de.sentry.io/4509921481457744",
    ),
    traces_sample_rate=1.0, 
    send_default_pii=True, 
    environment=os.environ.get("DJANGO_ENVIRONMENT", "development").lower(),
    integrations=[
        DjangoIntegration(),
        LoggingIntegration(
            level=None,            # capture all logs as breadcrumbs
            event_level="ERROR",   # only send ERROR-level logs as events
        )
    ],
)

application = get_wsgi_application()
