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
from rest_framework_simplejwt.settings import api_settings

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
    """Test CustomJWTAuthentication class.

    Uses real token dicts and mocked user_model to avoid patching
    super().get_user() which is unreliable across Python versions.
    """

    @pytest.fixture
    def auth(self):
        """Create CustomJWTAuthentication instance"""
        return CustomJWTAuthentication()

    @pytest.fixture
    def mock_model(self):
        """Create a mock user model for DB-free tests.

        Handles chained ORM calls like objects.select_related().get()
        by making get() always return from the same mock regardless of chain.
        """
        model = Mock()
        model.DoesNotExist = Exception
        # Mock the queryset chain so .get() works at any depth
        model.objects.get = Mock()
        model.objects.select_related.return_value.get = model.objects.get
        return model

    @pytest.fixture
    def valid_token(self):
        """Create a subscriptable token with the required user_id claim."""
        return {api_settings.USER_ID_CLAIM: 1}

    def test_returns_active_user(self, auth, mock_model, valid_token):
        """Test active user is returned successfully"""
        mock_user = Mock(is_active=True)
        mock_model.objects.get.return_value = mock_user
        auth.user_model = mock_model

        result = auth.get_user(valid_token)

        assert result == mock_user

    def test_raises_for_inactive_user(self, auth, mock_model, valid_token):
        """Test inactive user raises AuthenticationFailed with custom message"""
        mock_user = Mock(is_active=False)
        mock_model.objects.get.return_value = mock_user
        auth.user_model = mock_model

        # Disable parent's built-in active check so our custom handler runs
        with patch(
            "rest_framework_simplejwt.authentication.api_settings"
        ) as mock_settings:
            mock_settings.USER_ID_CLAIM = api_settings.USER_ID_CLAIM
            mock_settings.USER_ID_FIELD = api_settings.USER_ID_FIELD
            mock_settings.CHECK_USER_IS_ACTIVE = False
            mock_settings.CHECK_REVOKE_TOKEN = False

            with pytest.raises(AuthenticationFailed) as exc_info:
                auth.get_user(valid_token)

        assert "deactivated" in str(exc_info.value).lower()
        assert exc_info.value.default_code == "account_deactivated"

    def test_reraises_parent_exception(self, auth):
        """Test exceptions from parent class are re-raised"""
        # Empty token causes parent to raise InvalidToken (KeyError on user_id claim)
        with pytest.raises(AuthenticationFailed) as exc_info:
            auth.get_user({})

        assert "user identification" in str(exc_info.value).lower()
