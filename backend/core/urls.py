"""
URL configuration for core project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.2/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""

from django.conf import settings
from django.conf.urls.static import static
from django.urls import include, path

urlpatterns = [
    path("api/user/", include("user_management.urls")),
    # User-facing video streaming and progress APIs
    path("api/user_progress/", include("user_progress.urls")),
    path("api/payments/", include("payment_integration.urls")),
    # Admin content management
    path("api/contents/", include("contents.urls")),
    path("api/languages/", include("language.urls")),
    path("api/notifications/", include("notification.urls")),
    # Admin Dashboard for Content Management (Internal Only)
    path("dashboard/", include("admin_dashboard.urls")),
    # Analytics and metrics
    path("analytics/", include("analytics.urls")),
    path("", include("coin_management.urls")),
]

# Conditionally add admin URLs if admin is enabled
if "django.contrib.admin" in settings.INSTALLED_APPS:
    from django.contrib import admin

    urlpatterns.insert(0, path("admin/", admin.site.urls))


if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
