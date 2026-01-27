from rest_framework.routers import DefaultRouter

from django.urls import include, path

from user_management.views.auth_viewset import (
    check_user_exists_view,
    delete_account_view,
    get_user_profile,
    send_otp_view,
    token_refresh_view,
    update_language,
    update_theme,
    update_user_profile,
    validate_token_view,
    verify_otp_view,
)
from user_management.views.ticket_viewset import UserTicketViewSet
from user_management.views.web_support_views import create_web_support_ticket

# Router for ViewSets
router = DefaultRouter()
router.register(r"tickets", UserTicketViewSet, basename="ticket")

urlpatterns = [
    path("send_otp/", send_otp_view, name="send-otp"),
    path("verify_otp/", verify_otp_view, name="verify-otp"),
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
    # Web support form (anonymous, rate-limited)
    path("support/web/", create_web_support_ticket, name="create-web-support-ticket"),
    # Include router URLs
    path("", include(router.urls)),
]
