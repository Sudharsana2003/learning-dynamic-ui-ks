import base64
import logging

from django.conf import settings
import requests
from rest_framework_simplejwt.tokens import RefreshToken

logger = logging.getLogger(__name__)

MESSAGE_CENTRAL_BASE_URL = "https://cpaas.messagecentral.com"


class MessageCentralError(Exception):
    """
    Exception for Message Central API errors.
    
    Attributes:
        message: User-friendly error message
        status_code: HTTP status code to return to client
        internal_message: Detailed error for logging (hidden from users)
    """
    def __init__(self, message, status_code=500, internal_message=None):
        self.message = message
        self.status_code = status_code
        self.internal_message = internal_message or message
        super().__init__(self.message)


# Known Message Central error codes that are user errors (4xx)
USER_ERROR_CODES = {
    702: "Invalid OTP code. Please try again.",
    705: "OTP has expired. Please request a new one.",
    505: "Too many verification attempts. Please try again later.",
    706: "Invalid verification ID.",
    707: "Verification already completed.",
}

# Error messages from Message Central that indicate user errors
USER_ERROR_MESSAGES = {
    "REQUEST_ALREADY_EXISTS": "OTP already sent. Please wait before requesting again.",
    "INVALID_MOBILE_NUMBER": "Invalid phone number format.",
    "INVALID_COUNTRY_CODE": "Invalid country code.",
    "MOBILE_NUMBER_BLOCKED": "This phone number is blocked.",
    "OTP_EXPIRED": "OTP has expired. Please request a new one.",
    "OTP_INVALID": "Invalid OTP code. Please try again.",
    "WRONG_OTP_PROVIDED": "Invalid OTP code. Please try again.",
    "VERIFICATION_NOT_FOUND": "Verification session not found. Please request a new OTP.",
    "MAX_ATTEMPTS_EXCEEDED": "Too many attempts. Please try again later.",
}

# Error messages from Message Central that are server-side issues (hide from user)
SERVER_ERROR_MESSAGES = [
    "INSUFFICIENT_CREDITS",
    "insufficient credits",
    "ACCOUNT_SUSPENDED",
    "UNAUTHORIZED",
    "SERVICE_UNAVAILABLE",
]


def classify_message_central_error(response):
    """
    Classifies a Message Central error response and returns appropriate error info.
    
    Returns:
        tuple: (user_message, status_code, internal_message)
    """
    try:
        data = response.json()
        response_code = data.get("responseCode")
        message = data.get("message", "")
        
        # Check for server-side errors first (hide from user)
        message_lower = message.lower() if message else ""
        for server_error in SERVER_ERROR_MESSAGES:
            if server_error.lower() in message_lower:
                return (
                    "Internal server error.",
                    500,
                    f"Message Central server issue: {message}"
                )
        
        # Check if it's a known user error by response code
        if response_code in USER_ERROR_CODES:
            return (
                USER_ERROR_CODES[response_code],
                400,
                f"Message Central error code {response_code}: {message}"
            )
        
        # Check if it's a known user error by message
        if message in USER_ERROR_MESSAGES:
            return (
                USER_ERROR_MESSAGES[message],
                400,
                f"Message Central message: {message}"
            )
        
        # 4xx from Message Central typically means client/auth error
        if 400 <= response.status_code < 500:
            user_message = message if message else "Request failed. Please try again."
            return (
                user_message,
                response.status_code,
                f"Message Central 4xx error: {response.status_code} - {message}"
            )
        
        # 5xx or unknown errors - internal server error (hide details)
        return (
            "Internal server error.",
            500,
            f"Message Central server error: {response.status_code} - {response.text[:200]}"
        )
        
    except Exception as e:
        # JSON parsing failed - treat as server error
        return (
            "Internal server error.",
            500,
            f"Failed to parse Message Central response: {str(e)}"
        )


def get_otp_from_message_central(country_code, phone_number):
    """
    Requests OTP from Message Central API.
    
    Returns:
        Response object on success
        
    Raises:
        MessageCentralError: On network or configuration errors
    """
    auth_token = getattr(settings, "MSG_CENTRAL_AUTH_TOKEN", None)
    
    if not auth_token:
        logger.error("MSG_CENTRAL_AUTH_TOKEN not configured")
        raise MessageCentralError(
            message="Internal server error.",
            status_code=500,
            internal_message="MSG_CENTRAL_AUTH_TOKEN not configured in settings"
        )
    
    url = f"{MESSAGE_CENTRAL_BASE_URL}/verification/v3/send"

    params = {
        "countryCode": country_code,
        "mobileNumber": phone_number,
        "flowType": "SMS",
        "otpLength": "6",
    }

    headers = {
        "authToken": auth_token,
    }
    
    try:
        response = requests.post(url, data=params, headers=headers)
        return response
    except requests.RequestException as e:
        logger.error(f"Message Central request error: {str(e)}")
        raise MessageCentralError(
            message="Internal server error.",
            status_code=500,
            internal_message=f"Message Central request exception: {str(e)}"
        )


def validate_otp_by_message_central(verification_id, otp_code):
    """
    Validates OTP with Message Central API.
    
    Returns:
        Response object on success
        
    Raises:
        MessageCentralError: On network or configuration errors
    """
    auth_token = getattr(settings, "MSG_CENTRAL_AUTH_TOKEN", None)
    
    if not auth_token:
        logger.error("MSG_CENTRAL_AUTH_TOKEN not configured")
        raise MessageCentralError(
            message="Internal server error.",
            status_code=500,
            internal_message="MSG_CENTRAL_AUTH_TOKEN not configured in settings"
        )
    
    url = f"{MESSAGE_CENTRAL_BASE_URL}/verification/v3/validateOtp"

    params = {
        "verificationId": verification_id,
        "code": otp_code,
    }
    headers = {
        "authToken": auth_token,
    }
    
    try:
        response = requests.get(url, params=params, headers=headers)
        return response
    except requests.RequestException as e:
        logger.error(f"Message Central request error during validation: {str(e)}")
        raise MessageCentralError(
            message="Internal server error.",
            status_code=500,
            internal_message=f"Message Central request exception: {str(e)}"
        )


def get_tokens_for_user(user):
    refresh = RefreshToken.for_user(user)
    return {
        "refresh": str(refresh),
        "access": str(refresh.access_token),
    }
