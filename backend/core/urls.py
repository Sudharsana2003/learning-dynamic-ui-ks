from django.conf import settings
from django.conf.urls.static import static
from django.urls import include, path

from core.api_views import list_feature_flags
from core.views import ping_pong

urlpatterns = [
    # Ping Pong API endpoint
    path("api/ping/", ping_pong, name="ping_pong"),
    path("api/feature-flags/", list_feature_flags, name="list_feature_flags"),
    path("api/user/", include("user_management.urls")),
    path("api/user/", include("support_tickets.urls")),
    # User-facing video streaming and progress APIs
    path("api/user_progress/", include("user_progress.urls")),
    path("api/payments/", include("payment_integration.urls")),
    # Admin content management
    path("api/contents/", include("contents.urls")),
    path("api/languages/", include("language.urls")),
    path("api/notifications/", include("notification.urls")),
    # Translation API with caching
    path("api/translations/", include("translations.urls")),
    # Analytics and metrics API
    path("api/analytics/", include("analytics.urls")),
    # Rewards system
    path("api/rewards/", include("rewards.urls")),
    # Daily check-in system
    path("api/daily-checkin/", include("daily_checkin.urls")),
    # Admin Dashboard for Content Management (Internal Only)
    path("dashboard/", include("admin_dashboard.urls")),
    path("", include("coin_management.urls")),
]

# Conditionally add admin URLs if admin is enabled
if "django.contrib.admin" in settings.INSTALLED_APPS:
    from django.contrib import admin

    urlpatterns.insert(0, path("admin/", admin.site.urls))


if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
