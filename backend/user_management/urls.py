from django.urls import path

from .views import (
    check_user_exists_view,
    send_otp_view,
    update_language,
    verify_otp_view,
)

urlpatterns = [
    path("send_otp/", send_otp_view, name="send-otp"),
    path("verify_otp/", verify_otp_view, name="verify-otp"),
    path("check_user_exists/", check_user_exists_view, name="check-user-exists"),
    path("update_language/", update_language, name="update-language"),
]
