from django.urls import path
from . import views

app_name = 'admin_dashboard'

urlpatterns = [
    # Authentication
    path('login/', views.dashboard_login, name='dashboard_login'),
    path('logout/', views.dashboard_logout, name='dashboard_logout'),

    # Dashboard home
    path('', views.dashboard_home, name='dashboard_home'),

    # Show management
    path('shows/', views.show_list, name='show_list'),
    path('shows/create/', views.show_create, name='show_create'),
    path('shows/<int:show_id>/', views.show_detail, name='show_detail'),
    path('shows/<int:show_id>/edit/', views.show_edit, name='show_edit'),

    # Episode management
    path('shows/<int:show_id>/episodes/create/',
         views.episode_create, name='episode_create'),
    path('episodes/<int:episode_id>/', views.episode_detail, name='episode_detail'),
    path('episodes/<int:episode_id>/edit/', views.episode_edit, name='episode_edit'),

    # Video upload API endpoints
    path('episodes/<int:episode_id>/generate-upload-url/',
         views.generate_upload_url, name='generate_upload_url'),
    path('episodes/<int:episode_id>/refresh-status/',
         views.refresh_video_status, name='refresh_video_status'),
    path('episodes/<int:episode_id>/preview-url/',
         views.generate_preview_url, name='generate_preview_url'),

    # Audio track management API endpoints
    path('episodes/<int:episode_id>/add-audio-track/',
         views.add_audio_track, name='add_audio_track'),
    path('episodes/<int:episode_id>/audio-tracks/<int:track_id>/remove/',
         views.remove_audio_track, name='remove_audio_track'),
    path('episodes/<int:episode_id>/audio-tracks/<int:track_id>/set-default/',
         views.set_default_audio_track, name='set_default_audio_track'),
    path('episodes/<int:episode_id>/refresh-audio-tracks/',
         views.refresh_audio_tracks, name='refresh_audio_tracks'),

    # Webhook endpoints for Cloudflare notifications
    path('episodes/<int:episode_id>/video-webhook/',
         views.video_upload_webhook, name='video_upload_webhook'),

    # Analytics AJAX endpoints
    path('ajax/realtime-analytics/', views.get_realtime_analytics, name='realtime_analytics'),
    path('ajax/analytics-charts/', views.get_analytics_chart_data, name='analytics_charts'),
]
