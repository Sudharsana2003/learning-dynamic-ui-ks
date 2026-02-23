"""
Integration tests for Feature Flags API endpoint.

Run with: python manage.py test tests.integration.api.test_feature_flags_api
"""

from rest_framework.test import APIClient

from django.test import TestCase

from core.models import FeatureFlag


class TestFeatureFlagsAPI(TestCase):
    """Test suite for /api/feature-flags/ endpoint."""

    def setUp(self):
        """Set up test client and create test data."""
        self.client = APIClient()

        # Create test feature flags
        FeatureFlag.objects.create(
            key="language_filtering",
            enabled=True,
            scope=FeatureFlag.SCOPE_GLOBAL,
            allow_posthog_override=False,
        )
        FeatureFlag.objects.create(
            key="ai_assistant",
            enabled=False,
            scope=FeatureFlag.SCOPE_DEMO_ONLY,
            allow_posthog_override=True,
        )
        FeatureFlag.objects.create(
            key="premium_features",
            enabled=True,
            scope=FeatureFlag.SCOPE_GLOBAL,
            allow_posthog_override=False,
        )

    def test_get_single_feature_flag(self):
        """Test fetching a single feature flag."""
        url = "/api/feature-flags/?features[]=language_filtering"
        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        data = response.json()

        self.assertIn("language_filtering", data)
        self.assertTrue(data["language_filtering"]["enabled"])
        self.assertEqual(data["language_filtering"]["scope"], "global")
        self.assertFalse(data["language_filtering"]["allow_posthog_override"])

    def test_get_multiple_feature_flags(self):
        """Test fetching multiple feature flags at once."""
        url = "/api/feature-flags/?features[]=language_filtering&features[]=ai_assistant&features[]=premium_features"
        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        data = response.json()

        self.assertEqual(len(data), 3)
        self.assertIn("language_filtering", data)
        self.assertIn("ai_assistant", data)
        self.assertIn("premium_features", data)

        # Verify each flag has correct structure
        for flag_key, flag_data in data.items():
            self.assertIn("enabled", flag_data)
            self.assertIn("scope", flag_data)
            self.assertIn("allow_posthog_override", flag_data)

    def test_missing_features_parameter(self):
        """Test API returns 400 when features[] parameter is missing."""
        url = "/api/feature-flags/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, 400)
        data = response.json()
        self.assertIn("error", data)

    def test_nonexistent_feature_flag(self):
        """Test requesting a non-existent feature flag."""
        url = "/api/feature-flags/?features[]=nonexistent_flag"
        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        data = response.json()

        # Should return empty dict for non-existent flags
        self.assertEqual(len(data), 0)

    def test_mix_of_existing_and_nonexistent_flags(self):
        """Test requesting mix of existing and non-existent flags."""
        url = "/api/feature-flags/?features[]=language_filtering&features[]=nonexistent_flag"
        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        data = response.json()

        # Should only return existing flags
        self.assertEqual(len(data), 1)
        self.assertIn("language_filtering", data)
        self.assertNotIn("nonexistent_flag", data)

    def test_disabled_flag_returns_enabled_false(self):
        """Test that disabled flags return enabled=False."""
        url = "/api/feature-flags/?features[]=ai_assistant"
        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        data = response.json()

        self.assertIn("ai_assistant", data)
        self.assertFalse(data["ai_assistant"]["enabled"])

    def test_unauthenticated_access_allowed(self):
        """Test that unauthenticated users can access feature flags."""
        # Ensure no authentication
        self.client.force_authenticate(user=None)

        url = "/api/feature-flags/?features[]=language_filtering"
        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
