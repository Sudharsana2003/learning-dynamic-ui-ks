import logging

from django.apps import AppConfig

logger = logging.getLogger(__name__)


class NotificationConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "notification"

    def ready(self):
        """
        Initialize Firebase Admin SDK when the Django app is ready.
        This runs once at startup and handles hot reloads gracefully.
        """
        try:
            from utils.firebase import initialize_firebase, is_firebase_initialized

            # Only initialize if not already done (prevents duplicate initialization on hot reload)
            if not is_firebase_initialized():
                initialize_firebase()
                logger.info(
                    "Firebase Admin SDK initialization completed in notification app"
                )
            else:
                logger.info("Firebase Admin SDK already initialized - skipping")

        except Exception as e:
            logger.error(f"Failed to initialize Firebase in notification app: {e}")
            # Don't raise exception to allow Django to start even if Firebase fails
