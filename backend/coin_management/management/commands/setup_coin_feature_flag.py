"""
Management command to initialize the enable_coin_system feature flag.

Usage:
    python manage.py setup_coin_feature_flag
"""

from django.core.management.base import BaseCommand

from core.models import FeatureFlag


class Command(BaseCommand):
    help = "Initialize enable_coin_system feature flag"

    def handle(self, *args, **options):
        """Create or verify the coin system feature flag."""
        flag, created = FeatureFlag.objects.get_or_create(
            key="enable_coin_system",
            defaults={
                "enabled": True,  # Default ON for backward compatibility
                "scope": "global",
                "description": (
                    "Enable coin-based episode unlocking and purchases. "
                    "When disabled, uses subscription-only model."
                ),
                "allow_posthog_override": False,  # Prevent per-user overrides
            },
        )

        if created:
            self.stdout.write(
                self.style.SUCCESS(
                    f"✅ Created feature flag: enable_coin_system (enabled={flag.enabled})"
                )
            )
        else:
            self.stdout.write(
                self.style.SUCCESS(
                    f"✓ Feature flag already exists: enable_coin_system (enabled={flag.enabled})"
                )
            )

        # Display current flag status
        self.stdout.write("\nCurrent configuration:")
        self.stdout.write(f"  Key: {flag.key}")
        self.stdout.write(f"  Enabled: {flag.enabled}")
        self.stdout.write(f"  Scope: {flag.scope}")
        self.stdout.write(f"  Description: {flag.description}")
