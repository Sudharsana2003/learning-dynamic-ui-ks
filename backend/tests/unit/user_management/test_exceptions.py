"""
Pytest unit tests for user_management/exceptions.py.

Tests cover:
- Custom exception handler for deactivated users
- Standard exception passthrough
- Various authentication failure scenarios
"""

from unittest.mock import Mock, patch

import pytest
from rest_framework.exceptions import AuthenticationFailed, NotFound

from user_management.exceptions import custom_exception_handler


class TestCustomExceptionHandler:
    """Test custom_exception_handler() function"""

    @pytest.fixture
    def mock_context(self):
        """Create a mock context for exception handler"""
        return {"view": Mock(), "request": Mock()}

    def test_returns_none_for_unhandled_exception(self, mock_context):
        """Test that unhandled exceptions return None"""
        exc = Exception("Unhandled error")

        with patch("user_management.exceptions.exception_handler", return_value=None):
            result = custom_exception_handler(exc, mock_context)

        assert result is None

    def test_passthrough_for_non_auth_exception(self, mock_context):
        """Test non-authentication exceptions pass through unchanged"""
        exc = NotFound("Resource not found")
        mock_response = Mock()
        mock_response.data = {"detail": "Not found."}

        with patch(
            "user_management.exceptions.exception_handler",
            return_value=mock_response,
        ):
            result = custom_exception_handler(exc, mock_context)

        assert result == mock_response
        assert result.data == {"detail": "Not found."}

    def test_handles_deactivated_user_by_code(self, mock_context):
        """Test handling authentication failure with account_deactivated code"""
        exc = AuthenticationFailed("Account is deactivated")
        exc.default_code = "account_deactivated"

        mock_response = Mock()
        mock_response.data = {"detail": "Account is deactivated"}

        with patch(
            "user_management.exceptions.exception_handler",
            return_value=mock_response,
        ):
            result = custom_exception_handler(exc, mock_context)

        assert result.data["code"] == "account_deactivated"
        assert "deactivated" in result.data["detail"].lower()

    def test_handles_deactivated_user_by_message(self, mock_context):
        """Test handling authentication failure with deactivated in message"""
        exc = AuthenticationFailed("Your account has been deactivated")

        mock_response = Mock()
        mock_response.data = {"detail": "Your account has been deactivated"}

        with patch(
            "user_management.exceptions.exception_handler",
            return_value=mock_response,
        ):
            result = custom_exception_handler(exc, mock_context)

        assert result.data["code"] == "account_deactivated"

    def test_handles_user_inactive_response_code(self, mock_context):
        """Test handling response with user_inactive code"""
        exc = AuthenticationFailed("User inactive")

        mock_response = Mock()
        mock_response.data = {"detail": "User inactive", "code": "user_inactive"}

        with patch(
            "user_management.exceptions.exception_handler",
            return_value=mock_response,
        ):
            result = custom_exception_handler(exc, mock_context)

        assert result.data["code"] == "account_deactivated"

    def test_regular_auth_failure_unchanged(self, mock_context):
        """Test regular authentication failures pass through unchanged"""
        exc = AuthenticationFailed("Invalid token")

        mock_response = Mock()
        mock_response.data = {"detail": "Invalid token"}

        with patch(
            "user_management.exceptions.exception_handler",
            return_value=mock_response,
        ):
            result = custom_exception_handler(exc, mock_context)

        # Should not be modified (no deactivation related keywords)
        assert result.data == {"detail": "Invalid token"}
