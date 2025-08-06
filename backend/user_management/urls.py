from django.urls import path
from .views import send_otp_view, verify_otp_view, check_user_exists_view

urlpatterns = [
    path('send_otp/', send_otp_view, name='send-otp'),
    path('verify_otp/', verify_otp_view, name='verify-otp'),
    path('check_user_exists/', check_user_exists_view, name='check_user_exists'),
]