"""
Integration tests for Referral API endpoints.

Tests authentication, permissions, and API responses.
"""

from rest_framework import status
from rest_framework.test import APIClient

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from core.models import FeatureFlag
from rewards.models import Referral, ReferralConfig
from user_management.models import CustomUser


class ReferralStatsAPITests(TestCase):
    """Tests for /api/rewards/referral/stats/ endpoint."""

    def setUp(self):
        """Set up test client and user."""
        self.client = APIClient()
        self.url = reverse("rewards:referral-stats")

        self.user = CustomUser.objects.create_user(
            phone_number="+919876543210",
            username="testuser",
            referral_code="API123",
        )

        # Create config
        ReferralConfig.get_config()

        # Enable feature flag
        FeatureFlag.objects.create(key="referral_system", enabled=True, scope="global")

    def test_stats_requires_authentication(self):
        """Test that stats endpoint requires authentication."""
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_stats_returns_user_data(self):
        """Test that authenticated user gets their referral stats."""
        self.client.force_authenticate(user=self.user)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        # Check required fields
        self.assertEqual(data["referral_code"], "API123")
        self.assertIn("monthly_successful_referrals", data)
        self.assertIn("monthly_pending_referrals", data)
        self.assertIn("monthly_coins_earned", data)
        self.assertIn("monthly_remaining_slots", data)
        self.assertIn("total_successful_referrals", data)
        self.assertIn("total_pending_referrals", data)
        self.assertIn("total_failed_referrals", data)
        self.assertIn("total_coins_earned", data)
        self.assertIn("max_referrals_per_month", data)
        self.assertIn("reward_per_referral", data)
        self.assertIn("system_active", data)

    def test_stats_with_referrals(self):
        """Test stats calculation with actual referrals."""
        # Create successful referrals
        for i in range(3):
            referred = CustomUser.objects.create_user(
                phone_number=f"+91987654321{i+3}",
                username=f"referred{i}",
                referral_code=f"REF{i}",
            )
            Referral.objects.create(
                referrer=self.user,
                referred=referred,
                referral_code="API123",
                status="successful",
                reward_issued=True,
                reward_amount=50,
                completed_at=timezone.now(),
            )

        self.client.force_authenticate(user=self.user)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertEqual(data["monthly_successful_referrals"], 3)
        self.assertEqual(data["monthly_coins_earned"], 150)
        self.assertEqual(data["monthly_remaining_slots"], 2)  # 5 - 3
        self.assertEqual(data["total_successful_referrals"], 3)
        self.assertEqual(data["total_coins_earned"], 150)

    def test_stats_generates_code_if_missing(self):
        """Test that stats endpoint generates code for users without one."""
        user_no_code = CustomUser.objects.create_user(
            phone_number="+919876543211", username="nocode"
        )

        self.client.force_authenticate(user=user_no_code)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        # Should have generated a code
        self.assertEqual(len(data["referral_code"]), 6)

        # Code should be saved to user
        user_no_code.refresh_from_db()
        self.assertEqual(user_no_code.referral_code, data["referral_code"])


class ValidateReferralCodeAPITests(TestCase):
    """Tests for /api/rewards/referral/validate/ endpoint."""

    def setUp(self):
        """Set up test client and users."""
        self.client = APIClient()
        self.url = reverse("rewards:referral-validate")

        self.referrer = CustomUser.objects.create_user(
            phone_number="+919876543210",
            username="referrer",
            referral_code="VALID1",
        )

    def test_validate_does_not_require_authentication(self):
        """Test that validate endpoint is public (for signup flow)."""
        response = self.client.post(self.url, {"code": "VALID1"})

        # Should not return 401
        self.assertNotEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_validate_valid_code(self):
        """Test validation of a valid referral code."""
        response = self.client.post(self.url, {"code": "VALID1"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertTrue(data["is_valid"])
        self.assertEqual(data["message"], "")
        self.assertEqual(data["referrer_username"], "referrer")

    def test_validate_code_case_insensitive(self):
        """Test that validation is case insensitive."""
        response = self.client.post(self.url, {"code": "valid1"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertTrue(data["is_valid"])
        self.assertEqual(data["referrer_username"], "referrer")

    def test_validate_invalid_code(self):
        """Test validation of non-existent code."""
        response = self.client.post(self.url, {"code": "FAKE99"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertFalse(data["is_valid"])
        self.assertEqual(data["message"], "Invalid referral code")
        self.assertIsNone(data["referrer_username"])

    def test_validate_empty_code(self):
        """Test validation of empty code."""
        response = self.client.post(self.url, {"code": ""})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertFalse(data["is_valid"])
        self.assertEqual(data["message"], "Referral code is required")

    def test_validate_missing_code_parameter(self):
        """Test validation when code parameter is missing."""
        response = self.client.post(self.url, {})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertFalse(data["is_valid"])
        self.assertEqual(data["message"], "Referral code is required")

    def test_validate_with_whitespace(self):
        """Test that validation strips whitespace."""
        response = self.client.post(self.url, {"code": "  VALID1  "})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertTrue(data["is_valid"])

    def test_validate_returns_referrer_info(self):
        """Test that validation returns referrer username for valid codes."""
        # Update referrer with username
        self.referrer.username = "cool_referrer"
        self.referrer.save()

        response = self.client.post(self.url, {"code": "VALID1"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertEqual(data["referrer_username"], "cool_referrer")

    def test_validate_get_method_not_allowed(self):
        """Test that GET method is not allowed."""
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
