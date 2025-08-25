from django.db import models
from django.utils import timezone

from language.models import Language
from user_management.models import CustomUser as User


class Genre(models.Model):
    name = models.CharField(max_length=50, unique=True)
    is_active = models.BooleanField(default=True)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "name"]

    def __str__(self):
        return self.name


class Show(models.Model):
    title = models.CharField(max_length=255)
    genre = models.ForeignKey(
        Genre, on_delete=models.SET_NULL, null=True, blank=True, related_name="shows"
    )
    thumbnail = models.URLField(
        blank=True, null=True, help_text="Upload thumbnail URL from Cloudflare"
    )
    description = models.TextField(blank=True)
    is_coming_soon = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)
    tags = models.CharField(max_length=255, blank=True)
    trailer_url = models.URLField(blank=True, null=True)

class Episode(models.Model):
    show = models.ForeignKey(Show, on_delete=models.CASCADE, related_name="episodes")
    title = models.CharField(max_length=255)
    episode_number = models.IntegerField()

    # Cloudflare Stream integration
    cloudflare_video_id = models.CharField(
        max_length=100, blank=True, null=True, help_text="Cloudflare Stream video ID"
    )
    video_upload_url = models.URLField(
        blank=True, null=True, help_text="One-time upload URL from Cloudflare"
    )
    processing_status = models.CharField(
        max_length=20,
        choices=[
            ("pending", "Pending Upload"),
            ("uploading", "Uploading"),
            ("processing", "Processing"),
            ("ready", "Ready to Stream"),
            ("failed", "Failed"),
        ],
        default="pending",
    )

    coin_cost = models.IntegerField(default=0)
    unlock_time = models.DateTimeField(null=True, blank=True)
    genre = models.ForeignKey(
        Genre,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="episodes_by_genre",
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    language = models.ForeignKey(Language, on_delete=models.SET_NULL, null=True)
    video_duration = models.FloatField(
        null=True, blank=True, help_text="Duration in seconds for the video"
    )
    total_views = models.PositiveIntegerField(default=0)

    class Meta:
        unique_together = ("show", "episode_number")
        ordering = ["show", "episode_number"]

    def __str__(self):
        return f"{self.show.title} - Episode {self.episode_number}: " f"{self.title}"

    @property
    def is_free(self):
        """Check if episode is free to watch"""
        return self.coin_cost == 0

    @property
    def is_time_locked(self):
        """Check if episode is currently time-locked"""
        if not self.unlock_time:
            return False
        return self.unlock_time > timezone.now()

    @property
    def is_streamable(self):
        """Check if episode is ready for streaming"""
        return (
            self.cloudflare_video_id
            and self.processing_status == "ready"
            and self.is_active
        )

    @property
    def available_languages(self):
        """Get list of available languages for this episode"""
        return self.audio_tracks.filter(is_active=True).values_list(
            "language__code", flat=True
        )

    @property
    def default_language(self):
        """Get the default/primary language for this episode"""
        default_track = self.audio_tracks.filter(
            is_default=True, is_active=True
        ).first()
        return default_track.language if default_track else self.language

    def get_stream_url(self, quality="auto"):
        """
        DEPRECATED: Direct URLs no longer supported for security
        Use create_authenticated_stream_url() from cloudflare_utils instead
        """
        # Always return None to force use of signed URLs
        return None

    def get_thumbnail_url(self, timestamp="0s"):
        """Get video thumbnail from Cloudflare (public access allowed)"""
        if not self.cloudflare_video_id:
            return None

        base_url = f"https://videodelivery.net/{self.cloudflare_video_id}"
        return f"{base_url}/thumbnails/thumbnail.jpg?time={timestamp}"

    def get_embed_url(self):
        """
        DEPRECATED: Direct embed URLs no longer supported for security
        Use authenticated streaming URLs instead
        """
        # Always return None to force use of signed URLs
        return None


class EpisodeAudioTrack(models.Model):
    """
    Audio tracks for multi-language support in episodes - simplified
    """

    episode = models.ForeignKey(
        Episode, on_delete=models.CASCADE, related_name="audio_tracks"
    )
    language = models.ForeignKey(
        Language, on_delete=models.CASCADE, help_text="Language of this audio track"
    )

    # Cloudflare Stream audio track metadata
    cloudflare_track_id = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text="Cloudflare Stream audio track identifier",
    )

    # Track metadata
    track_label = models.CharField(
        max_length=100,
        help_text="Display label for the audio track (e.g., 'Hindi', 'English')",
    )
    is_default = models.BooleanField(
        default=False, help_text="Whether this is the default audio track"
    )
    is_active = models.BooleanField(default=True)

    # Processing status
    processing_status = models.CharField(
        max_length=20,
        choices=[
            ("pending", "Pending Upload"),
            ("uploading", "Uploading"),
            ("processing", "Processing"),
            ("ready", "Ready"),
            ("failed", "Failed"),
        ],
        default="pending",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("episode", "language")
        ordering = ["episode", "is_default", "language__name"]

    def __str__(self):
        return f"{self.episode.title} - {self.language.name} Audio"

    @property
    def is_ready(self):
        """Check if audio track is ready for streaming"""
        return self.processing_status == "ready" and self.is_active


class EpisodeMetadata(models.Model):
    """
    Essential metadata for episodes - streamlined version
    """

    episode = models.OneToOneField(
        Episode, on_delete=models.CASCADE, related_name="metadata"
    )

    # Essential technical metadata
    duration_seconds = models.IntegerField(
        null=True, blank=True, help_text="Video duration in seconds"
    )

    # Platform restrictions (mobile-only enforcement)
    allowed_platforms = models.JSONField(
        default=list, help_text="List of allowed platforms (android, ios)"
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Metadata for {self.episode.title}"

    @property
    def is_mobile_only(self):
        """Check if episode is restricted to mobile platforms only"""
        return set(self.allowed_platforms).issubset({"android", "ios"})

    def supports_platform(self, platform):
        """Check if episode supports a specific platform"""
        return platform.lower() in [p.lower() for p in self.allowed_platforms]
