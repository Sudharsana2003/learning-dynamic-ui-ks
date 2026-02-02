"""
Integration tests for auth viewset views.

These tests cover the main authentication endpoints:
- check_user_exists_view
- send_otp_view
- verify_otp_view
- validate_token_view
- delete_account_view
"""

from datetime import date
from unittest.mock import MagicMock, patch

from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

User = get_user_model()


class CheckUserExistsViewTestCase(TestCase):
    """Test check_user_exists_view endpoint."""

    def setUp(self):
        """Set up test data."""
        self.client = APIClient()
        self.active_user = User.objects.create_user(
            username="+918888888888",
            phone_number="+918888888888",
            password="testpass123",
            full_name="Active User",
        )
        self.inactive_user = User.objects.create_user(
            username="+917777777777",
            phone_number="+917777777777",
            password="testpass123",
            full_name="Inactive User",
            is_active=False,
        )

    def test_check_user_exists_missing_phone(self):
        """Test that missing phone number returns 400."""
        response = self.client.post(
            "/api/user/check_user_exists/",
            {},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    def test_check_user_exists_user_found_active(self):
        """Test that active user is found and returns exists=True."""
        response = self.client.post(
            "/api/user/check_user_exists/",
            {"phone_number": "+918888888888"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["exists"])
        self.assertTrue(data["is_active"])

    def test_check_user_exists_user_not_found(self):
        """Test that non-existent user returns exists=False."""
        response = self.client.post(
            "/api/user/check_user_exists/",
            {"phone_number": "+911111111111"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertFalse(data["exists"])

    def test_check_user_exists_inactive_user(self):
        """Test that inactive user returns 403 with deactivated message."""
        response = self.client.post(
            "/api/user/check_user_exists/",
            {"phone_number": "+917777777777"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        data = response.json()
        self.assertTrue(data["exists"])
        self.assertFalse(data["is_active"])
        self.assertEqual(data["code"], "account_deactivated")


@override_settings(
    AUTH_USE_INTERNAL_OTP=True,
    DEMO_PHONE_NUMBER="+919999999999",
)
class SendOTPViewTestCase(TestCase):
    """Test send_otp_view endpoint."""

    def setUp(self):
        """Set up test data."""
        self.client = APIClient()

    def test_send_otp_missing_country_code(self):
        """Test that missing country code returns 400."""
        response = self.client.post(
            "/api/user/send_otp/",
            {"phone_number": "8888888888"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    def test_send_otp_missing_phone_number(self):
        """Test that missing phone number returns 400."""
        response = self.client.post(
            "/api/user/send_otp/",
            {"country_code": "+91"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    def test_send_otp_demo_phone_bypass(self):
        """Test that demo phone number bypasses OTP."""
        response = self.client.post(
            "/api/user/send_otp/",
            {"country_code": "+91", "phone_number": "9999999999"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["status"], "success")
        self.assertTrue(data.get("demo", False))

    def test_send_otp_new_user_missing_dob(self):
        """Test that new user without date_of_birth returns 400."""
        response = self.client.post(
            "/api/user/send_otp/",
            {
                "country_code": "+91",
                "phone_number": "1234567890",
                "full_name": "New User",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    def test_send_otp_new_user_missing_name(self):
        """Test that new user without full_name returns 400."""
        response = self.client.post(
            "/api/user/send_otp/",
            {
                "country_code": "+91",
                "phone_number": "1234567890",
                "date_of_birth": "01/01/1990",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    def test_send_otp_invalid_date_format(self):
        """Test that invalid date format returns 400."""
        response = self.client.post(
            "/api/user/send_otp/",
            {
                "country_code": "+91",
                "phone_number": "1234567890",
                "full_name": "New User",
                "date_of_birth": "1990-01-01",  # Wrong format
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())
        self.assertIn("DD/MM/YYYY", response.json()["error"])

    def test_send_otp_underage_user(self):
        """Test that underage user (under 13) returns 400."""
        # Calculate a date that makes the user 10 years old
        today = date.today()
        underage_dob = f"01/01/{today.year - 10}"
        response = self.client.post(
            "/api/user/send_otp/",
            {
                "country_code": "+91",
                "phone_number": "1234567890",
                "full_name": "Young User",
                "date_of_birth": underage_dob,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("13 years", response.json()["error"])

    @patch("wrappers.internal_otp.generate_and_store_otp")
    def test_send_otp_internal_path_success(self, mock_generate_otp):
        """Test successful OTP generation via internal path."""
        mock_generate_otp.return_value = (
            {"status": "success", "verificationId": "test-id"},
            200,
        )

        # Create existing user first
        User.objects.create_user(
            username="+911234567890",
            phone_number="+911234567890",
            password="test",
            full_name="Existing User",
        )

        response = self.client.post(
            "/api/user/send_otp/",
            {"country_code": "+91", "phone_number": "1234567890"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)


@override_settings(
    AUTH_USE_INTERNAL_OTP=True,
    DEMO_PHONE_NUMBER="+919999999999",
)
class VerifyOTPViewTestCase(TestCase):
    """Test verify_otp_view endpoint."""

    def setUp(self):
        """Set up test data."""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="+918888888888",
            phone_number="+918888888888",
            password="testpass123",
            full_name="Test User",
        )

    def test_verify_otp_missing_verification_id(self):
        """Test that missing verificationId returns 400."""
        response = self.client.post(
            "/api/user/verify_otp/",
            {"otp_code": "123456", "phoneNumber": "+918888888888"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    def test_verify_otp_missing_otp_code(self):
        """Test that missing otp_code returns 400."""
        response = self.client.post(
            "/api/user/verify_otp/",
            {"verificationId": "test-id", "phoneNumber": "+918888888888"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    def test_verify_otp_missing_phone_number(self):
        """Test that missing phoneNumber returns 400."""
        response = self.client.post(
            "/api/user/verify_otp/",
            {"verificationId": "test-id", "otp_code": "123456"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    @patch("user_management.views.auth_viewset.capture_event")
    @patch("user_management.views.auth_viewset.identify_user")
    def test_verify_otp_demo_phone_success(self, mock_identify, mock_capture):
        """Test that demo phone accepts any OTP."""
        # Create demo user
        User.objects.create_user(
            username="+919999999999",
            phone_number="+919999999999",
            password="test",
            full_name="Demo User",
        )

        response = self.client.post(
            "/api/user/verify_otp/",
            {
                "verificationId": "demo-id",
                "otp_code": "any-otp",
                "phoneNumber": "+919999999999",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["verified"])
        self.assertTrue(data.get("demo", False))
        self.assertIn("access", data)
        self.assertIn("refresh", data)

    def test_verify_otp_user_not_found(self):
        """Test that non-existent user returns 404."""
        response = self.client.post(
            "/api/user/verify_otp/",
            {
                "verificationId": "test-id",
                "otp_code": "123456",
                "phoneNumber": "+911111111111",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 404)

    @patch("user_management.views.auth_viewset.validate_internal_otp")
    @patch("user_management.views.auth_viewset.capture_event")
    @patch("user_management.views.auth_viewset.identify_user")
    def test_verify_otp_internal_success(
        self, mock_identify, mock_capture, mock_validate
    ):
        """Test successful OTP verification via internal path."""
        mock_validate.return_value = {
            "responseCode": 200,
            "message": "OTP validated successfully.",
        }

        response = self.client.post(
            "/api/user/verify_otp/",
            {
                "verificationId": "test-id",
                "otp_code": "123456",
                "phoneNumber": "+918888888888",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, f"Response: {response.json()}")
        data = response.json()
        self.assertTrue(data["verified"])
        self.assertIn("access", data)
        self.assertIn("refresh", data)

    @patch("wrappers.internal_otp.validate_internal_otp")
    def test_verify_otp_internal_invalid_otp(self, mock_validate):
        """Test invalid OTP returns error."""
        mock_validate.return_value = {
            "responseCode": 702,
            "message": "OTP expired.",
        }

        response = self.client.post(
            "/api/user/verify_otp/",
            {
                "verificationId": "test-id",
                "otp_code": "wrong",
                "phoneNumber": "+918888888888",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)


class ValidateTokenViewTestCase(TestCase):
    """Test validate_token_view endpoint."""

    def setUp(self):
        """Set up test data."""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="+918888888888",
            phone_number="+918888888888",
            password="testpass123",
            full_name="Test User",
        )

    def test_validate_token_no_auth(self):
        """Test that unauthenticated request returns 401."""
        response = self.client.get("/api/user/validate_token/")
        self.assertEqual(response.status_code, 401)

    def test_validate_token_success(self):
        """Test that valid token returns user info."""
        # Generate token for user
        refresh = RefreshToken.for_user(self.user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh.access_token}")

        response = self.client.get("/api/user/validate_token/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["is_valid"])
        self.assertEqual(data["phone_number"], "+918888888888")
        self.assertEqual(data["full_name"], "Test User")


class DeleteAccountViewTestCase(TestCase):
    """Test delete_account_view endpoint."""

    def setUp(self):
        """Set up test data."""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="+918888888888",
            phone_number="+918888888888",
            password="testpass123",
            full_name="Test User",
        )

    def test_delete_account_no_auth(self):
        """Test that unauthenticated request returns 401."""
        response = self.client.delete("/api/user/delete_account/")
        self.assertEqual(response.status_code, 401)

    @patch.object(User, "soft_delete")
    def test_delete_account_success(self, mock_soft_delete):
        """Test successful account deletion."""
        # Generate token for user
        refresh = RefreshToken.for_user(self.user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh.access_token}")

        response = self.client.delete("/api/user/delete_account/")
        self.assertEqual(response.status_code, 204)
        mock_soft_delete.assert_called_once()


class TrackApiLoginTestCase(TestCase):
    """Test track_api_login function."""

    def test_track_api_login_parses_user_agent_mobile(self):
        """Test that mobile user agent is correctly parsed."""
        from user_management.views.auth_viewset import track_api_login

        user = User.objects.create_user(
            username="+918888888888",
            phone_number="+918888888888",
            password="test",
            full_name="Test User",
        )

        request = MagicMock()
        request.META = {
            "HTTP_USER_AGENT": "Mozilla/5.0 (Linux; Android 10; SM-G973F) AppleWebKit/537.36 Chrome/91.0",
            "REMOTE_ADDR": "127.0.0.1",
        }

        # Should not raise
        track_api_login(request, user, None)

        # Verify login history was created
        from user_management.models import LoginHistory

        login = LoginHistory.objects.filter(user=user).first()
        self.assertIsNotNone(login)
        self.assertEqual(login.device_type, "mobile")
        self.assertEqual(login.os, "Android")
        self.assertEqual(login.browser, "Chrome")

    def test_track_api_login_parses_user_agent_ios(self):
        """Test that iOS user agent is correctly parsed."""
        from user_management.views.auth_viewset import track_api_login

        user = User.objects.create_user(
            username="+917777777777",
            phone_number="+917777777777",
            password="test",
            full_name="Test User",
        )

        request = MagicMock()
        request.META = {
            "HTTP_USER_AGENT": "Mozilla/5.0 (iPhone; CPU iPhone OS 14_6 like Mac OS X) Safari/604.1",
            "REMOTE_ADDR": "127.0.0.1",
        }

        track_api_login(request, user, None)

        from user_management.models import LoginHistory

        login = LoginHistory.objects.filter(user=user).first()
        self.assertIsNotNone(login)
        self.assertEqual(login.os, "iOS")
        self.assertEqual(login.browser, "Safari")

    def test_track_api_login_with_device_info(self):
        """Test that device info from frontend is stored."""
        from user_management.views.auth_viewset import track_api_login

        user = User.objects.create_user(
            username="+916666666666",
            phone_number="+916666666666",
            password="test",
            full_name="Test User",
        )

        request = MagicMock()
        request.META = {
            "HTTP_USER_AGENT": "KadhaiApp/1.0",
            "REMOTE_ADDR": "192.168.1.1",
        }

        device_info = {
            "device_make": "Samsung",
            "device_model": "Galaxy S21",
            "os_name": "Android",
            "os_version": "12",
            "app_version": "1.0.0",
            "platform": "android",
            "connection_type": "wifi",
        }

        track_api_login(request, user, device_info)

        from user_management.models import LoginHistory

        login = LoginHistory.objects.filter(user=user).first()
        self.assertIsNotNone(login)
        self.assertEqual(login.device_make, "Samsung")
        self.assertEqual(login.device_model, "Galaxy S21")
        self.assertEqual(login.os, "Android")
        self.assertEqual(login.os_version, "12")
        self.assertEqual(login.app_version, "1.0.0")
        self.assertEqual(login.platform, "android")
        self.assertEqual(login.network_type, "wifi")


class TokenRefreshViewTestCase(TestCase):
    """Test unified token_refresh_view endpoint with server-side integrity enforcement."""

    def setUp(self):
        """Set up test data."""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="+918888888888",
            phone_number="+918888888888",
            password="testpass123",
            full_name="Test User",
        )

    def test_token_refresh_missing_refresh_token(self):
        """Test that missing refresh token returns 400."""
        response = self.client.post(
            "/api/user/token/refresh/",
            {},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    def test_token_refresh_invalid_token(self):
        """Test that invalid refresh token returns 401."""
        response = self.client.post(
            "/api/user/token/refresh/",
            {"refresh": "invalid-token"},
            format="json",
        )
        self.assertEqual(response.status_code, 401)

    @patch("core.feature_flags.is_feature_enabled")
    def test_token_refresh_success_no_integrity(self, mock_is_feature_enabled):
        """Test successful token refresh without integrity check (strict mode disabled)."""
        mock_is_feature_enabled.return_value = False

        refresh = RefreshToken.for_user(self.user)
        response = self.client.post(
            "/api/user/token/refresh/",
            {"refresh": str(refresh)},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("access", data)
        self.assertIn("refresh", data)


class GetUserProfileViewTestCase(TestCase):
    """Test get_user_profile endpoint."""

    def setUp(self):
        """Set up test data."""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="+918888888888",
            phone_number="+918888888888",
            password="testpass123",
            full_name="Test User",
        )

    def test_get_profile_no_auth(self):
        """Test that unauthenticated request returns 401."""
        response = self.client.get("/api/user/profile/")
        self.assertEqual(response.status_code, 401)

    def test_get_profile_success(self):
        """Test that valid token returns user profile."""
        refresh = RefreshToken.for_user(self.user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh.access_token}")

        response = self.client.get("/api/user/profile/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["phone_number"], "+918888888888")
        self.assertEqual(data["full_name"], "Test User")
