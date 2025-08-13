from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import views
from .views import (
    HomeScreenView, ReserveShowView, SearchView,
    EpisodeUnlockViewSet, UserProgressStatsView
)

# DRF Router for ViewSet-based endpoints
router = DefaultRouter()
router.register(r'unlocks', EpisodeUnlockViewSet, basename='episode-unlock')

urlpatterns = [
    # API endpoints for episode unlocks (ViewSet)
    path('', include(router.urls)),

    # User-facing content discovery endpoints
    path('home/', HomeScreenView.as_view(), name='home_screen'),
    path('reserve/', ReserveShowView.as_view(), name='reserve_show'),
    path('search/', SearchView.as_view(), name='search'),

    # User progress analytics
    path(
        'stats/', UserProgressStatsView.as_view(),
        name='user_progress_stats'
    ),
]
