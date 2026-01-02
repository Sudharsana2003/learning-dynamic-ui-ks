"""
Custom exception handler for user management.
"""

from rest_framework.exceptions import AuthenticationFailed
from rest_framework.views import exception_handler


def custom_exception_handler(exc, context):
    """
    Custom exception handler that provides user-friendly error messages.

    Specifically handles deactivated user authentication failures.
    """
    # Call REST framework's default exception handler first
    response = exception_handler(exc, context)

    # Check if this is an authentication failure due to inactive user
    if response is not None and isinstance(exc, AuthenticationFailed):
        # Check if the error is about inactive user or has our custom code
        error_detail = str(exc.detail) if hasattr(exc, "detail") else ""
        error_code = getattr(exc, "default_code", None)

        if (
            error_code == "account_deactivated"
            or "deactivated" in error_detail.lower()
            or response.data.get("code") == "user_inactive"
        ):
            # Customize the error message for deactivated users
            response.data = {
                "detail": "Your account has been deactivated. Please contact support for assistance.",
                "code": "account_deactivated",
            }

    return response
