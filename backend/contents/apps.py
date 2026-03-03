from django.apps import AppConfig


class ContentsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "contents"

    def ready(self):
        """Import translation module to register models with modeltranslation.

        This runs after all models are loaded, which is the correct time
        for modeltranslation registration.
        """
        # Import translation to register models
        # This must be a string import to avoid circular dependencies
        import contents.signals  # noqa: F401
        import contents.translation  # noqa: F401
