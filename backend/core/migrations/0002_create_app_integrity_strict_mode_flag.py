# Data migration to create the app_integrity_strict_mode feature flag

from django.db import migrations


def create_app_integrity_flag(apps, schema_editor):
    """Create the app_integrity_strict_mode flag with safe defaults."""
    FeatureFlag = apps.get_model("core", "FeatureFlag")

    FeatureFlag.objects.get_or_create(
        key="app_integrity_strict_mode",
        defaults={
            "enabled": False,  # Disabled by default for safety
            "description": (
                "When enabled, requires valid app integrity verification for OTP login. "
                "Use 'demo_only' scope to test with demo users before rolling out globally."
            ),
            "scope": "demo_only",  # Safe default: only affects demo users
            "allow_posthog_override": True,
        },
    )


def remove_app_integrity_flag(apps, schema_editor):
    """Remove the flag on migration rollback."""
    FeatureFlag = apps.get_model("core", "FeatureFlag")
    FeatureFlag.objects.filter(key="app_integrity_strict_mode").delete()


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0001_featureflag"),
    ]

    operations = [
        migrations.RunPython(create_app_integrity_flag, remove_app_integrity_flag),
    ]
