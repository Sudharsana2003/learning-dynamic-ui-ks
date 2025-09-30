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


class SavedEpisode(models.Model):
    user = models.ForeignKey(CustomUser, on_delete=models.CASCADE,
                             related_name="saved_episodes")
    episode = models.ForeignKey(
        Episode, on_delete=models.CASCADE, related_name="saved_by_users")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "episode")
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.user_id} saved episode {self.episode_id}"


class VideoWatchHistory(models.Model):
    """Track actual video viewing history when users watch episodes

    Supports multiple watch records per user-episode for repeat views.
    Each watch session creates a new record to track viewing patterns.
    """

    user = models.ForeignKey(CustomUser, on_delete=models.CASCADE,
                             related_name="watch_history")
    episode = models.ForeignKey(
        Episode, on_delete=models.CASCADE, related_name="watch_history")
    watched_at = models.DateTimeField(auto_now_add=True)
    last_position = models.FloatField(default=0)  # Last watched position in seconds
    total_duration = models.FloatField(default=0)  # Total video duration
    watch_percentage = models.FloatField(default=0)  # Percentage watched (0-100)
    completed = models.BooleanField(default=False)  # True if watched >90%

    class Meta:
        # Removed unique_together to allow multiple watch records for repeat views
        ordering = ["-watched_at"]
        indexes = [
            models.Index(fields=["user", "-watched_at"]),
            models.Index(fields=["episode", "-watched_at"]),
            # For efficient queries
            models.Index(fields=["user", "episode", "-watched_at"]),
        ]

    def __str__(self):
        return f"{self.user.username} watched {self.episode.title} ({self.watch_percentage:.1f}%)"
