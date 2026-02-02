"""
Integration tests for ConfigRule admin dashboard views.
"""

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from core.models import ConfigRule

User = get_user_model()


class ConfigRuleViewsTestCase(TestCase):
    """Test ConfigRule admin dashboard views."""

    def setUp(self):
        """Set up test data."""
        self.client = Client()

        # Create super admin user (using is_superuser for simplicity)
        self.super_admin = User.objects.create_superuser(
            username="+919999999999",
            phone_number="+919999999999",
            password="testpass123",
            full_name="Super Admin",
        )

        # Create regular user (no admin access)
        self.regular_user = User.objects.create_user(
            username="+918888888888",
            phone_number="+918888888888",
            password="testpass123",
            full_name="Regular User",
        )

        # Create test config rule
        self.test_config = ConfigRule.objects.create(
            key="test_config_key",
            value="100",
            value_type=ConfigRule.TYPE_INTEGER,
            scope=ConfigRule.SCOPE_GLOBAL,
            description="Test config for integration tests",
            category="test_category",
        )

    def tearDown(self):
        """Clean up test data."""
        self.test_config.delete()

    def test_config_rule_list_requires_super_admin(self):
        """Test that config rule list requires super admin access."""
        # Not logged in - should redirect to login
        response = self.client.get(reverse("admin_dashboard:config_rule_list"))
        self.assertEqual(response.status_code, 302)

    def test_config_rule_list_denies_regular_user(self):
        """Test that regular users cannot access config rule list."""
        self.client.login(username="+918888888888", password="testpass123")
        response = self.client.get(reverse("admin_dashboard:config_rule_list"))
        # Should redirect or return 403
        self.assertIn(response.status_code, [302, 403])

    def test_config_rule_list_allows_super_admin(self):
        """Test that super admin can access config rule list."""
        self.client.login(username="+919999999999", password="testpass123")
        response = self.client.get(reverse("admin_dashboard:config_rule_list"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "test_config_key")

    def test_config_rule_list_filter_by_category(self):
        """Test filtering config rules by category."""
        self.client.login(username="+919999999999", password="testpass123")
        response = self.client.get(
            reverse("admin_dashboard:config_rule_list"),
            {"category": "test_category"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "test_config_key")

    def test_config_rule_create_page_loads(self):
        """Test that config rule create page loads for super admin."""
        self.client.login(username="+919999999999", password="testpass123")
        response = self.client.get(reverse("admin_dashboard:config_rule_create"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Create Config Rule")

    def test_config_rule_create_success(self):
        """Test creating a new config rule."""
        self.client.login(username="+919999999999", password="testpass123")
        response = self.client.post(
            reverse("admin_dashboard:config_rule_create"),
            {
                "key": "new_test_config",
                "value": "true",
                "value_type": ConfigRule.TYPE_BOOLEAN,
                "scope": ConfigRule.SCOPE_GLOBAL,
                "description": "New test config",
                "category": "test",
            },
        )
        # Should redirect to list on success
        self.assertEqual(response.status_code, 302)
        self.assertTrue(ConfigRule.objects.filter(key="new_test_config").exists())

        # Clean up
        ConfigRule.objects.filter(key="new_test_config").delete()

    def test_config_rule_create_duplicate_key_fails(self):
        """Test that creating config with duplicate key fails."""
        self.client.login(username="+919999999999", password="testpass123")
        response = self.client.post(
            reverse("admin_dashboard:config_rule_create"),
            {
                "key": "test_config_key",  # Already exists
                "value": "200",
                "value_type": ConfigRule.TYPE_INTEGER,
                "scope": ConfigRule.SCOPE_GLOBAL,
            },
        )
        # Should stay on form with error
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "already exists")

    def test_config_rule_create_invalid_key_format(self):
        """Test that invalid key format is rejected."""
        self.client.login(username="+919999999999", password="testpass123")
        response = self.client.post(
            reverse("admin_dashboard:config_rule_create"),
            {
                "key": "Invalid-Key!",  # Invalid format
                "value": "100",
                "value_type": ConfigRule.TYPE_INTEGER,
                "scope": ConfigRule.SCOPE_GLOBAL,
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "lowercase")

    def test_config_rule_create_invalid_value_type(self):
        """Test that invalid value for type is rejected."""
        self.client.login(username="+919999999999", password="testpass123")
        response = self.client.post(
            reverse("admin_dashboard:config_rule_create"),
            {
                "key": "invalid_value_config",
                "value": "not_a_number",
                "value_type": ConfigRule.TYPE_INTEGER,
                "scope": ConfigRule.SCOPE_GLOBAL,
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Invalid")

    def test_config_rule_edit_page_loads(self):
        """Test that config rule edit page loads."""
        self.client.login(username="+919999999999", password="testpass123")
        response = self.client.get(
            reverse("admin_dashboard:config_rule_edit", args=[self.test_config.id])
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "test_config_key")

    def test_config_rule_edit_success(self):
        """Test editing a config rule."""
        self.client.login(username="+919999999999", password="testpass123")
        response = self.client.post(
            reverse("admin_dashboard:config_rule_edit", args=[self.test_config.id]),
            {
                "value": "200",
                "value_type": ConfigRule.TYPE_INTEGER,
                "scope": ConfigRule.SCOPE_GLOBAL,
                "description": "Updated description",
                "category": "test_category",
            },
        )
        self.assertEqual(response.status_code, 302)

        # Verify update
        self.test_config.refresh_from_db()
        self.assertEqual(self.test_config.value, "200")
        self.assertEqual(self.test_config.description, "Updated description")

    def test_config_rule_delete_success(self):
        """Test deleting a config rule."""
        self.client.login(username="+919999999999", password="testpass123")

        # Create a config to delete
        config_to_delete = ConfigRule.objects.create(
            key="config_to_delete",
            value="test",
            value_type=ConfigRule.TYPE_STRING,
        )

        response = self.client.post(
            reverse("admin_dashboard:config_rule_delete", args=[config_to_delete.id])
        )
        self.assertEqual(response.status_code, 302)
        self.assertFalse(ConfigRule.objects.filter(key="config_to_delete").exists())


class ConfigRuleModelMethodsTestCase(TestCase):
    """Test ConfigRule model methods."""

    def test_get_typed_value_integer(self):
        """Test getting typed value for integer."""
        config = ConfigRule.objects.create(
            key="int_test",
            value="42",
            value_type=ConfigRule.TYPE_INTEGER,
        )
        self.assertEqual(config.get_typed_value(), 42)
        config.delete()

    def test_get_typed_value_float(self):
        """Test getting typed value for float."""
        config = ConfigRule.objects.create(
            key="float_test",
            value="3.14159",
            value_type=ConfigRule.TYPE_FLOAT,
        )
        self.assertAlmostEqual(config.get_typed_value(), 3.14159)
        config.delete()

    def test_get_typed_value_boolean_variations(self):
        """Test getting typed value for various boolean inputs."""
        test_cases = [
            ("true", True),
            ("false", False),
            ("1", True),
            ("0", False),
            ("yes", True),
            ("no", False),
            ("on", True),
            ("off", False),
            ("TRUE", True),
            ("FALSE", False),
        ]

        for value, expected in test_cases:
            config = ConfigRule.objects.create(
                key=f"bool_test_{value}",
                value=value,
                value_type=ConfigRule.TYPE_BOOLEAN,
            )
            self.assertEqual(
                config.get_typed_value(),
                expected,
                f"Failed for value '{value}'",
            )
            config.delete()

    def test_get_typed_value_json(self):
        """Test getting typed value for JSON."""
        config = ConfigRule.objects.create(
            key="json_test",
            value='{"enabled": true, "count": 5}',
            value_type=ConfigRule.TYPE_JSON,
        )
        result = config.get_typed_value()
        self.assertEqual(result["enabled"], True)
        self.assertEqual(result["count"], 5)
        config.delete()

    def test_get_typed_value_json_array(self):
        """Test getting typed value for JSON array."""
        config = ConfigRule.objects.create(
            key="json_array_test",
            value='["a", "b", "c"]',
            value_type=ConfigRule.TYPE_JSON,
        )
        result = config.get_typed_value()
        self.assertEqual(result, ["a", "b", "c"])
        config.delete()

    def test_get_typed_value_invalid_returns_none(self):
        """Test that invalid values return None."""
        config = ConfigRule.objects.create(
            key="invalid_test",
            value="not_a_number",
            value_type=ConfigRule.TYPE_INTEGER,
        )
        self.assertIsNone(config.get_typed_value())
        config.delete()

    def test_validate_value_all_types(self):
        """Test value validation for all types."""
        # Valid cases
        self.assertTrue(ConfigRule.validate_value("42", ConfigRule.TYPE_INTEGER)[0])
        self.assertTrue(ConfigRule.validate_value("3.14", ConfigRule.TYPE_FLOAT)[0])
        self.assertTrue(ConfigRule.validate_value("true", ConfigRule.TYPE_BOOLEAN)[0])
        self.assertTrue(
            ConfigRule.validate_value("any text", ConfigRule.TYPE_STRING)[0]
        )
        self.assertTrue(ConfigRule.validate_value("{}", ConfigRule.TYPE_JSON)[0])

        # Invalid cases
        self.assertFalse(ConfigRule.validate_value("abc", ConfigRule.TYPE_INTEGER)[0])
        self.assertFalse(ConfigRule.validate_value("abc", ConfigRule.TYPE_FLOAT)[0])
        self.assertFalse(ConfigRule.validate_value("maybe", ConfigRule.TYPE_BOOLEAN)[0])
        self.assertFalse(ConfigRule.validate_value("{invalid", ConfigRule.TYPE_JSON)[0])
