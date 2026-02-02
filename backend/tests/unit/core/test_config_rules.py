"""
Unit tests for the config_rules service layer.
"""

from unittest.mock import MagicMock, patch

from django.test import TestCase, override_settings

from core.config_rules import (
    _is_demo_user,
    get_all_config_rules,
    get_config_categories,
    get_config_rule_stats,
    get_config_value,
    invalidate_config_rule_cache,
)
from core.models import ConfigRule


class ConfigRuleModelTest(TestCase):
    """Tests for the ConfigRule model."""

    def test_create_integer_config(self):
        """Test creating an integer config rule."""
        config = ConfigRule.objects.create(
            key="test_integer",
            value="42",
            value_type=ConfigRule.TYPE_INTEGER,
            description="Test integer config",
        )
        self.assertEqual(config.get_typed_value(), 42)

    def test_create_float_config(self):
        """Test creating a float config rule."""
        config = ConfigRule.objects.create(
            key="test_float",
            value="3.14",
            value_type=ConfigRule.TYPE_FLOAT,
            description="Test float config",
        )
        self.assertAlmostEqual(config.get_typed_value(), 3.14)

    def test_create_boolean_config_true(self):
        """Test creating a boolean config rule with true value."""
        config = ConfigRule.objects.create(
            key="test_bool_true",
            value="true",
            value_type=ConfigRule.TYPE_BOOLEAN,
        )
        self.assertTrue(config.get_typed_value())

    def test_create_boolean_config_false(self):
        """Test creating a boolean config rule with false value."""
        config = ConfigRule.objects.create(
            key="test_bool_false",
            value="false",
            value_type=ConfigRule.TYPE_BOOLEAN,
        )
        self.assertFalse(config.get_typed_value())

    def test_create_boolean_config_yes(self):
        """Test creating a boolean config rule with 'yes' value."""
        config = ConfigRule.objects.create(
            key="test_bool_yes",
            value="yes",
            value_type=ConfigRule.TYPE_BOOLEAN,
        )
        self.assertTrue(config.get_typed_value())

    def test_create_string_config(self):
        """Test creating a string config rule."""
        config = ConfigRule.objects.create(
            key="test_string",
            value="hello world",
            value_type=ConfigRule.TYPE_STRING,
        )
        self.assertEqual(config.get_typed_value(), "hello world")

    def test_create_json_config(self):
        """Test creating a JSON config rule."""
        config = ConfigRule.objects.create(
            key="test_json",
            value='{"key": "value", "number": 123}',
            value_type=ConfigRule.TYPE_JSON,
        )
        result = config.get_typed_value()
        self.assertEqual(result["key"], "value")
        self.assertEqual(result["number"], 123)

    def test_validate_value_integer_valid(self):
        """Test validating a valid integer value."""
        is_valid, error = ConfigRule.validate_value("42", ConfigRule.TYPE_INTEGER)
        self.assertTrue(is_valid)
        self.assertEqual(error, "")

    def test_validate_value_integer_invalid(self):
        """Test validating an invalid integer value."""
        is_valid, error = ConfigRule.validate_value(
            "not_a_number", ConfigRule.TYPE_INTEGER
        )
        self.assertFalse(is_valid)
        self.assertIn("Invalid integer", error)

    def test_validate_value_float_valid(self):
        """Test validating a valid float value."""
        is_valid, error = ConfigRule.validate_value("3.14", ConfigRule.TYPE_FLOAT)
        self.assertTrue(is_valid)

    def test_validate_value_boolean_valid(self):
        """Test validating valid boolean values."""
        for value in ["true", "false", "1", "0", "yes", "no", "on", "off"]:
            is_valid, error = ConfigRule.validate_value(value, ConfigRule.TYPE_BOOLEAN)
            self.assertTrue(is_valid, f"Expected '{value}' to be valid")

    def test_validate_value_boolean_invalid(self):
        """Test validating an invalid boolean value."""
        is_valid, error = ConfigRule.validate_value("maybe", ConfigRule.TYPE_BOOLEAN)
        self.assertFalse(is_valid)

    def test_validate_value_json_valid(self):
        """Test validating valid JSON."""
        is_valid, error = ConfigRule.validate_value(
            '{"key": "value"}', ConfigRule.TYPE_JSON
        )
        self.assertTrue(is_valid)

    def test_validate_value_json_invalid(self):
        """Test validating invalid JSON."""
        is_valid, error = ConfigRule.validate_value("not json", ConfigRule.TYPE_JSON)
        self.assertFalse(is_valid)
        self.assertIn("json", error.lower())

    def test_str_representation(self):
        """Test string representation of ConfigRule."""
        config = ConfigRule.objects.create(
            key="test_str",
            value="42",
            value_type=ConfigRule.TYPE_INTEGER,
        )
        self.assertEqual(str(config), "test_str (integer)")

    def test_get_scope_display_short(self):
        """Test short scope display."""
        config = ConfigRule.objects.create(
            key="test_scope",
            value="1",
            value_type=ConfigRule.TYPE_INTEGER,
            scope=ConfigRule.SCOPE_GLOBAL,
        )
        self.assertEqual(config.get_scope_display_short(), "Global")

        config.scope = ConfigRule.SCOPE_DEMO_ONLY
        self.assertEqual(config.get_scope_display_short(), "Demo Only")

        config.scope = ConfigRule.SCOPE_NON_DEMO
        self.assertEqual(config.get_scope_display_short(), "Non-Demo")


class GetConfigValueTest(TestCase):
    """Tests for get_config_value function."""

    def setUp(self):
        """Create test config rules."""
        # Clear cache before each test
        from django.core.cache import cache

        cache.clear()

        self.global_config = ConfigRule.objects.create(
            key="test_global_threshold",
            value="5",
            value_type=ConfigRule.TYPE_INTEGER,
            scope=ConfigRule.SCOPE_GLOBAL,
        )
        self.demo_config = ConfigRule.objects.create(
            key="test_demo_only_config",
            value="demo_value",
            value_type=ConfigRule.TYPE_STRING,
            scope=ConfigRule.SCOPE_DEMO_ONLY,
        )
        self.non_demo_config = ConfigRule.objects.create(
            key="test_non_demo_config",
            value="true",
            value_type=ConfigRule.TYPE_BOOLEAN,
            scope=ConfigRule.SCOPE_NON_DEMO,
        )

    def tearDown(self):
        """Clean up test config rules."""
        self.global_config.delete()
        self.demo_config.delete()
        self.non_demo_config.delete()

    def test_get_global_config_no_user(self):
        """Test getting global config without user."""
        value = get_config_value("test_global_threshold")
        self.assertEqual(value, 5)

    def test_get_global_config_with_user(self):
        """Test getting global config with user."""
        mock_user = MagicMock()
        mock_user.id = 1
        value = get_config_value("test_global_threshold", user=mock_user)
        self.assertEqual(value, 5)

    def test_get_nonexistent_config_returns_default(self):
        """Test getting nonexistent config returns default."""
        value = get_config_value("nonexistent_key", default=100)
        self.assertEqual(value, 100)

    def test_get_nonexistent_config_returns_none(self):
        """Test getting nonexistent config returns None when no default."""
        value = get_config_value("nonexistent_key")
        self.assertIsNone(value)

    @override_settings(DEMO_PHONE_NUMBER="+1234567890")
    def test_demo_only_config_for_demo_user(self):
        """Test demo-only config is returned for demo user."""
        mock_user = MagicMock()
        mock_user.id = 1
        mock_user.phone_number = "+1234567890"

        value = get_config_value("test_demo_only_config", user=mock_user)
        self.assertEqual(value, "demo_value")

    @override_settings(DEMO_PHONE_NUMBER="+1234567890")
    def test_demo_only_config_for_non_demo_user(self):
        """Test demo-only config is not returned for non-demo user."""
        mock_user = MagicMock()
        mock_user.id = 1
        mock_user.phone_number = "+9876543210"

        value = get_config_value(
            "test_demo_only_config", user=mock_user, default="fallback"
        )
        self.assertEqual(value, "fallback")

    @override_settings(DEMO_PHONE_NUMBER="+1234567890")
    def test_non_demo_config_for_non_demo_user(self):
        """Test non-demo config is returned for non-demo user."""
        mock_user = MagicMock()
        mock_user.id = 1
        mock_user.phone_number = "+9876543210"

        value = get_config_value("test_non_demo_config", user=mock_user)
        self.assertTrue(value)

    @override_settings(DEMO_PHONE_NUMBER="+1234567890")
    def test_non_demo_config_for_demo_user(self):
        """Test non-demo config is not returned for demo user."""
        mock_user = MagicMock()
        mock_user.id = 1
        mock_user.phone_number = "+1234567890"

        value = get_config_value("test_non_demo_config", user=mock_user, default=False)
        self.assertFalse(value)


class IsDemoUserTest(TestCase):
    """Tests for _is_demo_user helper function."""

    def test_no_user_returns_false(self):
        """Test that None user returns False."""
        self.assertFalse(_is_demo_user(None))

    def test_user_without_phone_returns_false(self):
        """Test that user without phone_number returns False."""
        mock_user = MagicMock(spec=[])
        self.assertFalse(_is_demo_user(mock_user))

    @override_settings(DEMO_PHONE_NUMBER=None)
    def test_no_demo_phone_setting_returns_false(self):
        """Test that missing DEMO_PHONE_NUMBER setting returns False."""
        mock_user = MagicMock()
        mock_user.phone_number = "+1234567890"
        self.assertFalse(_is_demo_user(mock_user))

    @override_settings(DEMO_PHONE_NUMBER="+1234567890")
    def test_matching_phone_returns_true(self):
        """Test that matching phone number returns True."""
        mock_user = MagicMock()
        mock_user.phone_number = "+1234567890"
        self.assertTrue(_is_demo_user(mock_user))

    @override_settings(DEMO_PHONE_NUMBER="+1234567890")
    def test_non_matching_phone_returns_false(self):
        """Test that non-matching phone number returns False."""
        mock_user = MagicMock()
        mock_user.phone_number = "+9876543210"
        self.assertFalse(_is_demo_user(mock_user))


class ConfigRuleStatsTest(TestCase):
    """Tests for config rule statistics functions."""

    def setUp(self):
        """Create test config rules."""
        # Count existing configs from seed data
        self.initial_count = ConfigRule.objects.count()
        self.initial_categories = set(
            ConfigRule.objects.values_list("category", flat=True).distinct()
        )

        self.config1 = ConfigRule.objects.create(
            key="stats_test_int_config",
            value="1",
            value_type=ConfigRule.TYPE_INTEGER,
            category="stats_test_app_integrity",
        )
        self.config2 = ConfigRule.objects.create(
            key="stats_test_bool_config",
            value="true",
            value_type=ConfigRule.TYPE_BOOLEAN,
            category="stats_test_app_integrity",
        )
        self.config3 = ConfigRule.objects.create(
            key="stats_test_string_config",
            value="test",
            value_type=ConfigRule.TYPE_STRING,
            category="stats_test_performance",
        )

    def tearDown(self):
        """Clean up test config rules."""
        self.config1.delete()
        self.config2.delete()
        self.config3.delete()

    def test_get_config_rule_stats(self):
        """Test getting config rule statistics."""
        stats = get_config_rule_stats()

        # Total should be initial + 3 new configs
        self.assertEqual(stats["total"], self.initial_count + 3)
        # Our test categories should be in the list
        self.assertIn("stats_test_app_integrity", stats["categories"])
        self.assertIn("stats_test_performance", stats["categories"])

    def test_get_all_config_rules(self):
        """Test getting all config rules."""
        configs = get_all_config_rules()
        self.assertEqual(configs.count(), self.initial_count + 3)

    def test_get_all_config_rules_filtered(self):
        """Test getting config rules filtered by category."""
        configs = get_all_config_rules(category="stats_test_app_integrity")
        self.assertEqual(configs.count(), 2)

    def test_get_config_categories(self):
        """Test getting distinct categories."""
        categories = get_config_categories()
        # Our test categories should be in the list
        self.assertIn("stats_test_app_integrity", categories)
        self.assertIn("stats_test_performance", categories)


class CacheInvalidationTest(TestCase):
    """Tests for cache invalidation."""

    @patch("core.config_rules.cache")
    def test_invalidate_config_rule_cache(self, mock_cache):
        """Test that cache invalidation increments version."""
        mock_cache.get.return_value = 5

        invalidate_config_rule_cache("test_key")

        mock_cache.get.assert_called_once_with("config_rule_version:test_key", 0)
        mock_cache.set.assert_called_once()
        # Check that new version is 6
        call_args = mock_cache.set.call_args
        self.assertEqual(call_args[0][1], 6)
