from django.db import models

from contents.models import Episode, Show
from user_management.models import CustomUser


class UserEpisodeUnlock(models.Model):
    """Enhanced user episode unlock tracking with coins and unlock methods"""

    UNLOCK_METHODS = [
        ("free", "Free Episode"),
        ("coins", "Purchased with Coins"),
        ("admin", "Admin Unlock"),
        ("promotion", "Promotional Unlock"),
    ]

    user = models.ForeignKey(CustomUser, on_delete=models.CASCADE)
    episode = models.ForeignKey(Episode, on_delete=models.CASCADE)
    coins_spent = models.PositiveIntegerField(default=0)
    unlock_method = models.CharField(
        max_length=20, choices=UNLOCK_METHODS, default="coins"
    )
    unlocked_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "episode")
        ordering = ["-unlocked_at"]
        indexes = [
            models.Index(fields=["user", "-unlocked_at"]),
            models.Index(fields=["episode", "-unlocked_at"]),
        ]

    def __str__(self):
        return (
            f"{self.user.username} unlocked {self.episode.title} "
            f"for {self.coins_spent} coins ({self.unlock_method})"
        )

    def is_valid_unlock(self):
        """
        Check if unlock is still valid based on current episode cost and IAP status.

        Free unlocks are only valid if episode is still free under ALL lock systems.
        Paid unlocks (coins, admin, promotion) remain valid even if episode cost changes.

        Returns:
            bool: True if unlock is still valid, False otherwise
        """
        # Paid/granted unlocks are always valid
        if self.unlock_method in ["coins", "admin", "promotion"]:
            return True

        # Free unlocks: valid only if episode is free under both coin AND IAP systems
        if self.unlock_method == "free":
            # Coin system: free if coin_cost == 0
            if self.episode.coin_cost > 0:
                return False
            # IAP system: free if within first 5 episodes globally
            from core.feature_flags import is_feature_enabled

            if is_feature_enabled("enable_show_level_unlock"):
                from contents.models import Episode

                global_pos = list(
                    Episode.objects.filter(show_id=self.episode.show_id, is_active=True)
                    .order_by("season__number", "episode_number")
                    .values_list("id", flat=True)
                )
                idx = (
                    global_pos.index(self.episode_id) + 1
                    if self.episode_id in global_pos
                    else 999
                )
                if idx > 5:
                    return False
            return True

        # Unknown unlock method - default to invalid for safety
        return False


class Reservation(models.Model):
    """User reservations for coming soon shows"""

    user = models.ForeignKey(
        CustomUser, on_delete=models.CASCADE, related_name="reservations"
    )
    show = models.ForeignKey(
        Show, on_delete=models.CASCADE, related_name="reservations"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "show")
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "-created_at"]),
            models.Index(fields=["show", "-created_at"]),
        ]

    def __str__(self):
        return f"{self.user.username} reserved {self.show.title}"


class SavedShow(models.Model):
    user = models.ForeignKey(
        CustomUser, on_delete=models.CASCADE, related_name="saved_shows"
    )
    show = models.ForeignKey(
        Show, on_delete=models.CASCADE, related_name="saved_by_users"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "show")
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "-created_at"]),
            models.Index(fields=["show", "-created_at"]),
        ]

    def __str__(self):
        return f"{self.user_id} bookmarked show {self.show_id}"


class VideoWatchHistory(models.Model):
    """Track actual video viewing sessions for analytics and recommendations

    Multiple records per user-episode to track viewing patterns, repeat watches,
    daily views, and detailed analytics. Each time a user starts watching,
    a new session is created.
    """

    user = models.ForeignKey(
        CustomUser, on_delete=models.CASCADE, related_name="watch_history"
    )  # Keep old name for compatibility
    episode = models.ForeignKey(
        Episode, on_delete=models.CASCADE, related_name="watch_history"
    )

    # Session tracking
    session_start = models.DateTimeField(auto_now_add=True)
    session_end = models.DateTimeField(null=True, blank=True)

    # Watch analytics
    watch_duration_seconds = models.FloatField(
        default=0
    )  # How long they actually watched
    # Furthest position reached in this session
    position_reached = models.FloatField(default=0)
    total_video_duration = models.FloatField(
        default=0
    )  # Video duration at time of watch
    # How much they watched in this session
    completion_percentage = models.FloatField(default=0)

    # Device and context
    device_type = models.CharField(max_length=20, blank=True, default="mobile")
    device_id = models.CharField(max_length=100, blank=True)
    # For grouping related actions
    session_id = models.CharField(max_length=100, blank=True)

    # Quality and streaming info
    quality_watched = models.CharField(max_length=10, blank=True)  # 1080p, 720p, etc.
    bandwidth_used_mb = models.FloatField(null=True, blank=True)

    class Meta:
        # No unique constraint - allows multiple watch sessions
        ordering = ["-session_start"]
        indexes = [
            models.Index(fields=["user", "-session_start"]),
            models.Index(fields=["episode", "-session_start"]),
            models.Index(fields=["user", "episode", "-session_start"]),
            # For analytics queries
            models.Index(fields=["session_start"]),  # Daily/weekly stats
            models.Index(fields=["user", "session_start"]),  # User activity patterns
        ]

    def __str__(self):
        return (
            f"{self.user.username} watched {self.episode.title} "
            f"({self.completion_percentage:.1f}%) on {self.session_start.date()}"
        )

    @property
    def completed(self):
        """Returns True if the episode was completed (>=90% watched)"""
        return self.completion_percentage >= 90.0


class EpisodeResumeState(models.Model):
    """Track resume position for continue watching functionality

    One record per user-episode that gets updated with the latest viewing position.
    This is separate from watch history to maintain clean resume functionality
    while preserving detailed analytics.
    """

    user = models.ForeignKey(
        CustomUser, on_delete=models.CASCADE, related_name="resume_states"
    )
    episode = models.ForeignKey(
        Episode, on_delete=models.CASCADE, related_name="resume_states"
    )

    # Resume functionality
    resume_position_seconds = models.FloatField(default=0)  # Where to resume from
    total_duration_seconds = models.FloatField(default=0)  # Last known video duration
    watch_percentage = models.FloatField(default=0)  # Overall completion percentage
    is_completed = models.BooleanField(default=False)  # True if >95% watched

    # Metadata
    last_watched_at = models.DateTimeField(auto_now=True)
    first_watched_at = models.DateTimeField(auto_now_add=True)
    total_watch_count = models.PositiveIntegerField(default=1)  # How many times watched

    # Device info for cross-device resume
    last_device_type = models.CharField(max_length=20, blank=True, default="mobile")
    last_device_id = models.CharField(max_length=100, blank=True)

    class Meta:
        unique_together = ("user", "episode")  # One resume state per user-episode
        ordering = ["-last_watched_at"]
        indexes = [
            models.Index(fields=["user", "-last_watched_at"]),
            models.Index(fields=["user", "watch_percentage", "-last_watched_at"]),
            models.Index(fields=["user", "is_completed", "-last_watched_at"]),
        ]

    def update_from_session(self, watch_session):
        """Updates resume state based on a completed watch session"""
        # Update resume position to furthest reached
        if watch_session.position_reached > self.resume_position_seconds:
            self.resume_position_seconds = watch_session.position_reached

        # Update duration and completion
        if watch_session.total_video_duration > 0:
            self.total_duration_seconds = watch_session.total_video_duration
            self.watch_percentage = (
                self.resume_position_seconds / self.total_duration_seconds
            ) * 100
            self.is_completed = self.watch_percentage >= 95.0

        # Update device info
        self.last_device_type = watch_session.device_type
        self.last_device_id = watch_session.device_id

        # Increment watch count if this is a new session
        self.total_watch_count = models.F("total_watch_count") + 1

        self.save()

    @property
    def show(self):
        return self.episode.show

    @property
    def is_resumable(self):
        """Returns True if episode is worth showing in continue watching (5-95% watched)"""
        return 5.0 <= self.watch_percentage < 95.0

    @property
    def resume_time_formatted(self):
        """Returns formatted resume time like '2:34'"""
        minutes = int(self.resume_position_seconds // 60)
        seconds = int(self.resume_position_seconds % 60)
        return f"{minutes}:{seconds:02d}"

    def __str__(self):
        return (
            f"{self.user.username} resume state for {self.episode.title} "
            f"at {self.resume_time_formatted} ({self.watch_percentage:.1f}%)"
        )
