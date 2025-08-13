from django.apps import AppConfig


class PaymentIntegrationConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'payment_integration'

    def ready(self):
        """Import signals when the app is ready"""
        try:
            from . import signals  # noqa: F401
        except ImportError:
            pass
