from rest_framework.routers import DefaultRouter

from django.urls import include, path

from .views import (
    IssueCategoryListView,
    SupportTicketViewSet,
    create_web_support_ticket,
)

router = DefaultRouter()
router.register(r"tickets", SupportTicketViewSet, basename="support-ticket")

urlpatterns = [
    # Issue categories (public endpoint)
    path(
        "tickets/categories/", IssueCategoryListView.as_view(), name="issue-categories"
    ),
    # Web support form (anonymous, rate-limited)
    path("support/web/", create_web_support_ticket, name="create-web-support-ticket"),
    # Include router URLs for authenticated ticket management
    path("", include(router.urls)),
]
