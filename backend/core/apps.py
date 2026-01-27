from django.apps import AppConfig


class CoreConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "core"

    def ready(self):
        """Called when Django starts. Register JWT-aware audit signal handler and signals."""
        from core.audit_jwt_handler import register_jwt_patched_signal

        register_jwt_patched_signal()

        # Import signals to register them
        import core.signals  # noqa: F401
