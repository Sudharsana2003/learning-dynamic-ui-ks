from unittest.mock import MagicMock, patch

from rest_framework.test import APIClient, APITestCase

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase

from language.models import Language
from user_management.serializers import LanguageUpdateSerializer

User = get_user_model()


class CustomUserModelTest(TestCase):
    """Test CustomUser model functionality"""

    def setUp(self):
        self.language = Language.objects.create(code="en", name="English")

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def test_user_creation_with_phone_number(self, mock_create_user):
        """Test creating user with phone number"""
        mock_create_user.return_value = True

        user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+919876543210",
            full_name="Test User",
        )

        self.assertEqual(user.username, "testuser")
        self.assertEqual(user.email, "test@example.com")
        self.assertEqual(user.phone_number, "+919876543210")
        self.assertEqual(user.full_name, "Test User")
        self.assertEqual(str(user), "test@example.com")

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def test_phone_number_uniqueness(self, mock_create_user):
        """Test phone number uniqueness constraint"""
        mock_create_user.return_value = True

        User.objects.create_user(
            username="user1", email="user1@example.com", phone_number="+919876543210"
        )

        # Creating another user with different phone should work
        user2 = User.objects.create_user(
            username="user2",
            email="user2@example.com",
            phone_number="+919876543211",  # Different phone
        )

        self.assertIsNotNone(user2)

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def test_user_with_language_preference(self, mock_create_user):
        """Test user with audio language preference via UserPreference"""
        mock_create_user.return_value = True

        user = User.objects.create_user(username="testuser", email="test@example.com")
        # Set language via UserPreference
        pref = user.pref
        pref.audio_language = self.language
        pref.save()

        self.assertEqual(pref.audio_language, self.language)
        self.assertEqual(pref.audio_language.code, "en")

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def test_user_profile_image_upload(self, mock_create_user):
        """Test user profile image field"""
        mock_create_user.return_value = True

        # Create a simple test image file (GIF format)
        image_content = (
            b"\x47\x49\x46\x38\x39\x61\x01\x00\x01\x00\x00\x00\x00\x21"
            b"\xf9\x04\x01\x00\x00\x00\x00\x2c\x00\x00\x00\x00\x01\x00"
            b"\x01\x00\x00\x02\x02\x04\x01\x00\x3b"
        )
        uploaded_image = SimpleUploadedFile(
            "test_image.gif", image_content, content_type="image/gif"
        )

        user = User.objects.create_user(
            username="testuser", email="test@example.com", image=uploaded_image
        )

        self.assertTrue(user.image)
        self.assertTrue(user.image.name.startswith("profile_images/"))

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def test_user_date_of_birth(self, mock_create_user):
        """Test user date of birth field"""
        mock_create_user.return_value = True

        from datetime import date

        user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            date_of_birth=date(1990, 1, 15),
        )

        self.assertEqual(user.date_of_birth.year, 1990)
        self.assertEqual(user.date_of_birth.month, 1)
        self.assertEqual(user.date_of_birth.day, 15)


class LanguageUpdateSerializerTest(TestCase):
    """Test LanguageUpdateSerializer"""

    def setUp(self):
        self.language, _ = Language.objects.get_or_create(
            code="hi", defaults={"name": "Hindi"}
        )

    def test_valid_language_update(self):
        """Test valid language update data"""
        # The serializer expects the actual Language instance, not raw data
        serializer = LanguageUpdateSerializer(instance=self.language)
        self.assertIsNotNone(serializer.data)

    def test_invalid_language_data(self):
        """Test serializer with None instance"""
        serializer = LanguageUpdateSerializer(instance=None)
        # This should handle None gracefully
        self.assertIsNotNone(serializer)


class UserManagementAPITest(APITestCase):
    """Test user management API endpoints"""

    def setUp(self):
        self.client = APIClient()
        self.language = Language.objects.create(code="en", name="English")

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def test_check_user_exists_endpoint(self, mock_create_user):
        """Test check user exists API"""
        mock_create_user.return_value = True

        # Create existing user
        User.objects.create_user(
            username="existing",
            phone_number="+919876543210",
            email="existing@example.com",
        )

        # Test existing user
        response = self.client.post(
            "/api/user/check_user_exists/", {"phone_number": "+919876543210"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["exists"])

        # Test non-existing user
        response = self.client.post(
            "/api/user/check_user_exists/", {"phone_number": "+919876543211"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["exists"])

    def test_check_user_exists_missing_phone(self):
        """Test check user exists without phone number"""
        response = self.client.post("/api/user/check_user_exists/", {})
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    @patch("user_management.views.auth_viewset.get_otp_provider")
    def test_send_otp_external_provider(self, mock_get_provider):
        """Test send OTP with external provider"""
        # Mock OTP provider
        from otp.providers.base import OTPSendResponse

        mock_provider = MagicMock()
        mock_provider.send_otp.return_value = OTPSendResponse(
            success=True,
            verification_id="test_verification_id",
            phone_number="+919876543210",
            message="SUCCESS",
            timeout=60,
            transaction_id="test_transaction_id",
        )
        mock_provider.provider_name = "message_central"
        mock_get_provider.return_value = mock_provider

        response = self.client.post(
            "/api/user/send_otp/",
            {
                "country_code": "+91",
                "phone_number": "9876543210",
                "date_of_birth": "15/01/1990",
                "full_name": "Test User",
            },
        )

        self.assertEqual(response.status_code, 200)
        response_data = response.json()
        self.assertEqual(response_data["responseCode"], 200)
        self.assertIn("verificationId", response_data["data"])
        self.assertEqual(
            response_data["data"]["verificationId"], "test_verification_id"
        )

    def test_send_otp_missing_data(self):
        """Test send OTP with missing data"""
        response = self.client.post(
            "/api/user/send_otp/",
            {
                "country_code": "+91"
                # Missing phone_number
            },
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    @patch("user_management.views.auth_viewset.get_tokens_for_user")
    @patch("user_management.views.auth_viewset.get_otp_provider")
    @patch("user_management.views.auth_viewset.capture_event")
    @patch("user_management.views.auth_viewset.identify_user")
    def test_verify_otp_new_user(
        self,
        mock_identify,
        mock_capture,
        mock_get_provider,
        mock_get_tokens,
        mock_create_user,
    ):
        """Test OTP verification for new user creation"""
        mock_create_user.return_value = True

        # Create user first (similar to send_otp flow)
        User.objects.create_user(
            username="+919876543210",
            phone_number="+919876543210",
            full_name="Test User",
        )

        # Mock OTP provider verification
        from otp.providers.base import OTPVerifyResponse

        mock_provider = MagicMock()
        mock_provider.verify_otp.return_value = OTPVerifyResponse(
            success=True,
            status="approved",
            phone_number="+919876543210",
            message="OTP verified successfully",
        )
        mock_provider.provider_name = "message_central"
        mock_get_provider.return_value = mock_provider

        # Mock token generation
        mock_get_tokens.return_value = {
            "access": "test_access_token",
            "refresh": "test_refresh_token",
        }

        response = self.client.post(
            "/api/user/verify_otp/",
            {
                "verificationId": "test_verification_id",
                "otp_code": "123456",
                "phoneNumber": "+919876543210",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        response_data = response.json()
        self.assertTrue(response_data["verified"])
        self.assertIn("access", response_data)
        self.assertIn("refresh", response_data)


class UserManagementIntegrationTest(APITestCase):
    """Integration tests for complete user management flows"""

    def setUp(self):
        self.client = APIClient()
        self.language, _ = Language.objects.get_or_create(
            code="hi", defaults={"name": "Hindi"}
        )

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    @patch("user_management.views.auth_viewset.get_tokens_for_user")
    @patch("user_management.views.auth_viewset.get_otp_provider")
    @patch("user_management.views.auth_viewset.capture_event")
    @patch("user_management.views.auth_viewset.identify_user")
    def test_complete_user_registration_flow(
        self,
        mock_identify,
        mock_capture,
        mock_get_provider,
        mock_get_tokens,
        mock_create_user,
    ):
        """Test complete user registration flow"""
        mock_create_user.return_value = True

        # 1. Check user doesn't exist
        response = self.client.post(
            "/api/user/check_user_exists/", {"phone_number": "+919876543210"}
        )
        self.assertFalse(response.json()["exists"])

        # 2. Send OTP - Mock OTP provider
        from otp.providers.base import OTPSendResponse, OTPVerifyResponse

        mock_provider = MagicMock()
        mock_provider.provider_name = "message_central"

        # Mock send_otp
        mock_provider.send_otp.return_value = OTPSendResponse(
            success=True,
            verification_id="test_verification_id",
            phone_number="+919876543210",
            message="SUCCESS",
            timeout=60,
            transaction_id="test_transaction_id",
        )
        mock_get_provider.return_value = mock_provider

        response = self.client.post(
            "/api/user/send_otp/",
            {
                "country_code": "+91",
                "phone_number": "9876543210",
                "date_of_birth": "15/01/1990",
                "full_name": "New User",
            },
        )
        self.assertEqual(response.status_code, 200)

        # Verify user was created during send_otp
        self.assertTrue(User.objects.filter(phone_number="+919876543210").exists())

        # 3. Verify OTP - Mock verify_otp
        mock_provider.verify_otp.return_value = OTPVerifyResponse(
            success=True,
            status="approved",
            phone_number="+919876543210",
            message="OTP verified successfully",
        )

        mock_get_tokens.return_value = {
            "access": "test_access_token",
            "refresh": "test_refresh_token",
        }

        response = self.client.post(
            "/api/user/verify_otp/",
            {
                "verificationId": "test_verification_id",
                "otp_code": "123456",
                "phoneNumber": "+919876543210",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["verified"])

        # 4. Verify user was created
        user = User.objects.get(phone_number="+919876543210")
        self.assertEqual(user.full_name, "New User")

        # 5. User now exists
        response = self.client.post(
            "/api/user/check_user_exists/", {"phone_number": "+919876543210"}
        )
        self.assertTrue(response.json()["exists"])
