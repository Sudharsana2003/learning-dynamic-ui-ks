import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional

logger = logging.getLogger(__name__)


@dataclass
class OTPSendResponse:
    """Standardized response for OTP send operations."""

    success: bool
    verification_id: str
    phone_number: str
    message: str
    timeout: int = 60
    transaction_id: Optional[str] = None
    error_code: Optional[str] = None
    raw_response: Optional[dict] = None


@dataclass
class OTPVerifyResponse:
    """Standardized response for OTP verify operations."""

    success: bool
    status: str  # 'approved', 'pending', 'expired', 'failed', 'max_attempts'
    phone_number: str
    message: str
    error_code: Optional[str] = None
    raw_response: Optional[dict] = None


class OTPProviderBase(ABC):
    """
    Abstract base class for OTP providers.

    Implementations must provide:
    - send_otp(): Send OTP to a phone number
    - verify_otp(): Verify an OTP code
    - provider_name: String identifier for logging
    """

    @abstractmethod
    def send_otp(self, phone_number: str, country_code: str = None) -> OTPSendResponse:
        """
        Send OTP to the given phone number.

        Args:
            phone_number: Phone number (with or without country code)
            country_code: Country code (optional, e.g., '91', '+91')

        Returns:
            OTPSendResponse with verification details
        """
        pass

    @abstractmethod
    def verify_otp(
        self, verification_id: str, otp_code: str, phone_number: str = None
    ) -> OTPVerifyResponse:
        """
        Verify the OTP code.

        Args:
            verification_id: Verification ID from send_otp response
            otp_code: User-submitted OTP code
            phone_number: Phone number (optional, for providers that require it)

        Returns:
            OTPVerifyResponse with verification status
        """
        pass

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Return the provider name for logging."""
        pass

    def _normalize_phone_number(
        self, phone_number: str, country_code: str = None
    ) -> str:
        """
        Normalize phone number to E.164 format.

        Examples:
            - ('9876543210', '91') -> '+919876543210'
            - ('+919876543210', None) -> '+919876543210'
            - ('919876543210', None) -> '+919876543210'
        """
        phone = phone_number.strip().replace(" ", "").replace("-", "")

        if phone.startswith("+"):
            return phone

        if country_code:
            code = country_code.lstrip("+")
            # Always prepend country code to local number. Do not attempt to detect
            # whether the local number already contains the country code — local numbers
            # can start with the same digits (e.g. India local 9126354286 starts with 91).
            return f"+{code}{phone}"

        return f"+{phone}" if not phone.startswith("+") else phone
