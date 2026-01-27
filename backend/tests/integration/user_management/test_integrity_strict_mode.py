"""
Integration tests for app integrity strict mode feature.

These tests verify that the app_integrity_strict_mode feature flag correctly
blocks or allows authentication requests based on integrity verification status.
"""

from unittest.mock import patch

from rest_framework import status
from rest_framework.test import APIClient

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

User = get_user_model()


class IntegrityStrictModeOTPTestCase(TestCase):
    """Test strict mode behavior for OTP verification endpoint"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        # Create a regular user
        self.user = User.objects.create_user(
            username="+918888888888",
            phone_number="+918888888888",
            password="testpass123",
            full_name="Test User",
        )

    @patch("core.feature_flags.is_feature_enabled")
    @patch("user_management.views.auth_viewset.verify_request_integrity")
    @patch("user_management.views.auth_viewset.validate_internal_otp")
    @override_settings(APP_INTEGRITY_ENABLED=True, AUTH_USE_INTERNAL_OTP=True)
    def test_otp_verification_blocked_in_strict_mode_without_integrity(
        self, mock_validate_otp, mock_verify_integrity, mock_is_feature_enabled
    ):
        """Test that OTP verification is blocked in strict mode when integrity is not verified"""
        # Enable strict mode
        mock_is_feature_enabled.return_value = True

        # No integrity verification provided (or failed)
        mock_verify_integrity.return_value = {
            "integrity_verified": False,
            "risk_level": "medium",
            "has_integrity_token": False,
            "details": {},
        }

        data = {
            "phoneNumber": "+918888888888",
            "otp_code": "123456",
            "verificationId": "test-verification-id",
            "integrity_supported": True,
        }

        response = self.client.post(
            "/api/user/verify-otp-with-integrity/",
            data,
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        response_data = response.json()
        self.assertIn("error", response_data)
        self.assertIn("code", response_data)
        self.assertEqual(response_data["code"], "integrity_strict_mode")

    @patch("core.feature_flags.is_feature_enabled")
    @patch("user_management.views.auth_viewset.verify_request_integrity")
    @patch("user_management.views.auth_viewset.validate_internal_otp")
    @patch("user_management.views.auth_viewset.capture_event")
    @patch("user_management.views.auth_viewset.identify_user")
    @override_settings(APP_INTEGRITY_ENABLED=True, AUTH_USE_INTERNAL_OTP=True)
    def test_otp_verification_allowed_in_strict_mode_with_integrity(
        self,
        mock_identify_user,
        mock_capture_event,
        mock_validate_otp,
        mock_verify_integrity,
        mock_is_feature_enabled,
    ):
        """Test that OTP verification succeeds in strict mode when integrity is verified"""
        # Enable strict mode
        mock_is_feature_enabled.return_value = True

        # Integrity verification succeeds
        mock_verify_integrity.return_value = {
            "integrity_verified": True,
            "risk_level": "low",
            "has_integrity_token": True,
            "details": {"verdict": "valid"},
            "platform": "android",
        }

        # OTP validation succeeds
        mock_validate_otp.return_value = {
            "responseCode": 200,
            "message": "OTP validated successfully.",
        }

        data = {
            "phoneNumber": "+918888888888",
            "otp_code": "123456",
            "verificationId": "test-verification-id",
            "integrity_supported": True,
            "integrity_token": "valid-token",
            "integrity_platform": "android",
        }

        response = self.client.post(
            "/api/user/verify-otp-with-integrity/",
            data,
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        response_data = response.json()
        self.assertIn("access", response_data)
        self.assertIn("refresh", response_data)
        self.assertTrue(response_data["verified"])

    @patch("core.feature_flags.is_feature_enabled")
    @patch("user_management.views.auth_viewset.validate_internal_otp")
    @patch("user_management.views.auth_viewset.capture_event")
    @patch("user_management.views.auth_viewset.identify_user")
    @override_settings(APP_INTEGRITY_ENABLED=True, AUTH_USE_INTERNAL_OTP=True)
    def test_otp_verification_allowed_when_strict_mode_disabled(
        self,
        mock_identify_user,
        mock_capture_event,
        mock_validate_otp,
        mock_is_feature_enabled,
    ):
        """Test that OTP verification works normally when strict mode is disabled"""
        # Disable strict mode
        mock_is_feature_enabled.return_value = False

        # OTP validation succeeds
        mock_validate_otp.return_value = {
            "responseCode": 200,
            "message": "OTP validated successfully.",
        }

        data = {
            "phoneNumber": "+918888888888",
            "otp_code": "123456",
            "verificationId": "test-verification-id",
            # No integrity fields - should still work with strict mode off
        }

        response = self.client.post(
            "/api/user/verify-otp-with-integrity/",
            data,
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        response_data = response.json()
        self.assertTrue(response_data["verified"])


class IntegrityStrictModeTokenRefreshTestCase(TestCase):
    """Test strict mode behavior for token refresh endpoint"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        # Create a user
        self.user = User.objects.create_user(
            username="+918888888888",
            phone_number="+918888888888",
            password="testpass123",
            full_name="Test User",
        )

    @patch("core.feature_flags.is_feature_enabled")
    @patch("user_management.views.auth_viewset.verify_request_integrity")
    @patch("user_management.views.auth_viewset.capture_event")
    @override_settings(APP_INTEGRITY_ENABLED=True)
    def test_token_refresh_blocked_in_strict_mode_without_integrity(
        self, mock_capture_event, mock_verify_integrity, mock_is_feature_enabled
    ):
        """Test that token refresh is blocked in strict mode when integrity is not verified"""
        from rest_framework_simplejwt.tokens import RefreshToken

        # Generate a valid refresh token
        refresh = RefreshToken.for_user(self.user)

        # Enable strict mode
        mock_is_feature_enabled.return_value = True

        # No integrity verification or failed
        mock_verify_integrity.return_value = {
            "integrity_verified": False,
            "risk_level": "medium",
            "has_integrity_token": False,
            "details": {},
        }

        data = {
            "refresh": str(refresh),
            "integrity_supported": True,
        }

        response = self.client.post(
            "/api/user/token/refresh-with-integrity/",
            data,
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        response_data = response.json()
        self.assertIn("error", response_data)
        self.assertIn("code", response_data)
        self.assertEqual(response_data["code"], "integrity_strict_mode")

    @patch("core.feature_flags.is_feature_enabled")
    @patch("user_management.views.auth_viewset.verify_request_integrity")
    @patch("user_management.views.auth_viewset.capture_event")
    @override_settings(APP_INTEGRITY_ENABLED=True)
    def test_token_refresh_allowed_in_strict_mode_with_integrity(
        self, mock_capture_event, mock_verify_integrity, mock_is_feature_enabled
    ):
        """Test that token refresh succeeds in strict mode when integrity is verified"""
        from rest_framework_simplejwt.tokens import RefreshToken

        # Generate a valid refresh token
        refresh = RefreshToken.for_user(self.user)

        # Enable strict mode
        mock_is_feature_enabled.return_value = True

        # Integrity verification succeeds
        mock_verify_integrity.return_value = {
            "integrity_verified": True,
            "risk_level": "low",
            "has_integrity_token": True,
            "details": {"verdict": "valid"},
            "platform": "android",
        }

        data = {
            "refresh": str(refresh),
            "integrity_supported": True,
            "integrity_token": "valid-token",
            "integrity_platform": "android",
        }

        response = self.client.post(
            "/api/user/token/refresh-with-integrity/",
            data,
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        response_data = response.json()
        self.assertIn("access", response_data)
        self.assertIn("refresh", response_data)

    @patch("core.feature_flags.is_feature_enabled")
    @patch("user_management.views.auth_viewset.capture_event")
    @override_settings(APP_INTEGRITY_ENABLED=True)
    def test_token_refresh_allowed_when_strict_mode_disabled(
        self, mock_capture_event, mock_is_feature_enabled
    ):
        """Test that token refresh works normally when strict mode is disabled"""
        from rest_framework_simplejwt.tokens import RefreshToken

        # Generate a valid refresh token
        refresh = RefreshToken.for_user(self.user)

        # Disable strict mode
        mock_is_feature_enabled.return_value = False

        data = {
            "refresh": str(refresh),
            # No integrity fields - should work with strict mode off
        }

        response = self.client.post(
            "/api/user/token/refresh-with-integrity/",
            data,
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        response_data = response.json()
        self.assertIn("access", response_data)


class IntegrityHighRiskBlockTestCase(TestCase):
    """Test that high-risk integrity failures are blocked"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="+918888888888",
            phone_number="+918888888888",
            password="testpass123",
            full_name="Test User",
        )

    @patch("core.feature_flags.is_feature_enabled")
    @patch("user_management.views.auth_viewset.verify_request_integrity")
    @patch("user_management.views.auth_viewset.capture_event")
    @override_settings(APP_INTEGRITY_ENABLED=True)
    def test_high_risk_integrity_blocked_with_403(
        self, mock_capture_event, mock_verify_integrity, mock_is_feature_enabled
    ):
        """Test that high-risk integrity failures return 403 with correct error code"""
        # Strict mode disabled but high-risk should still be blocked
        mock_is_feature_enabled.return_value = False

        # High-risk integrity verification
        mock_verify_integrity.return_value = {
            "integrity_verified": False,
            "risk_level": "high",
            "has_integrity_token": True,
            "details": {"verdict": "failed"},
            "platform": "android",
        }

        data = {
            "phoneNumber": "+918888888888",
            "otp_code": "123456",
            "verificationId": "test-verification-id",
            "integrity_supported": True,
            "integrity_token": "suspicious-token",
            "integrity_platform": "android",
        }

        response = self.client.post(
            "/api/user/verify-otp-with-integrity/",
            data,
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        response_data = response.json()
        self.assertIn("code", response_data)
        self.assertEqual(response_data["code"], "integrity_high_risk")


@override_settings(DEMO_PHONE_NUMBER="+919999999999")
class IntegrityDemoUserScopeTestCase(TestCase):
    """Test that strict mode scope correctly identifies demo users"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        # Create demo user
        self.demo_user = User.objects.create_user(
            username="+919999999999",
            phone_number="+919999999999",
            password="testpass123",
            full_name="Demo User",
        )
        # Create regular user
        self.regular_user = User.objects.create_user(
            username="+918888888888",
            phone_number="+918888888888",
            password="testpass123",
            full_name="Regular User",
        )

    @patch("user_management.views.auth_viewset.capture_event")
    @patch("user_management.views.auth_viewset.identify_user")
    @override_settings(APP_INTEGRITY_ENABLED=True)
    def test_demo_user_otp_bypasses_integrity_check(
        self, mock_identify_user, mock_capture_event
    ):
        """Test that demo user OTP verification works without integrity (before strict mode check)"""
        # Demo phone always accepts any OTP
        data = {
            "phoneNumber": "+919999999999",
            "otp_code": "any-otp",
            "verificationId": "demo-verification-id",
        }

        response = self.client.post(
            "/api/user/verify-otp-with-integrity/",
            data,
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        response_data = response.json()
        self.assertTrue(response_data.get("demo", False))

    def test_is_demo_user_detection(self):
        """Test demo user detection helper"""
        from core.feature_flags import _is_demo_user

        # Demo user should be detected
        self.assertTrue(_is_demo_user(self.demo_user))

        # Regular user should not be detected as demo
        self.assertFalse(_is_demo_user(self.regular_user))
