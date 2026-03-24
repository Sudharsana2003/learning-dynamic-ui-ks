from rest_framework.routers import DefaultRouter

from django.urls import include, path

from user_management.views.auth_viewset import (
    apple_auth_view,
    check_email_exists_view,
    check_user_exists_view,
    delete_account_view,
    get_user_profile,
    google_auth_view,
    send_email_otp_view,
    send_otp_view,
    token_refresh_view,
    update_language,
    update_theme,
    update_user_profile,
    validate_token_view,
    verify_email_otp_view,
    verify_otp_view,
)
from user_management.views.version_viewset import AppVersionViewSet

# Router for ViewSets
router = DefaultRouter()
router.register(r"version", AppVersionViewSet, basename="version")

urlpatterns = [
    path("send_otp/", send_otp_view, name="send-otp"),
    path("verify_otp/", verify_otp_view, name="verify-otp"),
    path("apple_auth/", apple_auth_view, name="apple-auth"),
    path("google_auth/", google_auth_view, name="google-auth"),
    # Email authentication
    path("check_email_exists/", check_email_exists_view, name="check-email-exists"),
    path("send_email_otp/", send_email_otp_view, name="send-email-otp"),
    path("verify_email_otp/", verify_email_otp_view, name="verify-email-otp"),
    # Standard endpoints
    path("check_user_exists/", check_user_exists_view, name="check-user-exists"),
    path("update_language/", update_language, name="update-language"),
    path("update_theme/", update_theme, name="update-theme"),
    path("profile/", get_user_profile, name="get-user-profile"),
    path("profile/update/", update_user_profile, name="update-user-profile"),
    path("validate_token/", validate_token_view, name="validate-token"),
    path("delete_account/", delete_account_view, name="delete-account"),
    # Unified token refresh (server enforces integrity based on feature flag)
    path("token/refresh/", token_refresh_view, name="token-refresh"),
    # Include router URLs
    path("", include(router.urls)),
]
