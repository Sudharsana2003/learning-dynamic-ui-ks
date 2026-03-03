from django.apps import AppConfig


class UserManagementConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "user_management"

    def ready(self):
        """Import signals when the app is ready"""
        import user_management.signals  # noqa: F401
