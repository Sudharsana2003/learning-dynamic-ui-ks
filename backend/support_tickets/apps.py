from django.apps import AppConfig


class SupportTicketsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "support_tickets"
    verbose_name = "Support Tickets"

    def ready(self):
        """Import translation module to register models with modeltranslation."""
        import support_tickets.translation  # noqa: F401
