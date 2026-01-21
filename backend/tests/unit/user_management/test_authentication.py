"""
Pytest unit tests for user_management/authentication.py.

Tests cover:
- IsActiveUser permission class
- CustomJWTAuthentication class
- Deactivated user handling
"""

from unittest.mock import Mock, patch

import pytest
from rest_framework.exceptions import AuthenticationFailed

from user_management.authentication import CustomJWTAuthentication, IsActiveUser


class TestIsActiveUserPermission:
    """Test IsActiveUser permission class"""

    @pytest.fixture
    def permission(self):
        """Create IsActiveUser permission instance"""
        return IsActiveUser()

    @pytest.fixture
    def mock_view(self):
        """Create a mock view"""
        return Mock()

    def test_allows_unauthenticated_request(self, permission, mock_view):
        """Test unauthenticated requests pass through"""
        request = Mock()
        request.user = None

        result = permission.has_permission(request, mock_view)
        assert result is True

    def test_allows_anonymous_user(self, permission, mock_view):
        """Test anonymous (is_authenticated=False) users pass through"""
        request = Mock()
        request.user.is_authenticated = False

        result = permission.has_permission(request, mock_view)
        assert result is True

    def test_allows_active_user(self, permission, mock_view):
        """Test active authenticated users are allowed"""
        request = Mock()
        request.user.is_authenticated = True
        request.user.is_active = True

        result = permission.has_permission(request, mock_view)
        assert result is True

    def test_denies_inactive_user(self, permission, mock_view):
        """Test inactive users are denied"""
        request = Mock()
        request.user.is_authenticated = True
        request.user.is_active = False

        result = permission.has_permission(request, mock_view)
        assert result is False

    def test_permission_message(self, permission):
        """Test permission has correct error message"""
        assert "deactivated" in permission.message.lower()
        assert "contact support" in permission.message.lower()


class TestCustomJWTAuthentication:
    """Test CustomJWTAuthentication class"""

    @pytest.fixture
    def auth(self):
        """Create CustomJWTAuthentication instance"""
        return CustomJWTAuthentication()

    def test_returns_active_user(self, auth):
        """Test active user is returned successfully"""
        mock_user = Mock()
        mock_user.is_active = True
        mock_token = Mock()

        with patch.object(
            CustomJWTAuthentication.__bases__[0],
            "get_user",
            return_value=mock_user,
        ):
            result = auth.get_user(mock_token)

        assert result == mock_user

    def test_raises_for_inactive_user(self, auth):
        """Test inactive user raises AuthenticationFailed"""
        mock_user = Mock()
        mock_user.is_active = False
        mock_token = Mock()

        with patch.object(
            CustomJWTAuthentication.__bases__[0],
            "get_user",
            return_value=mock_user,
        ):
            with pytest.raises(AuthenticationFailed) as exc_info:
                auth.get_user(mock_token)

        assert "deactivated" in str(exc_info.value).lower()
        assert exc_info.value.default_code == "account_deactivated"

    def test_reraises_parent_exception(self, auth):
        """Test exceptions from parent class are re-raised"""
        mock_token = Mock()

        with patch.object(
            CustomJWTAuthentication.__bases__[0],
            "get_user",
            side_effect=AuthenticationFailed("Token is invalid"),
        ):
            with pytest.raises(AuthenticationFailed) as exc_info:
                auth.get_user(mock_token)

        assert "Token is invalid" in str(exc_info.value)
