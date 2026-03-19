import logging

import requests
from requests.auth import HTTPBasicAuth

from django.conf import settings

from .base import OTPProviderBase, OTPSendResponse, OTPVerifyResponse

logger = logging.getLogger(__name__)


class TwilioVerifyProvider(OTPProviderBase):
    """
    Twilio Verify API provider implementation.

    Uses Twilio's Verify API for sending and validating OTPs.
    Documentation: https://www.twilio.com/docs/verify/api

    Required settings:
    - TWILIO_ACCOUNT_SID: Twilio Account SID
    - TWILIO_AUTH_TOKEN: Twilio Auth Token
    - TWILIO_VERIFY_SERVICE_SID: Twilio Verify Service SID (starts with 'VA')
    """

    BASE_URL = "https://verify.twilio.com/v2"

    def __init__(self):
        self.account_sid = getattr(settings, "TWILIO_ACCOUNT_SID", "")
        self.auth_token = getattr(settings, "TWILIO_AUTH_TOKEN", "")
        self.service_sid = getattr(settings, "TWILIO_VERIFY_SERVICE_SID", "")
        self._validate_config()

    def _validate_config(self):
        """Validate required configuration."""
        missing = []
        if not self.account_sid:
            missing.append("TWILIO_ACCOUNT_SID")
        if not self.auth_token:
            missing.append("TWILIO_AUTH_TOKEN")
        if not self.service_sid:
            missing.append("TWILIO_VERIFY_SERVICE_SID")

        if missing:
            logger.warning(
                f"[{self.provider_name}] Missing configuration: {', '.join(missing)}. "
                "Twilio Verify will not work until these are configured."
            )

    @property
    def provider_name(self) -> str:
        return "twilio_verify"

    def _get_auth(self) -> HTTPBasicAuth:
        """Get HTTP Basic Auth for Twilio API."""
        return HTTPBasicAuth(self.account_sid, self.auth_token)

    def send_otp(self, phone_number: str, country_code: str = None) -> OTPSendResponse:
        """
        Send OTP via Twilio Verify API.

        Twilio Verify requires E.164 format (e.g., +919876543210).
        The API handles OTP generation, sending, and expiry management.

        Args:
            phone_number: Phone number (with or without country code)
            country_code: Country code (optional, e.g., '91', '+91')

        Returns:
            OTPSendResponse with verification SID as verification_id
        """
        # Check configuration
        if not all([self.account_sid, self.auth_token, self.service_sid]):
            return OTPSendResponse(
                success=False,
                verification_id="",
                phone_number=phone_number,
                message="Twilio Verify is not properly configured",
                error_code="CONFIG_ERROR",
            )

        # Normalize phone number to E.164 format
        normalized_phone = self._normalize_phone_number(phone_number, country_code)

        url = f"{self.BASE_URL}/Services/{self.service_sid}/Verifications"
        data = {"To": normalized_phone, "Channel": "sms"}

        logger.info(f"[{self.provider_name}] Sending OTP to {normalized_phone}")

        try:
            response = requests.post(url, data=data, auth=self._get_auth(), timeout=30)

            # Twilio returns 201 on success
            if response.status_code == 201:
                response_data = response.json()
                verification_sid = response_data.get("sid", "")

                logger.info(
                    f"[{self.provider_name}] OTP sent successfully: "
                    f"verification_sid={verification_sid}, status={response_data.get('status')}"
                )

                return OTPSendResponse(
                    success=True,
                    verification_id=verification_sid,
                    phone_number=normalized_phone,
                    message="SUCCESS",
                    timeout=600,  # Twilio Verify default: 10 minutes
                    transaction_id=verification_sid,
                    raw_response=response_data,
                )

            # Handle errors
            try:
                error_data = response.json()
            except ValueError:
                error_data = {"message": response.text}

            error_code = str(error_data.get("code", response.status_code))
            error_message = error_data.get("message", "Failed to send OTP")

            # Map common Twilio error codes to user-friendly messages
            error_messages = {
                "60200": "Invalid phone number format",
                "60203": "Maximum send attempts reached. Please try again later.",
                "60205": "SMS is not supported for this phone number",
                "60208": "Too many requests. Please try again later.",
                "60212": "Invalid phone number for this region",
            }

            user_message = error_messages.get(error_code, error_message)

            logger.error(
                f"[{self.provider_name}] Failed to send OTP: "
                f"status={response.status_code}, code={error_code}, message={error_message}"
            )

            return OTPSendResponse(
                success=False,
                verification_id="",
                phone_number=normalized_phone,
                message=user_message,
                error_code=error_code,
                raw_response=error_data,
            )

        except requests.Timeout:
            logger.error(f"[{self.provider_name}] Request timeout sending OTP")
            return OTPSendResponse(
                success=False,
                verification_id="",
                phone_number=normalized_phone,
                message="Request timed out. Please try again.",
                error_code="TIMEOUT",
            )
        except requests.RequestException as e:
            logger.exception(f"[{self.provider_name}] Network error sending OTP: {e}")
            return OTPSendResponse(
                success=False,
                verification_id="",
                phone_number=normalized_phone,
                message="Unable to send OTP. Please check your connection and try again.",
                error_code="NETWORK_ERROR",
            )
        except Exception as e:
            logger.exception(f"[{self.provider_name}] Error sending OTP: {e}")
            return OTPSendResponse(
                success=False,
                verification_id="",
                phone_number=normalized_phone,
                message="Something went wrong. Please try again.",
                error_code="EXCEPTION",
            )

    def verify_otp(
        self, verification_id: str, otp_code: str, phone_number: str = None
    ) -> OTPVerifyResponse:
        """
        Verify OTP via Twilio Verify API.

        Twilio Verify supports verification using either:
        - VerificationSid: The SID returned from send_otp
        - To: The phone number in E.164 format

        Using phone_number (To) is more reliable across retry scenarios.

        Args:
            verification_id: Verification SID from send_otp response
            otp_code: User-submitted OTP code (4-10 characters)
            phone_number: Phone number (recommended for verification)

        Returns:
            OTPVerifyResponse with verification status
        """
        # Check configuration
        if not all([self.account_sid, self.auth_token, self.service_sid]):
            return OTPVerifyResponse(
                success=False,
                status="failed",
                phone_number=phone_number or "",
                message="Twilio Verify is not properly configured",
                error_code="CONFIG_ERROR",
            )

        url = f"{self.BASE_URL}/Services/{self.service_sid}/VerificationCheck"

        # Build request data
        data = {"Code": otp_code}

        # Prefer phone_number if provided (more reliable for verification)
        if phone_number:
            normalized_phone = self._normalize_phone_number(phone_number)
            data["To"] = normalized_phone
            log_identifier = f"phone={normalized_phone}"
        elif verification_id and verification_id != "demo-verification-id":
            data["VerificationSid"] = verification_id
            log_identifier = f"verification_id={verification_id}"
        else:
            return OTPVerifyResponse(
                success=False,
                status="failed",
                phone_number=phone_number or "",
                message="Either phone_number or verification_id is required",
                error_code="INVALID_PARAMS",
            )

        logger.info(f"[{self.provider_name}] Verifying OTP: {log_identifier}")

        try:
            response = requests.post(url, data=data, auth=self._get_auth(), timeout=30)

            # HTTP 200 for both valid and invalid OTP
            if response.status_code == 200:
                response_data = response.json()
                status = response_data.get("status", "failed")
                valid = response_data.get("valid", False)

                logger.info(
                    f"[{self.provider_name}] Verification result: "
                    f"status={status}, valid={valid}"
                )

                if status == "approved" and valid:
                    return OTPVerifyResponse(
                        success=True,
                        status="approved",
                        phone_number=response_data.get("to", phone_number or ""),
                        message="OTP verified successfully",
                        raw_response=response_data,
                    )

                # Map Twilio status to our standardized status
                status_map = {
                    "pending": "pending",  # Incorrect code submitted
                    "approved": "approved",
                    "canceled": "canceled",
                    "max_attempts_reached": "max_attempts",
                    "deleted": "expired",
                    "failed": "failed",
                    "expired": "expired",
                }

                # User-friendly messages for each status
                status_messages = {
                    "pending": "Invalid OTP code. Please try again.",
                    "canceled": "Verification was canceled. Please request a new OTP.",
                    "max_attempts": "Too many incorrect attempts. Please request a new OTP.",
                    "expired": "OTP has expired. Please request a new one.",
                    "failed": "Verification failed. Please try again.",
                }

                mapped_status = status_map.get(status, "failed")

                return OTPVerifyResponse(
                    success=False,
                    status=mapped_status,
                    phone_number=response_data.get("to", phone_number or ""),
                    message=status_messages.get(
                        mapped_status, f"Verification failed: {status}"
                    ),
                    raw_response=response_data,
                )

            # HTTP 404: Verification not found (expired, approved, or max attempts)
            if response.status_code == 404:
                logger.warning(
                    f"[{self.provider_name}] Verification not found: {log_identifier}"
                )
                return OTPVerifyResponse(
                    success=False,
                    status="expired",
                    phone_number=phone_number or "",
                    message="Verification not found. It may have expired or already been verified.",
                    error_code="NOT_FOUND",
                )

            # Other errors
            try:
                error_data = response.json()
            except ValueError:
                error_data = {"message": response.text}

            error_code = str(error_data.get("code", response.status_code))
            error_message = error_data.get("message", "OTP verification failed")

            logger.error(
                f"[{self.provider_name}] Failed to verify OTP: "
                f"status={response.status_code}, code={error_code}, message={error_message}"
            )

            return OTPVerifyResponse(
                success=False,
                status="failed",
                phone_number=phone_number or "",
                message=error_message,
                error_code=error_code,
                raw_response=error_data,
            )

        except requests.Timeout:
            logger.error(f"[{self.provider_name}] Request timeout verifying OTP")
            return OTPVerifyResponse(
                success=False,
                status="failed",
                phone_number=phone_number or "",
                message="Request timed out. Please try again.",
                error_code="TIMEOUT",
            )
        except requests.RequestException as e:
            logger.exception(f"[{self.provider_name}] Network error verifying OTP: {e}")
            return OTPVerifyResponse(
                success=False,
                status="failed",
                phone_number=phone_number or "",
                message="Unable to verify OTP. Please check your connection and try again.",
                error_code="NETWORK_ERROR",
            )
        except Exception as e:
            logger.exception(f"[{self.provider_name}] Error verifying OTP: {e}")
            return OTPVerifyResponse(
                success=False,
                status="failed",
                phone_number=phone_number or "",
                message="Something went wrong. Please try again.",
                error_code="EXCEPTION",
            )
