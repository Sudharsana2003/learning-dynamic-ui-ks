# Data migration to seed initial app integrity config rules

from django.db import migrations


def seed_app_integrity_configs(apps, schema_editor):
    """Create initial app integrity configuration rules."""
    ConfigRule = apps.get_model("core", "ConfigRule")

    configs = [
        {
            "key": "app_integrity_risk_high_threshold",
            "value": "3",
            "value_type": "integer",
            "scope": "global",
            "category": "app_integrity",
            "description": "Minimum number of failed checks to classify as high risk",
        },
        {
            "key": "app_integrity_risk_medium_threshold",
            "value": "2",
            "value_type": "integer",
            "scope": "global",
            "category": "app_integrity",
            "description": "Minimum number of failed checks to classify as medium risk",
        },
        {
            "key": "app_integrity_binary_check_min",
            "value": "2",
            "value_type": "integer",
            "scope": "global",
            "category": "app_integrity",
            "description": "Minimum number of binary checks that must pass",
        },
        {
            "key": "app_integrity_block_high_risk",
            "value": "true",
            "value_type": "boolean",
            "scope": "global",
            "category": "app_integrity",
            "description": "Block authentication attempts classified as high risk",
        },
        {
            "key": "app_integrity_dev_mode_enabled",
            "value": "false",
            "value_type": "boolean",
            "scope": "global",
            "category": "app_integrity",
            "description": "Enable development mode bypass for app integrity checks",
        },
    ]

    for config_data in configs:
        ConfigRule.objects.get_or_create(
            key=config_data["key"],
            defaults=config_data,
        )


def reverse_seed(apps, schema_editor):
    """Remove seeded config rules."""
    ConfigRule = apps.get_model("core", "ConfigRule")

    keys_to_delete = [
        "app_integrity_risk_high_threshold",
        "app_integrity_risk_medium_threshold",
        "app_integrity_binary_check_min",
        "app_integrity_block_high_risk",
        "app_integrity_dev_mode_enabled",
    ]

    ConfigRule.objects.filter(key__in=keys_to_delete).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0003_configrule"),
    ]

    operations = [
        migrations.RunPython(seed_app_integrity_configs, reverse_seed),
    ]
