from rest_framework.routers import DefaultRouter

from django.urls import include, path

from .views import (
    EpisodeLanguageSwitchView,
    EpisodePlaybackView,
    EpisodeUnlockViewSet,
    EpisodeVideoStreamView,
    FollowingShowsActionsViewSet,
    FollowingShowsView,
    HomeScreenView,
    ReserveShowView,
    SearchView,
    TrailerPlaybackView,
    TrailerVideoStreamView,
    UserProgressStatsView,
    UserVideoHistoryView,
    VideoProgressBatchTrackingView,
    VideoProgressTrackingView,
    VideoQualitiesView,
    continue_watching_episodes,
    continue_watching_series,
    get_episodes_list,
    get_trailers_list,
    next_episode_to_watch,
    update_watch_progress,
    watch_again_episodes,
    watch_again_series,
)

# DRF Router for ViewSet-based endpoints
router = DefaultRouter()
router.register(r"unlocks", EpisodeUnlockViewSet, basename="episode-unlock")
router.register(
    r"following/actions", FollowingShowsActionsViewSet, basename="following-actions"
)

urlpatterns = [
    # API endpoints for episode unlocks (ViewSet)
    path("", include(router.urls)),
    # Following shows endpoint
    path("following/shows/", FollowingShowsView.as_view(), name="following_shows"),
    # User-facing content discovery endpoints
    path("home/", HomeScreenView.as_view(), name="home_screen"),
    path("home/section/", HomeScreenView.as_view(), name="home_section"),
    path("reserve/", ReserveShowView.as_view(), name="reserve_show"),
    path("search/", SearchView.as_view(), name="search"),
    # User progress analytics
    path("stats/", UserProgressStatsView.as_view(), name="user_progress_stats"),
    # === VIDEO ACCESS & STREAMING ENDPOINTS ===
    # Primary video streaming access (POST: generate signed URLs)
    path(
        "video/stream/", EpisodeVideoStreamView.as_view(), name="episode_video_stream"
    ),
    # Language switching for episodes (POST: new stream URL with different language)
    path(
        "video/switch-language/",
        EpisodeLanguageSwitchView.as_view(),
        name="episode_language_switch",
    ),
    # Episode playback data (GET: metadata + access control)
    path(
        "video/playback/<int:episode_id>/",
        EpisodePlaybackView.as_view(),
        name="episode_playback",
    ),
    # Video progress tracking (POST: analytics)
    path(
        "video/progress/<int:episode_id>/",
        VideoProgressTrackingView.as_view(),
        name="video_progress",
    ),
    # Batch video progress tracking (POST: batch analytics)
    path(
        "video/progress/batch/<int:episode_id>/",
        VideoProgressBatchTrackingView.as_view(),
        name="video_progress_batch",
    ),
    # User video history (GET: viewing history)
    path("video/history/", UserVideoHistoryView.as_view(), name="user_video_history"),
    # Video quality options (GET: available qualities)
    path("video/qualities/", VideoQualitiesView.as_view(), name="video_qualities"),
    # === TRAILER STREAMING ENDPOINTS ===
    # Trailer playback metadata (GET: metadata)
    path(
        "video/trailer/playback/<int:trailer_id>/",
        TrailerPlaybackView.as_view(),
        name="trailer_playback",
    ),
    # Trailer streaming access (POST: generate signed URLs)
    path(
        "video/trailer/stream/",
        TrailerVideoStreamView.as_view(),
        name="trailer_video_stream",
    ),
    path("show/<int:show_id>/episodes/", get_episodes_list, name="show-episodes"),
    path("show/<int:show_id>/trailers/", get_trailers_list, name="show-trailers"),
    # Continue Watching API endpoints
    path(
        "continue-watching/episodes/",
        continue_watching_episodes,
        name="continue-watching-episodes",
    ),
    path(
        "continue-watching/series/",
        continue_watching_series,
        name="continue-watching-series",
    ),
    path("watch-progress/update/", update_watch_progress, name="update-watch-progress"),
    path(
        "show/<int:show_id>/next-episode/",
        next_episode_to_watch,
        name="next-episode-to-watch",
    ),
    # Watch Again API endpoints
    path("watch-again/episodes/", watch_again_episodes, name="watch-again-episodes"),
    path("watch-again/series/", watch_again_series, name="watch-again-series"),
]
