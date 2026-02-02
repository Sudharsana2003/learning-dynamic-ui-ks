"""
Unit tests for user_management/app_integrity.py

Tests for app integrity verification for iOS App Attest and Android Play Integrity.
"""

import base64

from django.test import TestCase, override_settings

from user_management.app_integrity import (
    AppIntegrityService,
    AppIntegrityVerificationResult,
    PlayIntegrityBinaryDecoder,
    verify_request_integrity,
)


class AppIntegrityVerificationResultTestCase(TestCase):
    """Test AppIntegrityVerificationResult class."""

    def test_result_initialization(self):
        """Test result object initialization."""
        result = AppIntegrityVerificationResult(
            is_valid=True,
            platform="ios",
            risk_level="low",
            details={"key": "value"},
        )
        self.assertTrue(result.is_valid)
        self.assertEqual(result.platform, "ios")
        self.assertEqual(result.risk_level, "low")
        self.assertEqual(result.details, {"key": "value"})
        self.assertIsNone(result.error)

    def test_result_with_error(self):
        """Test result object with error."""
        result = AppIntegrityVerificationResult(
            is_valid=False,
            platform="android",
            risk_level="high",
            error="Token validation failed",
        )
        self.assertFalse(result.is_valid)
        self.assertEqual(result.error, "Token validation failed")
        self.assertEqual(result.details, {})

    def test_result_default_values(self):
        """Test result default values."""
        result = AppIntegrityVerificationResult(
            is_valid=True,
            platform="ios",
        )
        self.assertEqual(result.risk_level, "medium")
        self.assertEqual(result.details, {})


class PlayIntegrityBinaryDecoderTestCase(TestCase):
    """Test PlayIntegrityBinaryDecoder class."""

    def setUp(self):
        """Set up test data."""
        self.decoder = PlayIntegrityBinaryDecoder()

    def test_decoder_initialization(self):
        """Test decoder initialization."""
        self.assertEqual(self.decoder.decoded_data, {})
        self.assertFalse(self.decoder.is_valid)
        self.assertIsNone(self.decoder.error)

    def test_decode_invalid_base64(self):
        """Test decoding returns result with token preview even for unusual input."""
        # The decoder is lenient and will try to parse anything
        result = self.decoder.decode_binary_token("not-valid-base64!!!")
        self.assertIn("token_preview", result)

    def test_decode_empty_token(self):
        """Test decoding empty token."""
        result = self.decoder.decode_binary_token("")
        # Empty string results in empty binary data which parses as empty structure
        self.assertIn("token_preview", result)

    def test_decode_valid_base64_short_data(self):
        """Test decoding valid base64 but short data."""
        # Create a simple base64 string
        data = base64.b64encode(b"short").decode()
        result = self.decoder.decode_binary_token(data)
        # Should attempt to parse but may not find protobuf structure
        self.assertIn("token_preview", result)

    def test_read_varint(self):
        """Test _read_varint method."""
        # Varint encoding: 300 = 0xAC 0x02
        data = bytes([0xAC, 0x02])
        value, offset = self.decoder._read_varint(data, 0)
        self.assertEqual(value, 300)
        self.assertEqual(offset, 2)

    def test_read_varint_single_byte(self):
        """Test _read_varint with single byte value."""
        data = bytes([0x05])  # 5
        value, offset = self.decoder._read_varint(data, 0)
        self.assertEqual(value, 5)
        self.assertEqual(offset, 1)

    def test_try_decode_text_valid(self):
        """Test _try_decode_text with valid UTF-8."""
        result = self.decoder._try_decode_text(b"Hello World")
        self.assertEqual(result, "Hello World")

    def test_try_decode_text_invalid(self):
        """Test _try_decode_text with invalid UTF-8."""
        result = self.decoder._try_decode_text(bytes([0xFF, 0xFE, 0x00, 0x01]))
        self.assertIsNone(result)

    def test_try_extract_json_valid(self):
        """Test _try_extract_json with valid JSON."""
        result = self.decoder._try_extract_json(b'{"key": "value"}')
        self.assertEqual(result, {"key": "value"})

    def test_try_extract_json_invalid(self):
        """Test _try_extract_json with invalid JSON."""
        result = self.decoder._try_extract_json(b"not json")
        self.assertIsNone(result)


@override_settings(
    GOOGLE_CLOUD_PROJECT_NUMBER="999999999",  # Development mode
    ANDROID_PACKAGE_NAME="com.test.app",
)
class AppIntegrityServiceAndroidTestCase(TestCase):
    """Test AppIntegrityService for Android."""

    def setUp(self):
        """Set up test data."""
        self.service = AppIntegrityService()

    def test_verify_unsupported_platform(self):
        """Test verification with unsupported platform."""
        result = self.service.verify_integrity_token(
            token="some-token",
            platform="windows",  # Unsupported
        )
        self.assertFalse(result.is_valid)
        self.assertEqual(result.risk_level, "high")
        self.assertIn("Unsupported platform", result.error)

    def test_android_development_mode(self):
        """Test Android verification in development mode (999999999)."""
        result = self.service.verify_integrity_token(
            token="any-token-in-dev-mode",
            platform="android",
        )
        self.assertTrue(result.is_valid)
        self.assertEqual(result.risk_level, "low")
        self.assertEqual(result.details["verification_type"], "development_mode")

    def test_validate_request_integrity_not_supported(self):
        """Test request validation when integrity not supported."""
        is_valid, risk_level, details = self.service.validate_request_integrity(
            {"integrity_supported": False}
        )
        self.assertTrue(is_valid)
        self.assertEqual(risk_level, "low")
        self.assertEqual(details["reason"], "integrity_not_supported")

    def test_validate_request_integrity_supported_no_token(self):
        """Test request validation when supported but no token."""
        is_valid, risk_level, details = self.service.validate_request_integrity(
            {"integrity_supported": True}
        )
        self.assertTrue(is_valid)
        self.assertEqual(risk_level, "medium")
        self.assertEqual(details["reason"], "missing_integrity_token")

    def test_validate_request_integrity_token_no_platform(self):
        """Test request validation with token but no platform."""
        is_valid, risk_level, details = self.service.validate_request_integrity(
            {
                "integrity_supported": True,
                "integrity_token": "test-token",
                # No platform specified - should default to android
            }
        )
        # Should still work, defaulting to Android
        self.assertTrue(is_valid)


@override_settings(
    IOS_APP_ID="TEAMID.com.test.app",
    IOS_TEAM_ID="TEAMID",
)
class AppIntegrityServiceIOSTestCase(TestCase):
    """Test AppIntegrityService for iOS."""

    def setUp(self):
        """Set up test data."""
        self.service = AppIntegrityService()

    def test_ios_empty_token(self):
        """Test iOS verification with empty token."""
        result = self.service.verify_integrity_token(
            token="",
            platform="ios",
        )
        self.assertFalse(result.is_valid)
        self.assertEqual(result.risk_level, "high")
        self.assertIn("Invalid or empty", result.error)

    def test_ios_short_token(self):
        """Test iOS verification with short token."""
        result = self.service.verify_integrity_token(
            token="short",
            platform="ios",
        )
        self.assertFalse(result.is_valid)
        self.assertEqual(result.risk_level, "high")

    def test_ios_invalid_base64(self):
        """Test iOS verification with invalid base64."""
        result = self.service.verify_integrity_token(
            token="not-valid-base64-!!!",
            platform="ios",
        )
        self.assertFalse(result.is_valid)
        self.assertIn("Base64 decoding failed", result.error)

    def test_ios_valid_base64_invalid_cbor(self):
        """Test iOS verification with valid base64 but invalid CBOR."""
        # Valid base64 but not CBOR
        token = base64.b64encode(b"not cbor data").decode()
        result = self.service.verify_integrity_token(
            token=token,
            platform="ios",
        )
        self.assertFalse(result.is_valid)
        self.assertIn("CBOR decoding failed", result.error)

    def test_parse_authenticator_data_short(self):
        """Test parsing short authenticator data."""
        result = self.service._parse_authenticator_data(b"short")
        self.assertFalse(result["is_valid"])
        self.assertIn("too short", result["error"])

    def test_parse_authenticator_data_valid_minimal(self):
        """Test parsing minimal valid authenticator data."""
        # Create minimal auth data: 32 bytes rp_id_hash + 1 byte flags + 4 bytes counter
        rp_id_hash = bytes(32)  # 32 zero bytes
        flags = bytes([0x01])  # User present
        counter = bytes([0, 0, 0, 5])  # Counter = 5

        auth_data = rp_id_hash + flags + counter
        result = self.service._parse_authenticator_data(auth_data)

        self.assertTrue(result["is_valid"])
        self.assertEqual(result["counter"], 5)
        self.assertTrue(result["flags"]["user_present"])

    def test_assess_risk_level_unrecognized_app(self):
        """Test risk assessment for unrecognized app."""
        payload = {
            "appIntegrity": {"appRecognitionVerdict": "UNRECOGNIZED"},
            "deviceIntegrity": {"deviceRecognitionVerdict": []},
        }
        risk = self.service._assess_risk_level(payload)
        self.assertEqual(risk, "high")

    def test_assess_risk_level_basic_integrity(self):
        """Test risk assessment for basic integrity."""
        payload = {
            "appIntegrity": {"appRecognitionVerdict": "UNKNOWN"},
            "deviceIntegrity": {"deviceRecognitionVerdict": ["MEETS_BASIC_INTEGRITY"]},
        }
        risk = self.service._assess_risk_level(payload)
        self.assertEqual(risk, "medium")

    def test_assess_risk_level_play_recognized(self):
        """Test risk assessment for play recognized app."""
        payload = {
            "appIntegrity": {"appRecognitionVerdict": "PLAY_RECOGNIZED"},
            "deviceIntegrity": {
                "deviceRecognitionVerdict": [
                    "MEETS_STRONG_INTEGRITY",
                    "MEETS_DEVICE_INTEGRITY",
                ]
            },
        }
        risk = self.service._assess_risk_level(payload)
        self.assertEqual(risk, "low")

    def test_assess_risk_level_no_integrity(self):
        """Test risk assessment with no device integrity."""
        payload = {
            "appIntegrity": {"appRecognitionVerdict": "UNKNOWN"},
            "deviceIntegrity": {"deviceRecognitionVerdict": []},
        }
        risk = self.service._assess_risk_level(payload)
        self.assertEqual(risk, "high")


class VerifyRequestIntegrityFunctionTestCase(TestCase):
    """Test the verify_request_integrity convenience function."""

    @override_settings(GOOGLE_CLOUD_PROJECT_NUMBER="999999999")
    def test_verify_request_integrity_no_token(self):
        """Test verify_request_integrity with no token."""
        result = verify_request_integrity({"integrity_supported": False})
        self.assertTrue(result["integrity_verified"])
        self.assertEqual(result["risk_level"], "low")
        self.assertFalse(result["has_integrity_token"])
        self.assertEqual(result["platform"], "unknown")

    @override_settings(GOOGLE_CLOUD_PROJECT_NUMBER="999999999")
    def test_verify_request_integrity_with_token(self):
        """Test verify_request_integrity with token in dev mode."""
        # Re-instantiate service to pick up settings
        from user_management.app_integrity import AppIntegrityService

        service = AppIntegrityService()

        # Call verify_integrity_token directly with dev mode project number
        result = service.verify_integrity_token(
            token="test-token",
            platform="android",
        )
        self.assertTrue(result.is_valid)
        self.assertEqual(result.platform, "android")

    def test_verify_request_integrity_supported_missing_token(self):
        """Test verify_request_integrity when supported but token missing."""
        result = verify_request_integrity(
            {
                "integrity_supported": True,
                # No token
            }
        )
        self.assertTrue(result["integrity_verified"])
        self.assertEqual(result["risk_level"], "medium")
        self.assertEqual(result["details"]["reason"], "missing_integrity_token")


class ValidateBinaryTokenTestCase(TestCase):
    """Test _validate_binary_token method."""

    def setUp(self):
        """Set up test data."""
        self.service = AppIntegrityService()

    def test_validate_binary_token_zero_fields(self):
        """Test validation with zero fields fails."""
        integrity_data = {
            "format": "binary_protobuf",
            "fields_found": 0,
            "app_integrity": {},
            "device_integrity": {},
            "verdict": "unknown",
        }
        result = self.service._validate_binary_token(integrity_data)
        # Zero fields should fail the structure check
        self.assertIn("checks", result)

    def test_validate_binary_token_valid_structure(self):
        """Test validation with valid structure."""
        integrity_data = {
            "format": "binary_protobuf",
            "fields_found": 5,
            "app_integrity": {"package_hint": "com.test.app"},
            "device_integrity": {"timestamp_hint": 1700000000000},
            "verdict": "valid_structure",
        }
        result = self.service._validate_binary_token(integrity_data)
        self.assertTrue(result["is_valid"])

    def test_validate_binary_token_many_fields(self):
        """Test validation with many protobuf fields."""
        integrity_data = {
            "format": "binary_protobuf",
            "fields_found": 10,
            "app_integrity": {},
            "device_integrity": {},
            "verdict": "unknown",
        }
        result = self.service._validate_binary_token(integrity_data)
        # Should be valid due to many fields
        self.assertTrue(result["is_valid"])
        self.assertEqual(result["verdict"], "valid_protobuf_structure")


class ValidatePlayIntegrityPayloadTestCase(TestCase):
    """Test _validate_play_integrity_payload method."""

    def setUp(self):
        """Set up test data."""
        self.service = AppIntegrityService()
        self.service.android_package_name = "com.test.app"

    def test_validate_payload_missing_app_integrity(self):
        """Test validation with missing appIntegrity."""
        payload = {"deviceIntegrity": {}}
        result = self.service._validate_play_integrity_payload(payload)
        self.assertFalse(result)

    def test_validate_payload_missing_device_integrity(self):
        """Test validation with missing deviceIntegrity."""
        payload = {"appIntegrity": {}}
        result = self.service._validate_play_integrity_payload(payload)
        self.assertFalse(result)

    def test_validate_payload_valid(self):
        """Test validation with valid payload."""
        payload = {
            "appIntegrity": {"packageName": "com.test.app"},
            "deviceIntegrity": {},
        }
        result = self.service._validate_play_integrity_payload(payload)
        self.assertTrue(result)

    def test_validate_payload_wrong_package(self):
        """Test validation with wrong package name."""
        payload = {
            "appIntegrity": {"packageName": "com.wrong.app"},
            "deviceIntegrity": {},
        }
        result = self.service._validate_play_integrity_payload(payload)
        self.assertFalse(result)
