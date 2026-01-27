"""
Unit tests for core/models.py.
"""

from django.test import TestCase

from core.models import ConfigRule, FeatureFlag


class FeatureFlagModelTestCase(TestCase):
    """Test FeatureFlag model."""

    def test_str_representation(self):
        """Test string representation."""
        flag = FeatureFlag.objects.create(
            key="test_str_flag",
            enabled=True,
            description="Test flag",
        )
        self.assertIn("test_str_flag", str(flag))
        flag.delete()

    def test_get_scope_display_short_global(self):
        """Test short scope display for global."""
        flag = FeatureFlag.objects.create(
            key="test_scope_global",
            enabled=True,
            scope=FeatureFlag.SCOPE_GLOBAL,
        )
        self.assertEqual(flag.get_scope_display_short(), "Global")
        flag.delete()

    def test_get_scope_display_short_demo_only(self):
        """Test short scope display for demo only."""
        flag = FeatureFlag.objects.create(
            key="test_scope_demo",
            enabled=True,
            scope=FeatureFlag.SCOPE_DEMO_ONLY,
        )
        self.assertEqual(flag.get_scope_display_short(), "Demo Only")
        flag.delete()

    def test_get_scope_display_short_non_demo(self):
        """Test short scope display for non demo."""
        flag = FeatureFlag.objects.create(
            key="test_scope_non_demo",
            enabled=True,
            scope=FeatureFlag.SCOPE_NON_DEMO,
        )
        self.assertEqual(flag.get_scope_display_short(), "Non-Demo")
        flag.delete()

    def test_default_values(self):
        """Test default values are set correctly."""
        flag = FeatureFlag.objects.create(
            key="test_defaults",
        )
        self.assertFalse(flag.enabled)
        self.assertEqual(flag.scope, FeatureFlag.SCOPE_GLOBAL)
        self.assertTrue(flag.allow_posthog_override)
        flag.delete()

    def test_ordering(self):
        """Test flags are ordered by key."""
        flag_b = FeatureFlag.objects.create(key="b_flag", enabled=True)
        flag_a = FeatureFlag.objects.create(key="a_flag", enabled=True)
        flag_c = FeatureFlag.objects.create(key="c_flag", enabled=True)

        flags = list(FeatureFlag.objects.filter(key__in=["a_flag", "b_flag", "c_flag"]))
        self.assertEqual(flags[0].key, "a_flag")
        self.assertEqual(flags[1].key, "b_flag")
        self.assertEqual(flags[2].key, "c_flag")

        flag_a.delete()
        flag_b.delete()
        flag_c.delete()


class ConfigRuleModelTestCase(TestCase):
    """Test ConfigRule model."""

    def test_str_representation(self):
        """Test string representation."""
        config = ConfigRule.objects.create(
            key="test_str_config",
            value="100",
            value_type=ConfigRule.TYPE_INTEGER,
        )
        self.assertEqual(str(config), "test_str_config (integer)")
        config.delete()

    def test_get_scope_display_short_global(self):
        """Test short scope display for global."""
        config = ConfigRule.objects.create(
            key="test_scope_global",
            value="1",
            value_type=ConfigRule.TYPE_INTEGER,
            scope=ConfigRule.SCOPE_GLOBAL,
        )
        self.assertEqual(config.get_scope_display_short(), "Global")
        config.delete()

    def test_get_scope_display_short_demo_only(self):
        """Test short scope display for demo only."""
        config = ConfigRule.objects.create(
            key="test_scope_demo",
            value="1",
            value_type=ConfigRule.TYPE_INTEGER,
            scope=ConfigRule.SCOPE_DEMO_ONLY,
        )
        self.assertEqual(config.get_scope_display_short(), "Demo Only")
        config.delete()

    def test_get_scope_display_short_non_demo(self):
        """Test short scope display for non demo."""
        config = ConfigRule.objects.create(
            key="test_scope_non_demo",
            value="1",
            value_type=ConfigRule.TYPE_INTEGER,
            scope=ConfigRule.SCOPE_NON_DEMO,
        )
        self.assertEqual(config.get_scope_display_short(), "Non-Demo")
        config.delete()

    def test_default_scope(self):
        """Test default scope is global."""
        config = ConfigRule.objects.create(
            key="test_default_scope",
            value="test",
            value_type=ConfigRule.TYPE_STRING,
        )
        self.assertEqual(config.scope, ConfigRule.SCOPE_GLOBAL)
        config.delete()

    def test_ordering_by_category_then_key(self):
        """Test configs are ordered by category then key."""
        config_b_cat1 = ConfigRule.objects.create(
            key="b_config",
            value="1",
            value_type=ConfigRule.TYPE_INTEGER,
            category="cat1",
        )
        config_a_cat2 = ConfigRule.objects.create(
            key="a_config",
            value="1",
            value_type=ConfigRule.TYPE_INTEGER,
            category="cat2",
        )
        config_a_cat1 = ConfigRule.objects.create(
            key="a_config_cat1",
            value="1",
            value_type=ConfigRule.TYPE_INTEGER,
            category="cat1",
        )

        configs = list(
            ConfigRule.objects.filter(key__in=["a_config", "b_config", "a_config_cat1"])
        )
        # Should be: cat1/a_config_cat1, cat1/b_config, cat2/a_config
        self.assertEqual(configs[0].key, "a_config_cat1")
        self.assertEqual(configs[1].key, "b_config")
        self.assertEqual(configs[2].key, "a_config")

        config_a_cat1.delete()
        config_a_cat2.delete()
        config_b_cat1.delete()

    def test_get_typed_value_invalid_integer(self):
        """Test invalid integer returns None."""
        config = ConfigRule.objects.create(
            key="invalid_int",
            value="not_an_int",
            value_type=ConfigRule.TYPE_INTEGER,
        )
        self.assertIsNone(config.get_typed_value())
        config.delete()

    def test_get_typed_value_invalid_float(self):
        """Test invalid float returns None."""
        config = ConfigRule.objects.create(
            key="invalid_float",
            value="not_a_float",
            value_type=ConfigRule.TYPE_FLOAT,
        )
        self.assertIsNone(config.get_typed_value())
        config.delete()

    def test_get_typed_value_invalid_json(self):
        """Test invalid JSON returns None."""
        config = ConfigRule.objects.create(
            key="invalid_json",
            value="{invalid json",
            value_type=ConfigRule.TYPE_JSON,
        )
        self.assertIsNone(config.get_typed_value())
        config.delete()

    def test_get_typed_value_unknown_type(self):
        """Test unknown type returns raw value."""
        config = ConfigRule.objects.create(
            key="unknown_type",
            value="some_value",
            value_type="unknown",
        )
        self.assertEqual(config.get_typed_value(), "some_value")
        config.delete()

    def test_validate_value_negative_integer(self):
        """Test validating negative integers."""
        is_valid, _ = ConfigRule.validate_value("-42", ConfigRule.TYPE_INTEGER)
        self.assertTrue(is_valid)

    def test_validate_value_negative_float(self):
        """Test validating negative floats."""
        is_valid, _ = ConfigRule.validate_value("-3.14", ConfigRule.TYPE_FLOAT)
        self.assertTrue(is_valid)

    def test_validate_value_empty_json_array(self):
        """Test validating empty JSON array."""
        is_valid, _ = ConfigRule.validate_value("[]", ConfigRule.TYPE_JSON)
        self.assertTrue(is_valid)

    def test_validate_value_complex_json(self):
        """Test validating complex JSON."""
        complex_json = '{"nested": {"array": [1, 2, 3], "bool": true}}'
        is_valid, _ = ConfigRule.validate_value(complex_json, ConfigRule.TYPE_JSON)
        self.assertTrue(is_valid)
