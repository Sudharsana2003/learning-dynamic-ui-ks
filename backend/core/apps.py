import sys

from django.apps import AppConfig
from django.db.models.signals import post_migrate


class CoreConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "core"

    def ready(self):
        """Called when Django starts. Register JWT-aware audit signal handler and signals."""
        from core.audit_jwt_handler import register_jwt_patched_signal

        register_jwt_patched_signal()

        # Import signals to register them
        # Import cache invalidation signals
        import core.cache.signals  # noqa: F401
        import core.signals  # noqa: F401

        if "test" not in sys.argv and "migrate" in sys.argv:
            post_migrate.connect(self.seed_feature_flags_post_migrate, sender=self)

    def seed_feature_flags_post_migrate(self, **kwargs):
        """Seed feature flags after running migrations."""
        from core.utils import seed_feature_flags_from_fixtures

        seed_feature_flags_from_fixtures()
