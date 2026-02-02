"""
Integration tests for app version check API endpoint.

Tests the /user/version/check/ endpoint.

Note: These tests use Django's TestCase for proper database handling.
Run with: python manage.py test tests.integration.api.test_version_api
"""

from rest_framework import status
from rest_framework.test import APIClient

from django.test import TestCase

from user_management.models import AppVersionConfig, CustomUser


class VersionCheckAPITest(TestCase):
    """Integration tests for version check endpoint"""

    def setUp(self):
        """Set up test fixtures"""
        self.client = APIClient()
        self.url = "/api/user/version/check/"

        # Create test user
        self.user = CustomUser.objects.create_user(
            username="testuser", email="test@example.com", password="testpass123"
        )

    def test_version_check_requires_authentication(self):
        """Test that unauthenticated requests are rejected"""
        response = self.client.post(
            self.url, {"app_version": "0.0.1", "platform": "ios"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_version_check_missing_app_version(self):
        """Test that missing app_version returns 400"""
        self.client.force_authenticate(user=self.user)

        response = self.client.post(self.url, {"platform": "ios"}, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_version_check_missing_platform(self):
        """Test that missing platform returns 400"""
        self.client.force_authenticate(user=self.user)

        response = self.client.post(self.url, {"app_version": "0.0.1"}, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_version_check_no_config_returns_no_update(self):
        """Test that when no config exists, no update is required"""
        self.client.force_authenticate(user=self.user)

        response = self.client.post(
            self.url, {"app_version": "0.0.1", "platform": "ios"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["needs_update"])
        self.assertEqual(response.data["update_type"], "none")

    def test_version_check_response_structure(self):
        """Test that response has all required fields"""
        self.client.force_authenticate(user=self.user)

        response = self.client.post(
            self.url, {"app_version": "0.0.1", "platform": "android"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)

        # Check response structure
        required_fields = [
            "needs_update",
            "update_type",
            "latest_version",
            "current_version",
            "platform",
        ]
        for field in required_fields:
            self.assertIn(field, response.data, f"Missing field: {field}")

    def test_version_check_returns_user_version(self):
        """Test that response includes the user's current version"""
        self.client.force_authenticate(user=self.user)
        user_version = "1.2.3"

        response = self.client.post(
            self.url, {"app_version": user_version, "platform": "ios"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["current_version"], user_version)

    def test_version_check_returns_platform(self):
        """Test that response includes the platform"""
        self.client.force_authenticate(user=self.user)

        for platform in ["ios", "android"]:
            response = self.client.post(
                self.url, {"app_version": "0.0.1", "platform": platform}, format="json"
            )

            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.assertEqual(response.data["platform"], platform)


class VersionCheckWithConfigTest(TestCase):
    """Integration tests with AppVersionConfig present"""

    def setUp(self):
        """Set up test fixtures"""
        self.client = APIClient()
        self.url = "/api/user/version/check/"

        # Create test user
        self.user = CustomUser.objects.create_user(
            username="testuser", email="test@example.com", password="testpass123"
        )
        self.client.force_authenticate(user=self.user)

        # Create iOS version config
        self.ios_config = AppVersionConfig.objects.create(
            platform="ios",
            latest_version="1.0.0",
            min_dismissable_version="0.5.0",
            min_force_update_version="0.3.0",
            is_active=True,
        )

    def test_force_update_required(self):
        """Test force update when user version is below min_force_update_version"""
        response = self.client.post(
            self.url, {"app_version": "0.2.0", "platform": "ios"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["needs_update"])
        self.assertEqual(response.data["update_type"], "force")
        self.assertEqual(response.data["latest_version"], "1.0.0")

    def test_dismissable_update(self):
        """Test dismissable update when user is between force and dismissable thresholds"""
        response = self.client.post(
            self.url, {"app_version": "0.4.0", "platform": "ios"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["needs_update"])
        self.assertEqual(response.data["update_type"], "dismissable")

    def test_no_update_needed(self):
        """Test no update when user is at or above dismissable version"""
        response = self.client.post(
            self.url, {"app_version": "0.6.0", "platform": "ios"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["needs_update"])
        self.assertEqual(response.data["update_type"], "none")

    def test_user_on_latest_version(self):
        """Test no update when user is on latest version"""
        response = self.client.post(
            self.url, {"app_version": "1.0.0", "platform": "ios"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["needs_update"])
        self.assertEqual(response.data["update_type"], "none")

    def test_inactive_config_ignored(self):
        """Test that inactive configs are ignored"""
        # Deactivate existing config
        self.ios_config.is_active = False
        self.ios_config.save()

        response = self.client.post(
            self.url, {"app_version": "0.1.0", "platform": "ios"}, format="json"
        )

        # Should return no update since config is inactive
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["needs_update"])

    def test_platform_specific_config(self):
        """Test that each platform uses its own config"""
        # Create Android config with different thresholds
        AppVersionConfig.objects.create(
            platform="android",
            latest_version="1.0.0",
            min_dismissable_version="0.5.0",
            min_force_update_version="0.8.0",  # Higher force threshold
            is_active=True,
        )

        # iOS at 0.4.0 should get dismissable (above force 0.3.0, below dismissable 0.5.0)
        response = self.client.post(
            self.url, {"app_version": "0.4.0", "platform": "ios"}, format="json"
        )
        self.assertEqual(response.data["update_type"], "dismissable")

        # Android at 0.5.0 should get force update (below force 0.8.0)
        response = self.client.post(
            self.url, {"app_version": "0.5.0", "platform": "android"}, format="json"
        )
        self.assertEqual(response.data["update_type"], "force")

    def test_edge_case_exact_force_version(self):
        """Test user exactly at min_force_update_version"""
        response = self.client.post(
            self.url,
            {"app_version": "0.3.0", "platform": "ios"},  # Exactly at force threshold
            format="json",
        )

        # At threshold means dismissable (above force, but below dismissable)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["update_type"], "dismissable")

    def test_edge_case_exact_dismissable_version(self):
        """Test user exactly at min_dismissable_version"""
        response = self.client.post(
            self.url,
            {
                "app_version": "0.5.0",
                "platform": "ios",
            },  # Exactly at dismissable threshold
            format="json",
        )

        # At threshold means no update needed
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["needs_update"])
        self.assertEqual(response.data["update_type"], "none")
