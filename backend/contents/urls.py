# Admin and CMS URL patterns for content management
# User-facing video streaming URLs are in user_progress module
# Note: Admin endpoints are accessible via Django admin panel at /admin/
from django.urls import path

from .views import (
    EpisodeDetailAPIView,
    GenreListAPIView,
    ShowSeasonsAPIView,
    get_show_rating_stats,
    rate_show,
    toggle_trailer_like,
)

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
    path(
        "trailers/<int:trailer_id>/like/",
        toggle_trailer_like,
        name="trailer-toggle-like",
    ),
    # Rating endpoints
    path(
        "shows/<int:show_id>/rating/",
        get_show_rating_stats,
        name="show-rating-stats",
    ),
    path(
        "shows/<int:show_id>/rate/",
        rate_show,
        name="rate-show",
    ),
]
