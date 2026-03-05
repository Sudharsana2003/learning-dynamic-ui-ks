"""
Custom authentication classes and permissions for user management.
"""

from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import BasePermission
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.utils import get_md5_hash_password

from django.utils.translation import gettext_lazy as _


class IsActiveUser(BasePermission):
    """
    Permission class that checks if user account is active.

    Deactivated users will receive a clear error message when attempting API access.
    This permission should be used globally or on protected endpoints.
    """

    message = (
        "Your account has been deactivated. Please contact support for assistance."
    )

    def has_permission(self, request, view):
        # Allow unauthenticated requests (will be caught by IsAuthenticated)
        if not request.user or not request.user.is_authenticated:
            return True

        # Check if user is active
        return request.user.is_active


class CustomJWTAuthentication(JWTAuthentication):
    """
    Custom JWT authentication that eagerly loads UserPreference.

    Overrides get_user to use select_related('preference') so that any
    view accessing request.user.pref avoids an extra query.
    """

    def get_user(self, validated_token):
        """
        Fetch user with preference pre-loaded via select_related.

        Replaces the parent's plain .get() with a select_related query
        so request.user.pref never triggers an extra DB hit.
        """
        try:
            user_id = validated_token[api_settings.USER_ID_CLAIM]
        except KeyError:
            raise InvalidToken(_("Token contained no recognizable user identification"))

        try:
            user = self.user_model.objects.select_related(
                "preference",
                "preference__audio_language",
                "preference__app_language",
            ).get(**{api_settings.USER_ID_FIELD: user_id})
        except self.user_model.DoesNotExist:
            raise AuthenticationFailed(_("User not found"), code="user_not_found")

        if not user.is_active:
            exc = AuthenticationFailed(
                "Your account has been deactivated. Please contact support for assistance."
            )
            exc.default_code = "account_deactivated"
            raise exc

        if api_settings.CHECK_REVOKE_TOKEN:
            if validated_token.get(
                api_settings.REVOKE_TOKEN_CLAIM
            ) != get_md5_hash_password(user.password):
                raise AuthenticationFailed(
                    _("The user's password has been changed."),
                    code="password_changed",
                )

        return user
