import base64
import logging

import requests

from django.conf import settings

from .base import OTPProviderBase, OTPSendResponse, OTPVerifyResponse

logger = logging.getLogger(__name__)


class MessageCentralProvider(OTPProviderBase):
    """
    Message Central OTP provider implementation.

    Uses Message Central's Verify API for sending and validating OTPs.
    Documentation: https://www.messagecentral.com/en-in/product/verify-now/api

    Required settings:
    - MSG_CENTRAL_CUSTOMER_ID: Message Central customer ID
    - MSG_CENTRAL_PASSWORD: Message Central password (base64-encoded before sending)
    """

    BASE_URL = "https://cpaas.messagecentral.com"

    def __init__(self):
        self.customer_id = getattr(settings, "MSG_CENTRAL_CUSTOMER_ID", "")
        self.password = getattr(settings, "MSG_CENTRAL_PASSWORD", "")

    @property
    def provider_name(self) -> str:
        return "message_central"

    def _generate_token(self) -> str:
        """Generate auth token for Message Central API."""
        if not self.password:
            logger.error(f"[{self.provider_name}] MSG_CENTRAL_PASSWORD not configured")
            return None

        base64_string = base64.b64encode(self.password.encode("utf-8")).decode("utf-8")
        url = f"{self.BASE_URL}/auth/v1/authentication/token"
        params = {"customerId": self.customer_id, "key": base64_string, "scope": "NEW"}

        try:
            response = requests.get(url, params=params, timeout=30)
            if response.status_code == 200:
                return response.json().get("token")
            logger.error(
                f"[{self.provider_name}] Failed to generate token: {response.text}"
            )
            return None
        except requests.RequestException as e:
            logger.exception(f"[{self.provider_name}] Error generating token: {e}")
            return None

    def _extract_country_code(self, phone_number: str) -> tuple:
        """
        Extract country code and local number from phone number.

        Country codes are loaded from OTPSettings (admin-configurable).
        Only used when the phone number is in E.164 format (starts with '+').

        Returns:
            tuple: (country_code, local_number)
        """
        from otp.models import OTPSettings

        phone = phone_number.strip().replace(" ", "").replace("-", "")

        # Load from DB so admins can update without a code deploy.
        # Order matters: longer codes must appear before shorter ones to avoid
        # partial matches (e.g. '254' before '25').
        country_codes = OTPSettings.get_country_codes()

        if phone.startswith("+"):
            phone_without_plus = phone[1:]
            for code in country_codes:
                if phone_without_plus.startswith(code):
                    return code, phone_without_plus[len(code) :]
            # Unknown country code - return first 2-3 digits as code
            return phone_without_plus[:2], phone_without_plus[2:]

        # Phone doesn't start with + — treat as a local number.
        # Do not strip any prefix: local numbers can start with the same digits
        # as a country code (e.g. India local 9126354286 starts with 91).
        return "91", phone

    def send_otp(self, phone_number: str, country_code: str = None) -> OTPSendResponse:
        """Send OTP via Message Central."""
        auth_token = self._generate_token()
        if not auth_token:
            return OTPSendResponse(
                success=False,
                verification_id="",
                phone_number=phone_number,
                message="Failed to authenticate with provider",
                error_code="AUTH_FAILED",
            )

        # Clean phone number
        phone_clean = phone_number.replace(" ", "").replace("-", "")

        # Extract country code if not provided
        if not country_code:
            country_code, phone_clean = self._extract_country_code(phone_clean)
        else:
            # Remove + if present in country code
            country_code = country_code.lstrip("+")
            # Only strip country code prefix if phone is full E.164 (starts with +).
            # Do not strip for bare local numbers — they can start with the same digits
            # as the country code (e.g. India local 9126354286 starts with 91).
            if phone_clean.startswith("+"):
                phone_clean = phone_clean[1:]  # strip leading +
                if phone_clean.startswith(country_code):
                    phone_clean = phone_clean[len(country_code) :]

        url = f"{self.BASE_URL}/verification/v3/send"
        params = {
            "countryCode": country_code,
            "mobileNumber": phone_clean,
            "flowType": "SMS",
            "otpLength": "6",
        }
        headers = {"authToken": auth_token}

        logger.info(
            f"[{self.provider_name}] Sending OTP: countryCode={country_code}, phone={phone_clean}"
        )

        try:
            response = requests.post(url, data=params, headers=headers, timeout=30)
            response_data = response.json()

            if response.status_code == 200 and response_data.get("responseCode") == 200:
                data = response_data.get("data", {})
                # Handle timeout as float string (e.g., "60.0") from Message Central
                timeout_value = data.get("timeout", 60)
                timeout_int = int(float(timeout_value)) if timeout_value else 60
                return OTPSendResponse(
                    success=True,
                    verification_id=str(data.get("verificationId", "")),
                    phone_number=f"+{country_code}{phone_clean}",
                    message="SUCCESS",
                    timeout=timeout_int,
                    transaction_id=data.get("transactionId"),
                    raw_response=response_data,
                )

            # Handle REQUEST_ALREADY_EXISTS as partial success
            if response_data.get("message") == "REQUEST_ALREADY_EXISTS":
                data = response_data.get("data", {})
                timeout_value = data.get("timeout", 60)
                timeout_int = int(float(timeout_value)) if timeout_value else 60
                return OTPSendResponse(
                    success=True,
                    verification_id=str(data.get("verificationId", "")),
                    phone_number=f"+{country_code}{phone_clean}",
                    message="REQUEST_ALREADY_EXISTS",
                    timeout=timeout_int,
                    transaction_id=data.get("transactionId"),
                    raw_response=response_data,
                )

            return OTPSendResponse(
                success=False,
                verification_id="",
                phone_number=f"+{country_code}{phone_clean}",
                message=response_data.get("message", "Failed to send OTP"),
                error_code=str(response_data.get("responseCode", "UNKNOWN")),
                raw_response=response_data,
            )

        except requests.RequestException as e:
            logger.exception(f"[{self.provider_name}] Network error sending OTP: {e}")
            return OTPSendResponse(
                success=False,
                verification_id="",
                phone_number=phone_number,
                message=f"Network error: {str(e)}",
                error_code="NETWORK_ERROR",
            )
        except Exception as e:
            logger.exception(f"[{self.provider_name}] Error sending OTP: {e}")
            return OTPSendResponse(
                success=False,
                verification_id="",
                phone_number=phone_number,
                message=str(e),
                error_code="EXCEPTION",
            )

    def verify_otp(
        self, verification_id: str, otp_code: str, phone_number: str = None
    ) -> OTPVerifyResponse:
        """Verify OTP via Message Central."""
        auth_token = self._generate_token()
        if not auth_token:
            return OTPVerifyResponse(
                success=False,
                status="failed",
                phone_number=phone_number or "",
                message="Failed to authenticate with provider",
                error_code="AUTH_FAILED",
            )

        url = f"{self.BASE_URL}/verification/v3/validateOtp"
        params = {
            "verificationId": verification_id,
            "code": otp_code,
        }
        headers = {"authToken": auth_token}

        logger.info(
            f"[{self.provider_name}] Verifying OTP for verification_id={verification_id}"
        )

        try:
            response = requests.get(url, params=params, headers=headers, timeout=30)
            response_data = response.json()

            response_code = response_data.get("responseCode")

            if response_code == 200:
                return OTPVerifyResponse(
                    success=True,
                    status="approved",
                    phone_number=phone_number or "",
                    message="OTP verified successfully",
                    raw_response=response_data,
                )

            # Map error codes to status
            status_map = {
                702: "expired",
                705: "failed",
                505: "failed",
            }

            return OTPVerifyResponse(
                success=False,
                status=status_map.get(response_code, "failed"),
                phone_number=phone_number or "",
                message=response_data.get("message", "OTP verification failed"),
                error_code=str(response_code),
                raw_response=response_data,
            )

        except requests.RequestException as e:
            logger.exception(f"[{self.provider_name}] Network error verifying OTP: {e}")
            return OTPVerifyResponse(
                success=False,
                status="failed",
                phone_number=phone_number or "",
                message=f"Network error: {str(e)}",
                error_code="NETWORK_ERROR",
            )
        except Exception as e:
            logger.exception(f"[{self.provider_name}] Error verifying OTP: {e}")
            return OTPVerifyResponse(
                success=False,
                status="failed",
                phone_number=phone_number or "",
                message=str(e),
                error_code="EXCEPTION",
            )
