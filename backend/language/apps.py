from django.apps import AppConfig


class LanguageConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "language"


class AppConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "language"

    def ready(self):
        from django.db.models.signals import post_migrate
        from django.dispatch import receiver

        @receiver(post_migrate, sender=self)
        def ensure_languages(sender, **kwargs):
            from language.models import Language

            rows = [
                ("ta", "Tamil"),
                ("te", "Telugu"),
                ("kn", "Kannada"),
                ("ml", "Malayalam"),
                ("hi", "Hindi"),
                ("bn", "Bengali"),
            ]
            for code, name in rows:
                Language.objects.update_or_create(code=code, defaults={"name": name})
