# Generated migration for ConfigRule model

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0002_create_app_integrity_strict_mode_flag"),
    ]

    operations = [
        migrations.CreateModel(
            name="ConfigRule",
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
                        help_text="Unique identifier for the config (e.g., 'app_integrity_risk_high_threshold')",
                        max_length=100,
                        unique=True,
                    ),
                ),
                (
                    "value",
                    models.TextField(
                        help_text="JSON-serialized value",
                    ),
                ),
                (
                    "value_type",
                    models.CharField(
                        choices=[
                            ("integer", "Integer"),
                            ("float", "Decimal"),
                            ("string", "String"),
                            ("json", "JSON"),
                            ("boolean", "Boolean"),
                        ],
                        help_text="Data type of the value",
                        max_length=20,
                    ),
                ),
                (
                    "scope",
                    models.CharField(
                        choices=[
                            ("global", "Global - All users"),
                            ("demo_only", "Demo only"),
                            ("non_demo", "Non-demo only"),
                        ],
                        default="global",
                        help_text="Which users this config applies to",
                        max_length=20,
                    ),
                ),
                (
                    "description",
                    models.TextField(
                        blank=True,
                        help_text="Description of what this config controls",
                    ),
                ),
                (
                    "category",
                    models.CharField(
                        blank=True,
                        db_index=True,
                        help_text="Category for grouping (e.g., 'app_integrity', 'performance')",
                        max_length=50,
                    ),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={
                "verbose_name": "Config Rule",
                "verbose_name_plural": "Config Rules",
                "ordering": ["category", "key"],
            },
        ),
    ]
