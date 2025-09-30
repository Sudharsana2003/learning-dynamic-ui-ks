"""
Analytics URL patterns
"""

from django.urls import path
from . import views
from . import api_views

app_name = 'analytics'

urlpatterns = [
    # Dashboard views
    path('', views.analytics_dashboard, name='dashboard'),
    path('episode/<int:episode_id>/', views.episode_analytics_detail, name='episode_detail'),
    path('user/<int:user_id>/', views.user_analytics_detail, name='user_detail'),
    path('retention/', views.retention_analysis, name='retention'),

    # Frontend API endpoints
    path('api/events/', api_views.AnalyticsEventAPIView.as_view(), name='log_event'),
    path('api/dashboard/', api_views.DashboardMetricsAPIView.as_view(), name='dashboard_api'),
    path('api/realtime/', api_views.RealtimeStatsAPIView.as_view(), name='realtime_api'),
    path('api/top-content/', api_views.TopContentAPIView.as_view(), name='top_content'),
    path('api/video/quality-choice/',
         api_views.QualityChoiceAnalyticsView.as_view(), name='quality_choice'),

    # Legacy API endpoints (if needed)
    path('api/legacy/dashboard/', views.DashboardMetricsAPI.as_view(),
         name='legacy_dashboard_api'),
    path('api/legacy/engagement/', views.UserEngagementAPI.as_view(), name='legacy_engagement'),

    # AJAX endpoints for admin dashboard
    path('ajax/realtime-stats/', views.get_realtime_stats, name='realtime_stats'),
    path('ajax/refresh-metrics/', views.refresh_metrics, name='refresh_metrics'),
]
