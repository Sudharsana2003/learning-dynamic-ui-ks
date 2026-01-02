# Admin and CMS URL patterns for content management
# User-facing video streaming URLs are in user_progress module
# Note: Admin endpoints are accessible via Django admin panel at /admin/
from django.urls import path

from .views import EpisodeDetailAPIView, GenreListAPIView, ShowSeasonsAPIView

urlpatterns = [
    # Basic content APIs
    path("genres/", GenreListAPIView.as_view(), name="genre-list"),
    # Episode detail (episodeId -> showId resolution)
    path(
        "episodes/<int:episode_id>/detail/",
        EpisodeDetailAPIView.as_view(),
        name="episode-detail",
    ),
    # Show seasons and episodes
    path(
        "shows/<int:show_id>/seasons/",
        ShowSeasonsAPIView.as_view(),
        name="show-seasons",
    ),
]
