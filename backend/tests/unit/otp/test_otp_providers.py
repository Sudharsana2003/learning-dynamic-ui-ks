"""
Unit tests for OTP providers (base + Twilio Verify + Message Central).
"""

from unittest.mock import MagicMock, patch

from django.test import TestCase, override_settings

from otp.providers.base import OTPProviderBase, OTPSendResponse, OTPVerifyResponse
from otp.providers.twilio import TwilioVerifyProvider

# ---------------------------------------------------------------------------
# Helpers / concrete stub for abstract base
# ---------------------------------------------------------------------------


class _ConcreteProvider(OTPProviderBase):
    """Minimal concrete implementation used to test base-class helpers."""

    @property
    def provider_name(self) -> str:
        return "test_provider"

    def send_otp(self, phone_number, country_code=None):  # pragma: no cover
        pass

    def verify_otp(
        self, verification_id, otp_code, phone_number=None
    ):  # pragma: no cover
        pass


# ---------------------------------------------------------------------------
# OTPSendResponse / OTPVerifyResponse dataclass tests
# ---------------------------------------------------------------------------


class OTPSendResponseTest(TestCase):

    def test_success_response(self):
        resp = OTPSendResponse(
            success=True,
            verification_id="VE123",
            phone_number="+919876543210",
            message="SUCCESS",
        )
        self.assertTrue(resp.success)
        self.assertEqual(resp.verification_id, "VE123")
        self.assertEqual(resp.timeout, 60)  # default
        self.assertIsNone(resp.transaction_id)
        self.assertIsNone(resp.error_code)
        self.assertIsNone(resp.raw_response)

    def test_failure_response_with_error_code(self):
        resp = OTPSendResponse(
            success=False,
            verification_id="",
            phone_number="+919876543210",
            message="Config error",
            error_code="CONFIG_ERROR",
        )
        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "CONFIG_ERROR")

    def test_full_response(self):
        raw = {"sid": "VE123", "status": "pending"}
        resp = OTPSendResponse(
            success=True,
            verification_id="VE123",
            phone_number="+919876543210",
            message="SUCCESS",
            timeout=600,
            transaction_id="VE123",
            raw_response=raw,
        )
        self.assertEqual(resp.timeout, 600)
        self.assertEqual(resp.transaction_id, "VE123")
        self.assertEqual(resp.raw_response, raw)


class OTPVerifyResponseTest(TestCase):

    def test_approved_response(self):
        resp = OTPVerifyResponse(
            success=True,
            status="approved",
            phone_number="+919876543210",
            message="OTP verified successfully",
        )
        self.assertTrue(resp.success)
        self.assertEqual(resp.status, "approved")
        self.assertIsNone(resp.error_code)

    def test_failed_response(self):
        resp = OTPVerifyResponse(
            success=False,
            status="failed",
            phone_number="+919876543210",
            message="Invalid OTP",
            error_code="INVALID_OTP",
        )
        self.assertFalse(resp.success)
        self.assertEqual(resp.status, "failed")
        self.assertEqual(resp.error_code, "INVALID_OTP")


# ---------------------------------------------------------------------------
# OTPProviderBase._normalize_phone_number tests
# ---------------------------------------------------------------------------


class NormalizePhoneNumberTest(TestCase):

    def setUp(self):
        self.provider = _ConcreteProvider()

    def test_already_e164(self):
        self.assertEqual(
            self.provider._normalize_phone_number("+919876543210"),
            "+919876543210",
        )

    def test_with_country_code_separate(self):
        self.assertEqual(
            self.provider._normalize_phone_number("9876543210", "91"),
            "+919876543210",
        )

    def test_with_plus_country_code(self):
        self.assertEqual(
            self.provider._normalize_phone_number("9876543210", "+91"),
            "+919876543210",
        )

    def test_number_already_includes_country_code(self):
        # Bare numbers (no '+') are always treated as local — country code is always
        # prepended. Callers must pass only the local number, not a concatenated string.
        self.assertEqual(
            self.provider._normalize_phone_number("919876543210", "91"),
            "+91919876543210",
        )

    def test_no_country_code_adds_plus(self):
        result = self.provider._normalize_phone_number("919876543210")
        self.assertTrue(result.startswith("+"))

    def test_strips_spaces_and_dashes(self):
        self.assertEqual(
            self.provider._normalize_phone_number("+91 98765-43210"),
            "+919876543210",
        )


# ---------------------------------------------------------------------------
# TwilioVerifyProvider — configuration validation
# ---------------------------------------------------------------------------

FULL_TWILIO_SETTINGS = {
    "TWILIO_ACCOUNT_SID": "AC" + "a" * 32,
    "TWILIO_AUTH_TOKEN": "test_auth_token",
    "TWILIO_VERIFY_SERVICE_SID": "VA" + "b" * 32,
}

EMPTY_TWILIO_SETTINGS = {
    "TWILIO_ACCOUNT_SID": "",
    "TWILIO_AUTH_TOKEN": "",
    "TWILIO_VERIFY_SERVICE_SID": "",
}


class TwilioProviderConfigTest(TestCase):

    @override_settings(**FULL_TWILIO_SETTINGS)
    def test_provider_name(self):
        provider = TwilioVerifyProvider()
        self.assertEqual(provider.provider_name, "twilio_verify")

    @override_settings(**FULL_TWILIO_SETTINGS)
    def test_loads_settings(self):
        provider = TwilioVerifyProvider()
        self.assertEqual(
            provider.account_sid, FULL_TWILIO_SETTINGS["TWILIO_ACCOUNT_SID"]
        )
        self.assertEqual(provider.auth_token, FULL_TWILIO_SETTINGS["TWILIO_AUTH_TOKEN"])
        self.assertEqual(
            provider.service_sid, FULL_TWILIO_SETTINGS["TWILIO_VERIFY_SERVICE_SID"]
        )

    @override_settings(**EMPTY_TWILIO_SETTINGS)
    def test_send_otp_returns_config_error_when_not_configured(self):
        provider = TwilioVerifyProvider()
        resp = provider.send_otp("+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "CONFIG_ERROR")

    @override_settings(**EMPTY_TWILIO_SETTINGS)
    def test_verify_otp_returns_config_error_when_not_configured(self):
        provider = TwilioVerifyProvider()
        resp = provider.verify_otp("VE123", "123456", "+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "CONFIG_ERROR")


# ---------------------------------------------------------------------------
# TwilioVerifyProvider.send_otp — HTTP interaction tests
# ---------------------------------------------------------------------------


class TwilioSendOTPTest(TestCase):

    def _make_provider(self):
        with override_settings(**FULL_TWILIO_SETTINGS):
            return TwilioVerifyProvider()

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_send_otp_success(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 201
        mock_resp.json.return_value = {"sid": "VEabc123", "status": "pending"}
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        resp = provider.send_otp("9876543210", "91")

        self.assertTrue(resp.success)
        self.assertEqual(resp.verification_id, "VEabc123")
        self.assertEqual(resp.phone_number, "+919876543210")
        self.assertEqual(resp.timeout, 600)
        self.assertEqual(resp.transaction_id, "VEabc123")
        mock_post.assert_called_once()

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_send_otp_normalizes_phone_number(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 201
        mock_resp.json.return_value = {"sid": "VEabc123", "status": "pending"}
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        provider.send_otp("+919876543210")

        call_kwargs = mock_post.call_args
        sent_data = (
            call_kwargs[1]["data"] if "data" in call_kwargs[1] else call_kwargs[0][1]
        )
        self.assertEqual(sent_data["To"], "+919876543210")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_send_otp_known_error_code_returns_friendly_message(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 400
        mock_resp.json.return_value = {
            "code": 60203,
            "message": "Max send attempts reached",
        }
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        resp = provider.send_otp("+919876543210")

        self.assertFalse(resp.success)
        self.assertIn("Maximum send attempts", resp.message)
        self.assertEqual(resp.error_code, "60203")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_send_otp_unknown_error_code_returns_raw_message(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 500
        mock_resp.json.return_value = {
            "code": 99999,
            "message": "Internal server error",
        }
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        resp = provider.send_otp("+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.message, "Internal server error")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_send_otp_timeout(self, mock_post):
        import requests as req_lib

        mock_post.side_effect = req_lib.Timeout()

        provider = TwilioVerifyProvider()
        resp = provider.send_otp("+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "TIMEOUT")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_send_otp_network_error(self, mock_post):
        import requests as req_lib

        mock_post.side_effect = req_lib.ConnectionError("Connection refused")

        provider = TwilioVerifyProvider()
        resp = provider.send_otp("+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "NETWORK_ERROR")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_send_otp_unexpected_exception(self, mock_post):
        mock_post.side_effect = RuntimeError("Unexpected error")

        provider = TwilioVerifyProvider()
        resp = provider.send_otp("+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "EXCEPTION")


# ---------------------------------------------------------------------------
# TwilioVerifyProvider.verify_otp — HTTP interaction tests
# ---------------------------------------------------------------------------


class TwilioVerifyOTPTest(TestCase):

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_verify_otp_success(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "status": "approved",
            "valid": True,
            "to": "+919876543210",
        }
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        resp = provider.verify_otp("VEabc123", "123456", "+919876543210")

        self.assertTrue(resp.success)
        self.assertEqual(resp.status, "approved")
        self.assertEqual(resp.phone_number, "+919876543210")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_verify_otp_prefers_phone_number_over_sid(self, mock_post):
        """Phone number should be sent as 'To' when provided."""
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "status": "approved",
            "valid": True,
            "to": "+919876543210",
        }
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        provider.verify_otp("VEabc123", "123456", phone_number="+919876543210")

        call_data = mock_post.call_args[1]["data"]
        self.assertIn("To", call_data)
        self.assertNotIn("VerificationSid", call_data)

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_verify_otp_uses_sid_when_no_phone(self, mock_post):
        """VerificationSid should be used when no phone number provided."""
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "status": "approved",
            "valid": True,
            "to": "+919876543210",
        }
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        provider.verify_otp("VEabc123", "123456")

        call_data = mock_post.call_args[1]["data"]
        self.assertIn("VerificationSid", call_data)
        self.assertNotIn("To", call_data)

    @override_settings(**FULL_TWILIO_SETTINGS)
    def test_verify_otp_no_phone_no_sid_returns_error(self):
        provider = TwilioVerifyProvider()
        resp = provider.verify_otp("", "123456", phone_number=None)

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "INVALID_PARAMS")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_verify_otp_wrong_code_returns_pending(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "status": "pending",
            "valid": False,
            "to": "+919876543210",
        }
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        resp = provider.verify_otp("VEabc123", "000000", "+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.status, "pending")
        self.assertIn("Invalid OTP", resp.message)

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_verify_otp_max_attempts(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "status": "max_attempts_reached",
            "valid": False,
            "to": "+919876543210",
        }
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        resp = provider.verify_otp("VEabc123", "000000", "+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.status, "max_attempts")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_verify_otp_expired_returns_404(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 404
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        resp = provider.verify_otp("VEabc123", "123456", "+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.status, "expired")
        self.assertEqual(resp.error_code, "NOT_FOUND")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_verify_otp_server_error(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 500
        mock_resp.json.return_value = {"code": 50001, "message": "Server error"}
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        resp = provider.verify_otp("VEabc123", "123456", "+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.status, "failed")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_verify_otp_timeout(self, mock_post):
        import requests as req_lib

        mock_post.side_effect = req_lib.Timeout()

        provider = TwilioVerifyProvider()
        resp = provider.verify_otp("VEabc123", "123456", "+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "TIMEOUT")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_verify_otp_network_error(self, mock_post):
        import requests as req_lib

        mock_post.side_effect = req_lib.ConnectionError("Connection refused")

        provider = TwilioVerifyProvider()
        resp = provider.verify_otp("VEabc123", "123456", "+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "NETWORK_ERROR")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_verify_otp_unexpected_exception(self, mock_post):
        mock_post.side_effect = RuntimeError("Unexpected error")

        provider = TwilioVerifyProvider()
        resp = provider.verify_otp("VEabc123", "123456", "+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "EXCEPTION")

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_verify_otp_approved_but_valid_false(self, mock_post):
        """status=approved but valid=False should not succeed."""
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "status": "approved",
            "valid": False,
            "to": "+919876543210",
        }
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        resp = provider.verify_otp("VEabc123", "123456", "+919876543210")

        # Requires BOTH status=approved AND valid=True
        self.assertFalse(resp.success)

    @override_settings(**FULL_TWILIO_SETTINGS)
    @patch("otp.providers.twilio.requests.post")
    def test_verify_otp_non_json_error_body(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 503
        mock_resp.json.side_effect = ValueError("No JSON")
        mock_resp.text = "Service Unavailable"
        mock_post.return_value = mock_resp

        provider = TwilioVerifyProvider()
        resp = provider.verify_otp("VEabc123", "123456", "+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.status, "failed")


# ===========================================================================
# MessageCentralProvider tests
# ===========================================================================

from otp.providers.message_central import MessageCentralProvider  # noqa: E402

MC_SETTINGS = {
    "MSG_CENTRAL_CUSTOMER_ID": "C-TESTCUSTOMER",
    "MSG_CENTRAL_PASSWORD": "test_password_123",
}

TOKEN_RESPONSE = {"token": "test-auth-token-abc"}


# ---------------------------------------------------------------------------
# MessageCentralProvider._generate_token
# ---------------------------------------------------------------------------


class MessageCentralTokenTest(TestCase):

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.get")
    def test_generate_token_success(self, mock_get):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = TOKEN_RESPONSE
        mock_get.return_value = mock_resp

        provider = MessageCentralProvider()
        token = provider._generate_token()

        self.assertEqual(token, "test-auth-token-abc")
        mock_get.assert_called_once()

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.get")
    def test_generate_token_api_failure(self, mock_get):
        mock_resp = MagicMock()
        mock_resp.status_code = 401
        mock_resp.text = "Unauthorized"
        mock_get.return_value = mock_resp

        provider = MessageCentralProvider()
        token = provider._generate_token()

        self.assertIsNone(token)

    @override_settings(MSG_CENTRAL_CUSTOMER_ID="C-TEST", MSG_CENTRAL_PASSWORD="")
    def test_generate_token_missing_password_returns_none(self):
        provider = MessageCentralProvider()
        token = provider._generate_token()

        self.assertIsNone(token)

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.get")
    def test_generate_token_network_error(self, mock_get):
        import requests as req_lib

        mock_get.side_effect = req_lib.ConnectionError("refused")

        provider = MessageCentralProvider()
        token = provider._generate_token()

        self.assertIsNone(token)


# ---------------------------------------------------------------------------
# MessageCentralProvider._extract_country_code
# ---------------------------------------------------------------------------


class MessageCentralExtractCountryCodeTest(TestCase):

    def setUp(self):
        with override_settings(**MC_SETTINGS):
            self.provider = MessageCentralProvider()

    def test_e164_india(self):
        code, number = self.provider._extract_country_code("+919876543210")
        self.assertEqual(code, "91")
        self.assertEqual(number, "9876543210")

    def test_e164_kenya(self):
        code, number = self.provider._extract_country_code("+254712345678")
        self.assertEqual(code, "254")
        self.assertEqual(number, "712345678")

    def test_plain_india_with_prefix(self):
        # Bare numbers without '+' are treated as local — no prefix stripping.
        # The view now passes local numbers directly, so this case is a local number.
        code, number = self.provider._extract_country_code("919876543210")
        self.assertEqual(code, "91")
        self.assertEqual(number, "919876543210")

    def test_plain_local_defaults_to_india(self):
        # No known country code prefix -> defaults to '91'
        code, number = self.provider._extract_country_code("9876543210")
        self.assertEqual(code, "91")
        self.assertEqual(number, "9876543210")

    def test_strips_spaces_and_dashes(self):
        code, number = self.provider._extract_country_code("+91 98765-43210")
        self.assertEqual(code, "91")
        self.assertEqual(number, "9876543210")


# ---------------------------------------------------------------------------
# MessageCentralProvider.send_otp
# ---------------------------------------------------------------------------


class MessageCentralSendOTPTest(TestCase):

    def _mock_token(self, mock_get):
        mock_get.return_value = MagicMock(
            status_code=200,
            json=MagicMock(return_value=TOKEN_RESPONSE),
        )

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.post")
    @patch("otp.providers.message_central.requests.get")
    def test_send_otp_success(self, mock_get, mock_post):
        self._mock_token(mock_get)
        mock_post.return_value = MagicMock(
            status_code=200,
            json=MagicMock(
                return_value={
                    "responseCode": 200,
                    "data": {
                        "verificationId": "V123",
                        "timeout": "60.0",
                        "transactionId": "T456",
                    },
                }
            ),
        )

        provider = MessageCentralProvider()
        resp = provider.send_otp("9876543210", "91")

        self.assertTrue(resp.success)
        self.assertEqual(resp.verification_id, "V123")
        self.assertEqual(resp.phone_number, "+919876543210")
        self.assertEqual(resp.timeout, 60)
        self.assertEqual(resp.transaction_id, "T456")
        self.assertEqual(resp.message, "SUCCESS")

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.post")
    @patch("otp.providers.message_central.requests.get")
    def test_send_otp_request_already_exists(self, mock_get, mock_post):
        self._mock_token(mock_get)
        mock_post.return_value = MagicMock(
            status_code=200,
            json=MagicMock(
                return_value={
                    "responseCode": 400,
                    "message": "REQUEST_ALREADY_EXISTS",
                    "data": {"verificationId": "V999", "timeout": "120.0"},
                }
            ),
        )

        provider = MessageCentralProvider()
        resp = provider.send_otp("9876543210", "91")

        self.assertTrue(resp.success)
        self.assertEqual(resp.verification_id, "V999")
        self.assertEqual(resp.message, "REQUEST_ALREADY_EXISTS")
        self.assertEqual(resp.timeout, 120)

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.post")
    @patch("otp.providers.message_central.requests.get")
    def test_send_otp_bare_number_treated_as_local(self, mock_get, mock_post):
        """Bare numbers (no '+') are passed through as-is — the view always sends
        the local number directly, so no country-code stripping is performed."""
        self._mock_token(mock_get)
        mock_post.return_value = MagicMock(
            status_code=200,
            json=MagicMock(
                return_value={
                    "responseCode": 200,
                    "data": {"verificationId": "V1", "timeout": "60.0"},
                }
            ),
        )

        provider = MessageCentralProvider()
        provider.send_otp("9876543210", "91")

        call_params = mock_post.call_args[1]["data"]
        self.assertEqual(call_params["mobileNumber"], "9876543210")
        self.assertEqual(call_params["countryCode"], "91")

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.post")
    @patch("otp.providers.message_central.requests.get")
    def test_send_otp_failure_response(self, mock_get, mock_post):
        self._mock_token(mock_get)
        mock_post.return_value = MagicMock(
            status_code=200,
            json=MagicMock(
                return_value={
                    "responseCode": 500,
                    "message": "INTERNAL_ERROR",
                }
            ),
        )

        provider = MessageCentralProvider()
        resp = provider.send_otp("9876543210", "91")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "500")
        self.assertEqual(resp.message, "INTERNAL_ERROR")

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.get")
    def test_send_otp_auth_fails(self, mock_get):
        mock_get.return_value = MagicMock(status_code=401, text="Unauthorized")

        provider = MessageCentralProvider()
        resp = provider.send_otp("9876543210", "91")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "AUTH_FAILED")

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.post")
    @patch("otp.providers.message_central.requests.get")
    def test_send_otp_network_error(self, mock_get, mock_post):
        import requests as req_lib

        self._mock_token(mock_get)
        mock_post.side_effect = req_lib.ConnectionError("refused")

        provider = MessageCentralProvider()
        resp = provider.send_otp("9876543210", "91")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "NETWORK_ERROR")

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.post")
    @patch("otp.providers.message_central.requests.get")
    def test_send_otp_unexpected_exception(self, mock_get, mock_post):
        self._mock_token(mock_get)
        mock_post.side_effect = RuntimeError("boom")

        provider = MessageCentralProvider()
        resp = provider.send_otp("9876543210", "91")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "EXCEPTION")

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.post")
    @patch("otp.providers.message_central.requests.get")
    def test_send_otp_auto_extracts_country_code(self, mock_get, mock_post):
        """When country_code=None, should auto-extract from phone number."""
        self._mock_token(mock_get)
        mock_post.return_value = MagicMock(
            status_code=200,
            json=MagicMock(
                return_value={
                    "responseCode": 200,
                    "data": {"verificationId": "V1", "timeout": "60.0"},
                }
            ),
        )

        provider = MessageCentralProvider()
        provider.send_otp("+919876543210", country_code=None)

        call_params = mock_post.call_args[1]["data"]
        self.assertEqual(call_params["countryCode"], "91")
        self.assertEqual(call_params["mobileNumber"], "9876543210")


# ---------------------------------------------------------------------------
# MessageCentralProvider.verify_otp
# ---------------------------------------------------------------------------


class MessageCentralVerifyOTPTest(TestCase):

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.get")
    def test_verify_otp_success(self, mock_get):
        token_resp = MagicMock(
            status_code=200, json=MagicMock(return_value=TOKEN_RESPONSE)
        )
        verify_resp = MagicMock(
            status_code=200,
            json=MagicMock(return_value={"responseCode": 200, "message": "Verified"}),
        )
        mock_get.side_effect = [token_resp, verify_resp]

        provider = MessageCentralProvider()
        resp = provider.verify_otp("V123", "654321", "+919876543210")

        self.assertTrue(resp.success)
        self.assertEqual(resp.status, "approved")
        self.assertEqual(resp.phone_number, "+919876543210")

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.get")
    def test_verify_otp_invalid_code_702(self, mock_get):
        token_resp = MagicMock(
            status_code=200, json=MagicMock(return_value=TOKEN_RESPONSE)
        )
        verify_resp = MagicMock(
            status_code=200,
            json=MagicMock(
                return_value={"responseCode": 702, "message": "OTP Expired"}
            ),
        )
        mock_get.side_effect = [token_resp, verify_resp]

        provider = MessageCentralProvider()
        resp = provider.verify_otp("V123", "000000", "+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.status, "expired")
        self.assertEqual(resp.error_code, "702")

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.get")
    def test_verify_otp_invalid_code_705(self, mock_get):
        token_resp = MagicMock(
            status_code=200, json=MagicMock(return_value=TOKEN_RESPONSE)
        )
        verify_resp = MagicMock(
            status_code=200,
            json=MagicMock(
                return_value={"responseCode": 705, "message": "Invalid OTP"}
            ),
        )
        mock_get.side_effect = [token_resp, verify_resp]

        provider = MessageCentralProvider()
        resp = provider.verify_otp("V123", "000000")

        self.assertFalse(resp.success)
        self.assertEqual(resp.status, "failed")
        self.assertEqual(resp.error_code, "705")

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.get")
    def test_verify_otp_unknown_error_code(self, mock_get):
        token_resp = MagicMock(
            status_code=200, json=MagicMock(return_value=TOKEN_RESPONSE)
        )
        verify_resp = MagicMock(
            status_code=200,
            json=MagicMock(return_value={"responseCode": 999, "message": "Unknown"}),
        )
        mock_get.side_effect = [token_resp, verify_resp]

        provider = MessageCentralProvider()
        resp = provider.verify_otp("V123", "000000")

        self.assertFalse(resp.success)
        self.assertEqual(resp.status, "failed")

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.get")
    def test_verify_otp_auth_fails(self, mock_get):
        mock_get.return_value = MagicMock(status_code=401, text="Unauthorized")

        provider = MessageCentralProvider()
        resp = provider.verify_otp("V123", "654321")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "AUTH_FAILED")

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.get")
    def test_verify_otp_network_error(self, mock_get):
        import requests as req_lib

        token_resp = MagicMock(
            status_code=200, json=MagicMock(return_value=TOKEN_RESPONSE)
        )
        mock_get.side_effect = [token_resp, req_lib.ConnectionError("refused")]

        provider = MessageCentralProvider()
        resp = provider.verify_otp("V123", "654321", "+919876543210")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "NETWORK_ERROR")

    @override_settings(**MC_SETTINGS)
    @patch("otp.providers.message_central.requests.get")
    def test_verify_otp_unexpected_exception(self, mock_get):
        token_resp = MagicMock(
            status_code=200, json=MagicMock(return_value=TOKEN_RESPONSE)
        )
        mock_get.side_effect = [token_resp, RuntimeError("boom")]

        provider = MessageCentralProvider()
        resp = provider.verify_otp("V123", "654321")

        self.assertFalse(resp.success)
        self.assertEqual(resp.error_code, "EXCEPTION")
