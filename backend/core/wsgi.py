"""
WSGI config for core project.

It exposes the WSGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/5.2/howto/deployment/wsgi/
"""

import os
import logging
import sentry_sdk
from sentry_sdk.integrations.django import DjangoIntegration
from sentry_sdk.integrations.logging import LoggingIntegration

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.auto_settings")

sentry_sdk.init(
    dsn=os.environ.get(
        "SENTRY_DSN",
        "https://e60315f8bc28a5496f224859c09d5bcf@o450844936241521.ingest.de.sentry.io/4509921481457744"
    ),
    environment=os.environ.get("DJANGO_ENVIRONMENT", "development").lower(),
    traces_sample_rate=1.0,
    send_default_pii=True,

    enable_logs=True,   

    integrations=[
        DjangoIntegration(),
        LoggingIntegration(
            level=logging.INFO,        # breadcrumbs
            event_level=logging.ERROR, # issues
        ),
    ],
)

application = get_wsgi_application()
