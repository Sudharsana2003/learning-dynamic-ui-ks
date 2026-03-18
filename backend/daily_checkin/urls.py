"""URL configuration for daily_checkin app"""

from django.urls import path

from . import views

app_name = "daily_checkin"

urlpatterns = [
    # Check-in operations
    path("checkin/", views.perform_checkin, name="perform_checkin"),
    path("status/", views.get_checkin_status, name="get_status"),
    # Rewards configuration
    path("rewards/", views.get_reward_config, name="reward_config"),
    # Reminder notifications (Azure Function trigger)
    path(
        "send-reminders/",
        views.send_checkin_reminders,
        name="send_checkin_reminders",
    ),
]
