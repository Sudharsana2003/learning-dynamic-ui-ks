# Generated migration for FeatureFlag model

from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="FeatureFlag",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                (
                    "key",
                    models.CharField(
                        db_index=True,
                        help_text="Unique identifier for the flag (e.g., 'app_integrity_strict_mode')",
                        max_length=100,
                        unique=True,
                    ),
                ),
                (
                    "enabled",
                    models.BooleanField(
                        default=False, help_text="Whether the feature is enabled"
                    ),
                ),
                (
                    "description",
                    models.TextField(
                        blank=True, help_text="Description of what this flag controls"
                    ),
                ),
                (
                    "scope",
                    models.CharField(
                        choices=[
                            ("global", "Global - All users"),
                            ("demo_only", "Demo only - Demo phone users"),
                            ("non_demo", "Non-demo - All except demo users"),
                        ],
                        default="global",
                        help_text="Which users this flag applies to",
                        max_length=20,
                    ),
                ),
                (
                    "allow_posthog_override",
                    models.BooleanField(
                        default=True,
                        help_text="Allow PostHog feature flags to override this value per-user",
                    ),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={
                "verbose_name": "Feature Flag",
                "verbose_name_plural": "Feature Flags",
                "ordering": ["key"],
            },
        ),
    ]
