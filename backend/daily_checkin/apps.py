from django.apps import AppConfig


class DailyCheckinConfig(AppConfig):
    """App configuration for daily_checkin"""

    default_auto_field = "django.db.models.BigAutoField"
    name = "daily_checkin"
    verbose_name = "Daily Check-In System"

    def ready(self):
        """Initialize app when Django starts"""
        # Import signals if any (future use)
        pass
