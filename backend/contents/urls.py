# Admin and CMS URL patterns for content management
# User-facing video streaming URLs are in user_progress module
# Note: Admin endpoints are accessible via Django admin panel at /admin/
from django.urls import path

from .views import GenreListAPIView, EpisodeDetailAPIView
from .api_views import (
    EpisodeMetadataAPIView,
    EpisodeStreamAPIView,
    AudioTrackSelectionAPIView,
    AudioTrackListAPIView
)

urlpatterns = [
    # Basic content APIs
    path('genres/', GenreListAPIView.as_view(), name='genre-list'),
     # Episode detail (episodeId -> showId resolution)
     path('episodes/<int:episode_id>/detail/', EpisodeDetailAPIView.as_view(), name='episode-detail'),

    # Frontend-optimized episode APIs
    path('api/episodes/<int:episode_id>/metadata/',
         EpisodeMetadataAPIView.as_view(), name='episode-metadata'),
    path('api/episodes/<int:episode_id>/stream/',
         EpisodeStreamAPIView.as_view(), name='episode-stream'),
    path('api/episodes/<int:episode_id>/audio-track/',
         AudioTrackSelectionAPIView.as_view(), name='episode-audio-track'),
    path('api/episodes/<int:episode_id>/audio-tracks/',
         AudioTrackListAPIView.as_view(), name='episode-audio-tracks'),
]
