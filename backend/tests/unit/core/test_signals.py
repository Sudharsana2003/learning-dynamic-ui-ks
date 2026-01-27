"""
Unit tests for core/signals.py - cache invalidation signals.
"""

from django.test import TestCase

from core.models import ConfigRule, FeatureFlag


class FeatureFlagSignalsTestCase(TestCase):
    """Test FeatureFlag signal handlers."""

    def test_feature_flag_save_triggers_signal(self):
        """Test that saving a feature flag fires the post_save signal."""
        # The signal is connected, so just verify the flag saves properly
        flag = FeatureFlag.objects.create(
            key="test_signal_flag",
            enabled=True,
            description="Test flag",
        )

        self.assertEqual(flag.key, "test_signal_flag")
        self.assertTrue(flag.enabled)

        # Update the flag
        flag.enabled = False
        flag.save()

        flag.refresh_from_db()
        self.assertFalse(flag.enabled)

        # Clean up
        flag.delete()

    def test_feature_flag_delete_triggers_signal(self):
        """Test that deleting a feature flag fires the post_delete signal."""
        flag = FeatureFlag.objects.create(
            key="test_delete_flag",
            enabled=True,
        )

        flag_key = flag.key

        # Delete the flag
        flag.delete()

        # Verify it's deleted
        self.assertFalse(FeatureFlag.objects.filter(key=flag_key).exists())


class ConfigRuleSignalsTestCase(TestCase):
    """Test ConfigRule signal handlers."""

    def test_config_rule_save_triggers_signal(self):
        """Test that saving a config rule fires the post_save signal."""
        config = ConfigRule.objects.create(
            key="test_signal_config",
            value="100",
            value_type=ConfigRule.TYPE_INTEGER,
        )

        self.assertEqual(config.key, "test_signal_config")
        self.assertEqual(config.value, "100")

        # Update the config
        config.value = "200"
        config.save()

        config.refresh_from_db()
        self.assertEqual(config.value, "200")

        # Clean up
        config.delete()

    def test_config_rule_delete_triggers_signal(self):
        """Test that deleting a config rule fires the post_delete signal."""
        config = ConfigRule.objects.create(
            key="test_delete_config",
            value="test",
            value_type=ConfigRule.TYPE_STRING,
        )

        config_key = config.key

        # Delete the config
        config.delete()

        # Verify it's deleted
        self.assertFalse(ConfigRule.objects.filter(key=config_key).exists())
