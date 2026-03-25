from simple_history.models import HistoricalRecords

from django.db import models
from django.utils import timezone

from language.models import Language
from user_management.models import CustomUser as User


class VideoStreamingSettings(models.Model):
    """
    Singleton model for global video streaming configuration.
    Stores system-wide default CDN provider preference.
    """

    default_provider = models.CharField(
        max_length=20,
        choices=[
            ("cloudflare", "Cloudflare Stream"),
            ("bunny", "Bunny CDN"),
        ],
        default="cloudflare",
        help_text="Default CDN provider when episode preference is set to 'default'",
    )
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        help_text="Last user who updated these settings",
    )
    history = HistoricalRecords()

    class Meta:
        verbose_name = "Video Streaming Settings"
        verbose_name_plural = "Video Streaming Settings"

    def __str__(self):
        return (
            f"Video Streaming Settings (Default: {self.get_default_provider_display()})"
        )

    @classmethod
    def get_settings(cls):
        """Get or create singleton settings instance"""
        settings, created = cls.objects.get_or_create(pk=1)
        return settings

    def save(self, *args, **kwargs):
        """Ensure only one instance exists"""
        self.pk = 1
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        """Prevent deletion of singleton"""


class Genre(models.Model):
    name = models.CharField(max_length=50, unique=True)
    is_active = models.BooleanField(default=True)
    display_order = models.PositiveIntegerField(default=0)
    tag_image = models.ImageField(upload_to="genre_tags/", blank=True, null=True)
    # history registered via simple_history.register() in apps.py (after modeltranslation)

    class Meta:
        ordering = ["display_order", "name"]

    def __str__(self):
        return self.name


class Show(models.Model):
    title = models.CharField(max_length=255, unique=True)
    genre = models.ForeignKey(
        Genre, on_delete=models.SET_NULL, null=True, blank=True, related_name="shows"
    )
    thumbnail = models.URLField(
        blank=True, null=True, help_text="Upload thumbnail URL from Cloudflare"
    )
    word_art = models.URLField(
        blank=True,
        null=True,
        help_text="Word art PNG overlay URL (transparent background)",
    )
    description = models.TextField(blank=True)
    is_coming_soon = models.BooleanField(default=False)
    is_active = models.BooleanField(
        default=True, help_text="Show is visible to users when active"
    )
    created_at = models.DateTimeField(default=timezone.now)
    tags = models.CharField(max_length=255, blank=True)

    # Language availability - ManyToMany for proper relational design
    disabled_languages = models.ManyToManyField(
        Language,
        blank=True,
        related_name="disabled_shows",
        help_text="Languages where this show is disabled. Empty means available in all languages.",
    )
    # history registered via simple_history.register() in apps.py (after modeltranslation)

    def __str__(self):
        return self.title

    def is_available_in_language(self, language_code):
        """Check if show is available in the given language"""
        return not self.disabled_languages.filter(code=language_code).exists()


class Trailer(models.Model):
    """
    Trailer model for shows - supports multiple trailers per show with
    dual CDN provider support and multi-language videos.
    """

    # Relationships
    show = models.ForeignKey(Show, on_delete=models.CASCADE, related_name="trailers")

    # Basic Fields
    order = models.PositiveIntegerField(
        default=0, help_text="Display order for multiple trailers (0 = first)"
    )

    # Multi-language video support via django-modeltranslation
    # These fields will be automatically translated for each language:
    # - cloudflare_video_id_en, cloudflare_video_id_ta, cloudflare_video_id_te, etc.
    # - bunny_video_id_en, bunny_video_id_ta, bunny_video_id_te, etc.
    # - cloudflare_processing_status_en, cloudflare_processing_status_ta, etc.
    # - bunny_processing_status_en, bunny_processing_status_ta, etc.

    # Cloudflare Stream video ID (translated per language)
    cloudflare_video_id = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text="Cloudflare Stream video ID for this language version",
    )

    # Bunny CDN video ID (translated per language)
    bunny_video_id = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text="Bunny CDN video ID for this language version",
    )

    # Provider preference system
    preferred_provider = models.CharField(
        max_length=20,
        choices=[
            ("default", "Use Global Default"),
            ("cloudflare", "Cloudflare Stream"),
            ("bunny", "Bunny CDN"),
        ],
        default="default",
        help_text="Preferred CDN provider. 'default' uses system-wide setting.",
    )

    # Cloudflare processing status (translated per language)
    cloudflare_processing_status = models.CharField(
        max_length=20,
        choices=[
            ("pending", "Pending Upload"),
            ("uploading", "Uploading"),
            ("processing", "Processing"),
            ("ready", "Ready to Stream"),
            ("failed", "Failed"),
        ],
        default="pending",
        help_text="Processing status for Cloudflare Stream for this language",
    )

    # Bunny CDN processing status (translated per language)
    bunny_processing_status = models.CharField(
        max_length=20,
        choices=[
            ("pending", "Pending Upload"),
            ("uploading", "Uploading"),
            ("processing", "Processing"),
            ("ready", "Ready to Stream"),
            ("failed", "Failed"),
        ],
        default="pending",
        help_text="Processing status for Bunny CDN for this language",
    )

    # Metadata
    video_duration = models.FloatField(
        null=True, blank=True, help_text="Duration in seconds for the video"
    )
    metadata_synced = models.BooleanField(
        default=False,
        help_text="True if video metadata has been loaded from CDN provider",
    )

    # Status
    is_active = models.BooleanField(
        default=True, help_text="Trailer is visible to users when active"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    # history registered via simple_history.register() in apps.py (after modeltranslation)

    class Meta:
        ordering = ["show", "order"]
        verbose_name = "Trailer"
        verbose_name_plural = "Trailers"

    def __str__(self):
        return f"{self.show.title} - Trailer {self.order}"

    @property
    def primary_provider(self):
        """
        Get the primary video provider based on preferred_provider setting.
        Resolution order:
        1. If preferred_provider is 'cloudflare' or 'bunny', use that (if content exists)
        2. If preferred_provider is 'default', use global default setting
        3. Fallback to available content (cloudflare first, then bunny)
        """

        # Helper functions to check content availability (main video or language videos)
        def has_cloudflare_content():
            if bool(self.cloudflare_video_id):
                return True
            # Check language-specific videos
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                if self.get_language_video_id(lang_code, "cloudflare"):
                    return True
            return False

        def has_bunny_content():
            if bool(self.bunny_video_id):
                return True
            # Check language-specific videos
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                if self.get_language_video_id(lang_code, "bunny"):
                    return True
            return False

        # If specific provider is preferred and content exists, use it
        if self.preferred_provider == "cloudflare" and has_cloudflare_content():
            return "cloudflare"
        elif self.preferred_provider == "bunny" and has_bunny_content():
            return "bunny"
        elif self.preferred_provider == "default":
            # Use global default setting
            settings = VideoStreamingSettings.get_settings()
            preferred = settings.default_provider

            # Check if preferred provider has content
            if preferred == "cloudflare" and has_cloudflare_content():
                return "cloudflare"
            elif preferred == "bunny" and has_bunny_content():
                return "bunny"

        # Fallback to whatever is available
        if has_cloudflare_content():
            return "cloudflare"
        elif has_bunny_content():
            return "bunny"
        else:
            # No content available, return preferred or default
            if self.preferred_provider in ["cloudflare", "bunny"]:
                return self.preferred_provider
            return VideoStreamingSettings.get_settings().default_provider

    @property
    def current_processing_status(self):
        """Get processing status for the primary provider"""
        if self.primary_provider == "bunny":
            return self.bunny_processing_status
        else:
            return self.cloudflare_processing_status

    @property
    def current_video_id(self):
        """Get video ID for the primary provider"""
        if self.primary_provider == "bunny":
            return self.bunny_video_id
        else:
            return self.cloudflare_video_id

    @property
    def has_cloudflare_video(self):
        """Check if trailer has a Cloudflare video"""
        return bool(self.cloudflare_video_id)

    @property
    def has_bunny_video(self):
        """Check if trailer has a Bunny CDN video"""
        return bool(self.bunny_video_id)

    @property
    def has_any_video(self):
        """Check if trailer has any video"""
        return self.has_cloudflare_video or self.has_bunny_video

    @property
    def is_streamable(self):
        """
        Check if trailer is ready for streaming.
        Checks primary provider first, then falls back to alternative if available.
        Trailer is streamable if ANY language video is ready.
        """
        if not self.is_active:
            return False

        # Helper to check cloudflare readiness
        def check_cloudflare():
            # Check main video
            if (
                self.has_cloudflare_video
                and self.cloudflare_processing_status == "ready"
            ):
                return True
            # Check language-specific videos
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                video_id = self.get_language_video_id(lang_code, "cloudflare")
                status = self.get_language_status(lang_code, "cloudflare")
                if video_id and status == "ready":
                    return True
            return False

        # Helper to check bunny readiness
        def check_bunny():
            # Check main video
            if self.has_bunny_video and self.bunny_processing_status == "ready":
                return True
            # Check language-specific videos
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                video_id = self.get_language_video_id(lang_code, "bunny")
                status = self.get_language_status(lang_code, "bunny")
                if video_id and status == "ready":
                    return True
            return False

        # Get the active provider based on preferences
        active_provider = self.primary_provider

        # Check primary provider first, then fallback
        if active_provider == "cloudflare":
            if check_cloudflare():
                return True
            if check_bunny():
                return True
        elif active_provider == "bunny":
            if check_bunny():
                return True
            if check_cloudflare():
                return True

        return False

    @property
    def available_languages(self):
        """Get list of available languages for this trailer (only active languages)"""
        from language.models import Language

        active_codes = set(
            Language.objects.filter(
                is_active=True, is_audio_supported=True
            ).values_list("code", flat=True)
        )
        available = []
        for lang_code in active_codes:
            # Check if language has video on any provider
            has_cloudflare = bool(self.get_language_video_id(lang_code, "cloudflare"))
            has_bunny = bool(self.get_language_video_id(lang_code, "bunny"))
            if has_cloudflare or has_bunny:
                available.append(lang_code)
        return available

    def get_language_video_id(self, language_code, provider="cloudflare"):
        """
        Get video ID for a specific language using translation fields.

        Args:
            language_code: Language code (e.g., 'en', 'ta', 'te')
            provider: 'cloudflare' or 'bunny'

        Returns:
            Video ID string or None
        """
        field_name = f"{provider}_video_id_{language_code}"
        return getattr(self, field_name, None)

    def set_language_video_id(self, language_code, video_id, provider="cloudflare"):
        """
        Set video ID for a specific language using translation fields.

        Args:
            language_code: Language code (e.g., 'en', 'ta', 'te')
            video_id: Video ID to set
            provider: 'cloudflare' or 'bunny'
        """
        field_name = f"{provider}_video_id_{language_code}"
        setattr(self, field_name, video_id)

    def get_language_status(self, language_code, provider="cloudflare"):
        """
        Get processing status for a specific language using translation fields.

        Args:
            language_code: Language code (e.g., 'en', 'ta', 'te')
            provider: 'cloudflare' or 'bunny'

        Returns:
            Status string (e.g., 'pending', 'processing', 'ready')
        """
        field_name = f"{provider}_processing_status_{language_code}"
        return getattr(self, field_name, "pending")

    def set_language_status(self, language_code, status, provider="cloudflare"):
        """
        Set processing status for a specific language using translation fields.

        Args:
            language_code: Language code (e.g., 'en', 'ta', 'te')
            status: Status to set (e.g., 'pending', 'processing', 'ready')
            provider: 'cloudflare' or 'bunny'
        """
        field_name = f"{provider}_processing_status_{language_code}"
        setattr(self, field_name, status)

    def refresh_language_status(self, language_code, provider="cloudflare"):
        """
        Refresh processing status for a specific language from provider API.

        Args:
            language_code: Language code to refresh
            provider: 'cloudflare' or 'bunny'

        Returns:
            Boolean indicating if status was updated
        """
        video_id = self.get_language_video_id(language_code, provider)
        if not video_id:
            return False

        try:
            if provider == "cloudflare":
                import logging

                from .cloudflare_utils import CloudflareStreamClient

                logger = logging.getLogger(__name__)
                client = CloudflareStreamClient()
                response = client.get_video_details(video_id)

                if response.success:
                    video_data = response.data
                    old_status = self.get_language_status(language_code, "cloudflare")

                    # Map Cloudflare status
                    cf_status = video_data.get("status", "")
                    logger.info(
                        f"Cloudflare video {video_id} ({language_code}) raw status: '{cf_status}'"
                    )

                    if cf_status == "ready":
                        new_status = "ready"
                    elif cf_status == "error":
                        new_status = "failed"
                    elif cf_status == "inprogress":
                        new_status = "processing"
                    elif cf_status in ["pending", "queued"]:
                        new_status = (
                            "pending" if old_status != "uploading" else "pending"
                        )
                    else:
                        duration = video_data.get("duration")
                        if duration and duration > 0:
                            new_status = "ready"
                        else:
                            logger.warning(
                                f"Unknown Cloudflare status '{cf_status}' for {language_code}"
                            )
                            return False

                    if old_status != new_status:
                        self.set_language_status(
                            language_code, new_status, "cloudflare"
                        )
                        self.save(
                            update_fields=[
                                f"cloudflare_processing_status_{language_code}"
                            ]
                        )
                        logger.info(
                            f"Updated Cloudflare status for {language_code}: {old_status} -> {new_status}"
                        )
                        return True
                    return False
                else:
                    logger.warning(
                        f"Failed to refresh Cloudflare status for {language_code}: {response.error}"
                    )
                    return False

            elif provider == "bunny":
                import logging

                from .bunny_stream_utils import BunnyStreamClient

                logger = logging.getLogger(__name__)
                client = BunnyStreamClient()
                response = client.get_video_details(video_id)

                if response.success:
                    video_data = response.data
                    old_status = self.get_language_status(language_code, "bunny")

                    # Map Bunny status
                    status_obj = video_data.get("status", {})
                    if isinstance(status_obj, dict):
                        status_state = status_obj.get("state", "").lower()
                        if status_state == "ready":
                            new_status = "ready"
                        elif status_state == "processing":
                            new_status = "processing"
                        elif status_state == "failed":
                            new_status = "failed"
                        else:
                            new_status = "processing"
                    else:
                        bunny_status = status_obj or video_data.get("status", 0)
                        if bunny_status == 4:
                            new_status = "ready"
                        elif bunny_status == 3:
                            new_status = "processing"
                        elif bunny_status == 2:
                            new_status = "processing"
                        elif bunny_status == 1:
                            new_status = "pending"
                        else:
                            new_status = "failed"

                    if old_status != new_status:
                        self.set_language_status(language_code, new_status, "bunny")
                        self.save(
                            update_fields=[f"bunny_processing_status_{language_code}"]
                        )
                        logger.info(
                            f"Updated Bunny status for {language_code}: {old_status} -> {new_status}"
                        )
                        return True
                    return False
                else:
                    logger.warning(
                        f"Failed to refresh Bunny status for {language_code}: {response.error}"
                    )
                    return False

        except Exception as e:
            import logging

            logger = logging.getLogger(__name__)
            logger.error(f"Error refreshing {provider} status for {language_code}: {e}")
            return False

    def sync_metadata_from_cloudflare(self):
        """Load and cache metadata from Cloudflare"""
        if self.metadata_synced:
            return True

        # Find a valid Cloudflare video ID (main or language-specific)
        video_id_to_sync = self.cloudflare_video_id
        if not video_id_to_sync:
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                lang_video_id = self.get_language_video_id(lang_code, "cloudflare")
                if lang_video_id:
                    video_id_to_sync = lang_video_id
                    break

        if not video_id_to_sync:
            return True  # No Cloudflare video to sync

        try:
            import logging

            from .cloudflare_utils import CloudflareStreamClient

            logger = logging.getLogger(__name__)
            client = CloudflareStreamClient()
            details_response = client.get_video_details(video_id_to_sync)

            if details_response.success:
                video_details = details_response.data

                # Update duration if missing
                if not self.video_duration:
                    duration = video_details.get("duration", 0)
                    if duration and duration > 0:
                        self.video_duration = duration

                # Mark as synced
                self.metadata_synced = True
                self.save(update_fields=["video_duration", "metadata_synced"])

                logger.info(f"Synced metadata for trailer {self.id}")
                return True
            else:
                logger.warning(
                    f"Failed to sync metadata for trailer {self.id}: {details_response.error}"
                )
                return False

        except Exception as e:
            import logging

            logger = logging.getLogger(__name__)
            logger.error(f"Error syncing metadata for trailer {self.id}: {e}")
            return False

    def sync_metadata_from_bunny(self):
        """Load and cache metadata from Bunny CDN"""
        if self.metadata_synced:
            return True

        # Find a valid Bunny video ID (main or language-specific)
        video_id_to_sync = self.bunny_video_id
        if not video_id_to_sync:
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                lang_video_id = self.get_language_video_id(lang_code, "bunny")
                if lang_video_id:
                    video_id_to_sync = lang_video_id
                    break

        if not video_id_to_sync:
            return True  # No Bunny video to sync

        try:
            import logging

            from .bunny_stream_utils import BunnyStreamClient

            logger = logging.getLogger(__name__)
            client = BunnyStreamClient()
            details_response = client.get_video_details(video_id_to_sync)

            if details_response.success:
                video_details = details_response.data

                # Update duration if missing
                if not self.video_duration:
                    duration = video_details.get("length", 0)
                    if duration and duration > 0:
                        self.video_duration = duration

                # Mark as synced
                self.metadata_synced = True
                self.save(update_fields=["video_duration", "metadata_synced"])

                logger.info(f"Synced Bunny metadata for trailer {self.id}")
                return True
            else:
                logger.warning(
                    f"Failed to sync Bunny metadata for trailer {self.id}: {details_response.error}"
                )
                return False

        except Exception as e:
            import logging

            logger = logging.getLogger(__name__)
            logger.error(f"Error syncing Bunny metadata for trailer {self.id}: {e}")
            return False

    def sync_metadata(self):
        """Sync metadata from the appropriate provider based on primary_provider"""
        if self.primary_provider == "bunny":
            return self.sync_metadata_from_bunny()
        else:  # Default to Cloudflare
            return self.sync_metadata_from_cloudflare()


class TrailerLike(models.Model):
    trailer = models.ForeignKey(Trailer, on_delete=models.CASCADE, related_name="likes")
    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="trailer_likes"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        unique_together = ("trailer", "user")
        indexes = [
            models.Index(fields=["trailer", "user"], name="trailer_like_idx"),
            models.Index(fields=["user", "created_at"], name="user_like_time_idx"),
            models.Index(
                fields=["trailer", "created_at"], name="trailer_like_time_idx"
            ),
        ]
        ordering = ["-created_at"]
        verbose_name = "Trailer Like"
        verbose_name_plural = "Trailer Likes"

    def __str__(self):
        return f"{self.user.username} likes {self.trailer.show.title} trailer"


class Episode(models.Model):
    show = models.ForeignKey(Show, on_delete=models.CASCADE, related_name="episodes")
    title = models.CharField(max_length=255)
    episode_number = models.IntegerField()
    season = models.ForeignKey(
        "Season",
        on_delete=models.CASCADE,
        related_name="episodes",
        null=True,
        blank=True,
    )

    # Multi-language video support via django-modeltranslation
    # These fields will be automatically translated for each language:
    # - cloudflare_video_id_en, cloudflare_video_id_ta, cloudflare_video_id_te, etc.
    # - bunny_video_id_en, bunny_video_id_ta, bunny_video_id_te, etc.
    # - cloudflare_processing_status_en, cloudflare_processing_status_ta, etc.
    # - bunny_processing_status_en, bunny_processing_status_ta, etc.
    # - is_default_lang_en, is_default_lang_ta, is_default_lang_te, etc.

    # Cloudflare Stream video ID (translated per language)
    cloudflare_video_id = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text="Cloudflare Stream video ID for this language version",
    )

    # Bunny CDN video ID (translated per language)
    bunny_video_id = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text="Bunny CDN video ID for this language version",
    )

    # Provider preference system
    preferred_provider = models.CharField(
        max_length=20,
        choices=[
            ("default", "Use Global Default"),
            ("cloudflare", "Cloudflare Stream"),
            ("bunny", "Bunny CDN"),
        ],
        default="default",
        help_text="Preferred CDN provider. 'default' uses system-wide setting.",
    )

    # Cloudflare processing status (translated per language)
    cloudflare_processing_status = models.CharField(
        max_length=20,
        choices=[
            ("pending", "Pending Upload"),
            ("uploading", "Uploading"),
            ("processing", "Processing"),
            ("ready", "Ready to Stream"),
            ("failed", "Failed"),
        ],
        default="pending",
        help_text="Processing status for Cloudflare Stream for this language",
    )

    # Bunny CDN processing status (translated per language)
    bunny_processing_status = models.CharField(
        max_length=20,
        choices=[
            ("pending", "Pending Upload"),
            ("uploading", "Uploading"),
            ("processing", "Processing"),
            ("ready", "Ready to Stream"),
            ("failed", "Failed"),
        ],
        default="pending",
        help_text="Processing status for Bunny CDN for this language",
    )

    # Default language marker (translated per language)
    is_default_lang = models.BooleanField(
        default=False, help_text="Whether this language version is the default"
    )

    coin_cost = models.IntegerField(default=0)
    unlock_time = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    video_duration = models.FloatField(
        null=True, blank=True, help_text="Duration in seconds for the video"
    )
    metadata_synced = models.BooleanField(
        default=False,
        help_text="True if video metadata has been loaded from Cloudflare",
    )
    total_views = models.PositiveIntegerField(default=0)

    # Language availability - ManyToMany for proper relational design
    disabled_languages = models.ManyToManyField(
        Language,
        blank=True,
        related_name="disabled_episodes",
        help_text="Languages where this episode is disabled. Inherits from show's disabled languages too.",
    )
    # history registered via simple_history.register() in apps.py (after modeltranslation)

    class Meta:
        unique_together = [
            ("season", "episode_number"),
            ("show", "title"),
        ]
        ordering = ["show", "season", "episode_number"]

    def __str__(self):
        return f"{self.show.title} - Episode {self.episode_number}: " f"{self.title}"

    def clean(self):
        """Validate episode number uniqueness within season"""
        from django.core.exceptions import ValidationError

        super().clean()

        # Check if season is set
        if not self.season:
            raise ValidationError({"season": "Season is required for each episode."})

        # Check for duplicate episode number within the same season
        if self.season and self.episode_number:
            duplicate_query = Episode.objects.filter(
                season=self.season, episode_number=self.episode_number
            )

            # Exclude current instance if updating
            if self.pk:
                duplicate_query = duplicate_query.exclude(pk=self.pk)

            if duplicate_query.exists():
                raise ValidationError(
                    {
                        "episode_number": (
                            f"Episode number {self.episode_number} already exists "
                            f"in {self.season.title}. Please use a different episode number."
                        )
                    }
                )

    @property
    def primary_provider(self):
        """
        Get the primary video provider based on preferred_provider setting.
        Resolution order:
        1. If preferred_provider is 'cloudflare' or 'bunny', use that (if content exists)
        2. If preferred_provider is 'default', use global default setting
        3. Fallback to available content (cloudflare first, then bunny)
        """

        # Helper functions to check content availability (main video or language videos)
        def has_cloudflare_content():
            if bool(self.cloudflare_video_id):
                return True
            # Check language-specific videos
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                if self.get_language_video_id(lang_code, "cloudflare"):
                    return True
            return False

        def has_bunny_content():
            if bool(self.bunny_video_id):
                return True
            # Check language-specific videos
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                if self.get_language_video_id(lang_code, "bunny"):
                    return True
            return False

        # If specific provider is preferred and content exists, use it
        if self.preferred_provider == "cloudflare" and has_cloudflare_content():
            return "cloudflare"
        elif self.preferred_provider == "bunny" and has_bunny_content():
            return "bunny"
        elif self.preferred_provider == "default":
            # Use global default setting
            settings = VideoStreamingSettings.get_settings()
            preferred = settings.default_provider

            # Check if preferred provider has content
            if preferred == "cloudflare" and has_cloudflare_content():
                return "cloudflare"
            elif preferred == "bunny" and has_bunny_content():
                return "bunny"

        # Fallback to whatever is available
        if has_cloudflare_content():
            return "cloudflare"
        elif has_bunny_content():
            return "bunny"
        else:
            # No content available, return preferred or default
            if self.preferred_provider in ["cloudflare", "bunny"]:
                return self.preferred_provider
            return VideoStreamingSettings.get_settings().default_provider

    @property
    def current_processing_status(self):
        """Get processing status for the primary provider"""
        if self.primary_provider == "bunny":
            return self.bunny_processing_status
        else:
            return self.cloudflare_processing_status

    @property
    def current_video_id(self):
        """Get video ID for the primary provider"""
        if self.primary_provider == "bunny":
            return self.bunny_video_id
        else:
            return self.cloudflare_video_id

    @property
    def has_cloudflare_video(self):
        """Check if episode has a Cloudflare video"""
        return bool(self.cloudflare_video_id)

    @property
    def has_bunny_video(self):
        """Check if episode has a Bunny CDN video"""
        return bool(self.bunny_video_id)

    @property
    def has_any_video(self):
        """Check if episode has any video"""
        return self.has_cloudflare_video or self.has_bunny_video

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
        """
        Check if episode is ready for streaming.
        Checks primary provider first, then falls back to alternative if available.
        Episode is streamable if ANY language video is ready.
        """
        if not self.is_active:
            return False

        # Helper to check cloudflare readiness
        def check_cloudflare():
            # Check main video
            if (
                self.has_cloudflare_video
                and self.cloudflare_processing_status == "ready"
            ):
                return True
            # Check language-specific videos
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                video_id = self.get_language_video_id(lang_code, "cloudflare")
                status = self.get_language_status(lang_code, "cloudflare")
                if video_id and status == "ready":
                    return True
            return False

        # Helper to check bunny readiness
        def check_bunny():
            # Check main video
            if self.has_bunny_video and self.bunny_processing_status == "ready":
                return True
            # Check language-specific videos
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                video_id = self.get_language_video_id(lang_code, "bunny")
                status = self.get_language_status(lang_code, "bunny")
                if video_id and status == "ready":
                    return True
            return False

        # Get the active provider based on preferences
        active_provider = self.primary_provider

        # Check primary provider first, then fallback
        if active_provider == "cloudflare":
            if check_cloudflare():
                return True
            if check_bunny():
                return True
        elif active_provider == "bunny":
            if check_bunny():
                return True
            if check_cloudflare():
                return True

        return False

    @property
    def available_languages(self):
        """Get list of available languages for this episode (only active languages)"""
        from language.models import Language

        active_codes = set(
            Language.objects.filter(
                is_active=True, is_audio_supported=True
            ).values_list("code", flat=True)
        )
        available = []
        for lang_code in active_codes:
            # Check if language has video on any provider
            has_cloudflare = bool(self.get_language_video_id(lang_code, "cloudflare"))
            has_bunny = bool(self.get_language_video_id(lang_code, "bunny"))
            if has_cloudflare or has_bunny:
                available.append(lang_code)
        return available

    def is_available_in_language(self, language_code):
        """
        Check if episode is available in the given language.
        Episode inherits show's disabled languages, plus its own disabled languages.
        """
        # Check if episode explicitly disables this language
        if self.disabled_languages.filter(code=language_code).exists():
            return False
        # Check if show disables this language
        if self.show.disabled_languages.filter(code=language_code).exists():
            return False
        return True

    @property
    def default_language(self):
        """Get the default/primary language for this episode"""
        default_track = self.audio_tracks.filter(
            is_default=True, is_active=True
        ).first()
        return default_track.language if default_track else None

    def get_language_video_id(self, language_code, provider="cloudflare"):
        """
        Get video ID for a specific language using translation fields.

        Args:
            language_code: Language code (e.g., 'en', 'ta', 'te')
            provider: 'cloudflare' or 'bunny'

        Returns:
            Video ID string or None
        """
        field_name = f"{provider}_video_id_{language_code}"
        return getattr(self, field_name, None)

    def set_language_video_id(self, language_code, video_id, provider="cloudflare"):
        """
        Set video ID for a specific language using translation fields.

        Args:
            language_code: Language code (e.g., 'en', 'ta', 'te')
            video_id: Video ID to set
            provider: 'cloudflare' or 'bunny'
        """
        field_name = f"{provider}_video_id_{language_code}"
        setattr(self, field_name, video_id)

    def get_language_status(self, language_code, provider="cloudflare"):
        """
        Get processing status for a specific language using translation fields.

        Args:
            language_code: Language code (e.g., 'en', 'ta', 'te')
            provider: 'cloudflare' or 'bunny'

        Returns:
            Status string (e.g., 'pending', 'processing', 'ready')
        """
        field_name = f"{provider}_processing_status_{language_code}"
        return getattr(self, field_name, "pending")

    def set_language_status(self, language_code, status, provider="cloudflare"):
        """
        Set processing status for a specific language using translation fields.

        Args:
            language_code: Language code (e.g., 'en', 'ta', 'te')
            status: Status to set (e.g., 'pending', 'processing', 'ready')
            provider: 'cloudflare' or 'bunny'
        """
        field_name = f"{provider}_processing_status_{language_code}"
        setattr(self, field_name, status)

    def is_language_default(self, language_code):
        """Check if a language is marked as default"""
        field_name = f"is_default_lang_{language_code}"
        return getattr(self, field_name, False)

    def set_language_default(self, language_code, is_default=True):
        """
        Set a language as default, clearing other default flags.

        Args:
            language_code: Language code to set as default
            is_default: Boolean, default True
        """
        from django.conf import settings

        # Clear all default flags if setting a new default
        if is_default:
            for lang_code, _ in settings.LANGUAGES:
                field_name = f"is_default_lang_{lang_code}"
                setattr(self, field_name, False)

        # Set the requested language as default
        field_name = f"is_default_lang_{language_code}"
        setattr(self, field_name, is_default)

    def get_available_language_tracks(self):
        """
        Get list of available language tracks with their metadata.

        Returns:
            List of dicts with language track information, mimicking EpisodeLanguageVersion structure
        """

        from language.models import Language

        tracks = []
        languages = Language.objects.filter(is_active=True, is_audio_supported=True)

        for language in languages:
            lang_code = language.code

            # Check if this language has video content on any provider
            cloudflare_video_id = self.get_language_video_id(lang_code, "cloudflare")
            bunny_video_id = self.get_language_video_id(lang_code, "bunny")

            # Skip if no video for this language
            if not cloudflare_video_id and not bunny_video_id:
                continue

            # Get statuses
            cloudflare_status = self.get_language_status(lang_code, "cloudflare")
            bunny_status = self.get_language_status(lang_code, "bunny")

            # Determine current status based on primary provider
            if self.primary_provider == "bunny":
                current_status = bunny_status if bunny_video_id else cloudflare_status
                current_video_id = bunny_video_id or cloudflare_video_id
            else:
                current_status = (
                    cloudflare_status if cloudflare_video_id else bunny_status
                )
                current_video_id = cloudflare_video_id or bunny_video_id

            is_default = self.is_language_default(lang_code)

            # Create a dict that mimics EpisodeLanguageVersion structure
            track = {
                "id": f"{self.id}_{lang_code}",  # Synthetic ID for compatibility
                "episode": self,
                "language": language,
                "cloudflare_video_id": cloudflare_video_id,
                "bunny_video_id": bunny_video_id,
                "cloudflare_processing_status": cloudflare_status,
                "bunny_processing_status": bunny_status,
                "is_default": is_default,
                "is_active": language.is_active,
                "is_audio_supported": language.is_audio_supported,
                "processing_status": current_status,
                "current_video_id": current_video_id,
                "display_label": language.native_name or language.name,
                "is_ready": current_status == "ready",
            }

            tracks.append(track)

        # Sort by default first, then by language name
        tracks.sort(key=lambda t: (not t["is_default"], t["language"].name))
        return tracks

    def refresh_language_status(self, language_code, provider="cloudflare"):
        """
        Refresh processing status for a specific language from provider API.

        Args:
            language_code: Language code to refresh
            provider: 'cloudflare' or 'bunny'

        Returns:
            Boolean indicating if status was updated
        """
        video_id = self.get_language_video_id(language_code, provider)
        if not video_id:
            return False

        try:
            if provider == "cloudflare":
                import logging

                from .cloudflare_utils import CloudflareStreamClient

                logger = logging.getLogger(__name__)
                client = CloudflareStreamClient()
                response = client.get_video_details(video_id)

                if response.success:
                    video_data = response.data
                    old_status = self.get_language_status(language_code, "cloudflare")

                    # Map Cloudflare status
                    cf_status = video_data.get("status", "")
                    logger.info(
                        f"Cloudflare video {video_id} ({language_code}) raw status: '{cf_status}'"
                    )

                    if cf_status == "ready":
                        new_status = "ready"
                    elif cf_status == "error":
                        new_status = "failed"
                    elif cf_status == "inprogress":
                        new_status = "processing"
                    elif cf_status in ["pending", "queued"]:
                        new_status = (
                            "pending" if old_status != "uploading" else "pending"
                        )
                    else:
                        duration = video_data.get("duration")
                        if duration and duration > 0:
                            new_status = "ready"
                        else:
                            logger.warning(
                                f"Unknown Cloudflare status '{cf_status}' for {language_code}"
                            )
                            return False

                    if old_status != new_status:
                        self.set_language_status(
                            language_code, new_status, "cloudflare"
                        )
                        self.save(
                            update_fields=[
                                f"cloudflare_processing_status_{language_code}"
                            ]
                        )
                        logger.info(
                            f"Updated Cloudflare status for {language_code}: {old_status} -> {new_status}"
                        )
                        return True
                    return False
                else:
                    logger.warning(
                        f"Failed to refresh Cloudflare status for {language_code}: {response.error}"
                    )
                    return False

            elif provider == "bunny":
                import logging

                from .bunny_stream_utils import BunnyStreamClient

                logger = logging.getLogger(__name__)
                client = BunnyStreamClient()
                response = client.get_video_details(video_id)

                if response.success:
                    video_data = response.data
                    old_status = self.get_language_status(language_code, "bunny")

                    # Map Bunny status
                    status_obj = video_data.get("status", {})
                    if isinstance(status_obj, dict):
                        status_state = status_obj.get("state", "").lower()
                        if status_state == "ready":
                            new_status = "ready"
                        elif status_state == "processing":
                            new_status = "processing"
                        elif status_state == "failed":
                            new_status = "failed"
                        else:
                            new_status = "processing"
                    else:
                        bunny_status = status_obj or video_data.get("status", 0)
                        if bunny_status == 4:
                            new_status = "ready"
                        elif bunny_status == 3:
                            new_status = "processing"
                        elif bunny_status == 2:
                            new_status = "processing"
                        elif bunny_status == 1:
                            new_status = "pending"
                        else:
                            new_status = "failed"

                    if old_status != new_status:
                        self.set_language_status(language_code, new_status, "bunny")
                        self.save(
                            update_fields=[f"bunny_processing_status_{language_code}"]
                        )
                        logger.info(
                            f"Updated Bunny status for {language_code}: {old_status} -> {new_status}"
                        )
                        return True
                    return False
                else:
                    logger.warning(
                        f"Failed to refresh Bunny status for {language_code}: {response.error}"
                    )
                    return False

        except Exception as e:
            import logging

            logger = logging.getLogger(__name__)
            logger.error(f"Error refreshing {provider} status for {language_code}: {e}")
            return False

    # QuerySet-like interface for accessing language tracks from translation fields
    @property
    def audio_tracks(self):
        """
        Provides QuerySet-like interface for language tracks stored in translation fields.
        Used by streaming views to build audio_tracks API responses.
        """

        class AudioTracksProxy:
            """Proxy class to mimic QuerySet behavior for backward compatibility"""

            def __init__(self, episode):
                self.episode = episode
                self._tracks = None

            def _get_tracks(self):
                if self._tracks is None:
                    self._tracks = self.episode.get_available_language_tracks()
                return self._tracks

            def all(self):
                return AudioTracksProxy(self.episode)

            def filter(self, **kwargs):
                tracks = self._get_tracks()

                # Handle common filter patterns
                if "language__code" in kwargs:
                    lang_code = kwargs["language__code"]
                    tracks = [t for t in tracks if t["language"].code == lang_code]

                if "is_active" in kwargs:
                    is_active = kwargs["is_active"]
                    tracks = [t for t in tracks if t["is_active"] == is_active]

                if "is_default" in kwargs:
                    is_default = kwargs["is_default"]
                    tracks = [t for t in tracks if t["is_default"] == is_default]

                if "cloudflare_video_id__isnull" in kwargs:
                    is_null = kwargs["cloudflare_video_id__isnull"]
                    if is_null:
                        tracks = [t for t in tracks if not t["cloudflare_video_id"]]
                    else:
                        tracks = [t for t in tracks if t["cloudflare_video_id"]]

                if "bunny_video_id__isnull" in kwargs:
                    is_null = kwargs["bunny_video_id__isnull"]
                    if is_null:
                        tracks = [t for t in tracks if not t["bunny_video_id"]]
                    else:
                        tracks = [t for t in tracks if t["bunny_video_id"]]

                if "cloudflare_processing_status" in kwargs:
                    status = kwargs["cloudflare_processing_status"]
                    tracks = [
                        t for t in tracks if t["cloudflare_processing_status"] == status
                    ]

                if "bunny_processing_status" in kwargs:
                    status = kwargs["bunny_processing_status"]
                    tracks = [
                        t for t in tracks if t["bunny_processing_status"] == status
                    ]

                # Create new proxy with filtered tracks
                proxy = AudioTracksProxy(self.episode)
                proxy._tracks = tracks
                return proxy

            def select_related(self, *args):
                # No-op for compatibility
                return self

            def first(self):
                tracks = self._get_tracks()
                return tracks[0] if tracks else None

            def exists(self):
                tracks = self._get_tracks()
                return len(tracks) > 0

            def count(self):
                tracks = self._get_tracks()
                return len(tracks)

            def __iter__(self):
                return iter(self._get_tracks())

            def __len__(self):
                return len(self._get_tracks())

            def __bool__(self):
                return self.exists()

            def values_list(self, *fields, flat=False):
                tracks = self._get_tracks()
                if flat and len(fields) == 1:
                    field = fields[0]
                    # Handle nested field access like 'language__code'
                    if "__" in field:
                        parts = field.split("__")
                        return [self._get_nested_value(t, parts) for t in tracks]
                    return [t.get(field) for t in tracks]
                else:
                    return [tuple(t.get(f) for f in fields) for t in tracks]

            def _get_nested_value(self, obj, parts):
                """Get nested value from dict/object"""
                current = obj
                for part in parts:
                    if isinstance(current, dict):
                        current = current.get(part)
                    else:
                        current = getattr(current, part, None)
                return current

            def update(self, **kwargs):
                """Update all tracks with given values"""
                tracks = self._get_tracks()
                for track in tracks:
                    for key, value in kwargs.items():
                        if key in track:
                            track[key] = value
                            # Also update the actual model fields
                            if key == "is_default":
                                lang_code = track["language"].code
                                self.episode.set_language_default(lang_code, value)
                if tracks:
                    self.episode.save()
                return len(tracks)

        return AudioTracksProxy(self)

    def sync_metadata_from_cloudflare(self):
        """Load and cache metadata from Cloudflare with intelligent caching"""
        if self.metadata_synced:
            return True

        # Find a valid Cloudflare video ID (main or language-specific)
        video_id_to_sync = self.cloudflare_video_id
        if not video_id_to_sync:
            # Try to find a language-specific video ID
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                lang_video_id = self.get_language_video_id(lang_code, "cloudflare")
                if lang_video_id:
                    video_id_to_sync = lang_video_id
                    break

        if not video_id_to_sync:
            return True  # No Cloudflare video to sync

        # Check if another process already synced this recently
        cache_key = f"metadata_sync_{video_id_to_sync}"
        try:
            from django.core.cache import cache

            if cache.get(cache_key):
                # Another process synced this recently, refresh from DB
                self.refresh_from_db(fields=["video_duration", "metadata_synced"])
                if self.metadata_synced:
                    return True
        except Exception:
            pass  # nosec B110 - Continue with sync if cache fails

        try:
            import logging

            from .cloudflare_utils import CloudflareStreamClient

            logger = logging.getLogger(__name__)
            client = CloudflareStreamClient()
            details_response = client.get_video_details(video_id_to_sync)

            if details_response.success:
                video_details = details_response.data

                # Update duration if missing
                if not self.video_duration:
                    duration = video_details.get("duration", 0)
                    if duration and duration > 0:
                        self.video_duration = duration

                # Mark as synced
                self.metadata_synced = True
                self.save(update_fields=["video_duration", "metadata_synced"])

                # Cache sync completion to prevent redundant API calls
                try:
                    from django.core.cache import cache

                    cache.set(cache_key, True, 3600)  # 1 hour
                except Exception:
                    pass  # nosec B110 - Cache failures are non-critical

                logger.info(f"Synced metadata for episode {self.id}")
                return True
            else:
                logger.warning(
                    f"Failed to sync metadata for episode {self.id}: {details_response.error}"
                )
                return False

        except Exception as e:
            import logging

            logger = logging.getLogger(__name__)
            logger.error(f"Error syncing metadata for episode {self.id}: {e}")
            return False

    def sync_metadata_from_bunny(self):
        """Load and cache metadata from Bunny CDN with intelligent caching"""
        if self.metadata_synced:
            return True

        # Find a valid Bunny video ID (main or language-specific)
        video_id_to_sync = self.bunny_video_id
        if not video_id_to_sync:
            # Try to find a language-specific video ID
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                lang_video_id = self.get_language_video_id(lang_code, "bunny")
                if lang_video_id:
                    video_id_to_sync = lang_video_id
                    break

        if not video_id_to_sync:
            return True  # No Bunny video to sync

        # Check if another process already synced this recently
        cache_key = f"metadata_sync_bunny_{video_id_to_sync}"
        try:
            from django.core.cache import cache

            if cache.get(cache_key):
                # Another process synced this recently, refresh from DB
                self.refresh_from_db(fields=["video_duration", "metadata_synced"])
                if self.metadata_synced:
                    return True
        except Exception:
            pass  # nosec B110 - Continue with sync if cache fails

        try:
            import logging

            from .bunny_stream_utils import BunnyStreamClient

            logger = logging.getLogger(__name__)
            client = BunnyStreamClient()
            details_response = client.get_video_details(video_id_to_sync)

            if details_response.success:
                video_details = details_response.data

                # Update duration if missing
                if not self.video_duration:
                    duration = video_details.get("length", 0)
                    if duration and duration > 0:
                        self.video_duration = duration

                # Mark as synced
                self.metadata_synced = True
                self.save(update_fields=["video_duration", "metadata_synced"])

                # Cache sync completion to prevent redundant API calls
                try:
                    from django.core.cache import cache

                    cache.set(cache_key, True, 3600)  # 1 hour
                except Exception:
                    pass  # nosec B110 - Cache failures are non-critical

                logger.info(f"Synced Bunny metadata for episode {self.id}")
                return True
            else:
                logger.warning(
                    f"Failed to sync Bunny metadata for episode {self.id}: {details_response.error}"
                )
                return False

        except Exception as e:
            import logging

            logger = logging.getLogger(__name__)
            logger.error(f"Error syncing Bunny metadata for episode {self.id}: {e}")
            return False

    def sync_metadata(self):
        """Sync metadata from the appropriate provider based on primary_provider"""
        if self.primary_provider == "bunny":
            return self.sync_metadata_from_bunny()
        else:  # Default to Cloudflare
            return self.sync_metadata_from_cloudflare()

    def invalidate_metadata(self):
        """Invalidate all cached metadata and force refresh on next stream"""
        import logging

        logger = logging.getLogger(__name__)

        try:
            from django.core.cache import cache

            # Clear episode metadata cache
            video_id = self.cloudflare_video_id or self.bunny_video_id
            if video_id:
                metadata_cache_key = f"episode_metadata_{self.id}_{video_id}"
                cache.delete(metadata_cache_key)
                logger.info(f"Cleared metadata cache for episode {self.id}")

            # Clear sync status cache for both providers
            if self.cloudflare_video_id:
                sync_cache_key = f"metadata_sync_{self.cloudflare_video_id}"
                cache.delete(sync_cache_key)

            if self.bunny_video_id:
                sync_cache_key = f"metadata_sync_bunny_{self.bunny_video_id}"
                cache.delete(sync_cache_key)

            logger.info(f"Cleared sync cache for episode {self.id}")

            # Note: Django cache doesn't support pattern deletion by default
            # Pattern "*episode_{self.id}*" would need Redis for wildcard delete

        except Exception as e:
            logger.warning(f"Failed to clear cache for episode {self.id}: {e}")

        # Reset database metadata sync flag
        self.metadata_synced = False
        self.save(update_fields=["metadata_synced"])

        logger.info(f"Invalidated all metadata for episode {self.id}")

    def get_stream_url(self, quality="auto"):
        """
        DEPRECATED: Direct URLs no longer supported for security
        Use create_authenticated_stream_url() from cloudflare_utils instead
        """
        # Always return None to force use of signed URLs
        return None

    def get_thumbnail_url(self, timestamp="0s"):
        """Get video thumbnail from the appropriate provider"""
        if self.primary_provider == "bunny" and self.bunny_video_id:
            # Bunny CDN thumbnail URL format
            from core.bunny_settings import get_bunny_config

            config = get_bunny_config()

            # Convert timestamp from "30s" format to seconds integer for Bunny
            if isinstance(timestamp, str) and timestamp.endswith("s"):
                timestamp_seconds = int(timestamp[:-1])
            else:
                timestamp_seconds = 0

            return (
                f"https://{config.pull_zone_hostname}/{self.bunny_video_id}/"
                f"thumbnail_{timestamp_seconds}.jpg"
            )
        elif self.cloudflare_video_id:
            # Cloudflare thumbnail URL (public access allowed)
            base_url = f"https://videodelivery.net/{self.cloudflare_video_id}"
            return f"{base_url}/thumbnails/thumbnail.jpg?time={timestamp}"

        return None

    def get_embed_url(self):
        """
        DEPRECATED: Direct embed URLs no longer supported for security
        Use authenticated streaming URLs instead
        """
        # Always return None to force use of signed URLs
        return None

    def generate_upload_url(self, **kwargs):
        """
        Generate a new Cloudflare direct upload URL for this episode.

        Uses Cloudflare's direct upload API which is optimized for large files.
        The generated URL allows client-side uploads directly to Cloudflare's
        servers, bypassing the Django backend for better performance.

        Returns:
            Dict containing upload information and status
        """
        import logging

        from core.cloudflare_settings import get_cloudflare_config

        from .cloudflare_utils import CloudflareStreamClient

        logger = logging.getLogger(__name__)
        config = get_cloudflare_config()
        client = CloudflareStreamClient()

        # Set parameters optimized for large file uploads
        upload_params = {
            # Extended duration for large files (2 hours max)
            "max_duration_seconds": kwargs.get(
                "max_duration_seconds", config.max_video_duration
            ),
            # Require signed URLs for security
            "require_signed_urls": kwargs.get("require_signed_urls", True),
            # Set creator attribution
            "creator": kwargs.get("creator", f"Episode {self.episode_number}"),
            # Include metadata for tracking
            "meta": kwargs.get(
                "meta",
                {
                    "episode_id": str(self.id),
                    "show": self.show.title,
                    "episode_number": str(self.episode_number),
                    "upload_type": "admin_panel",
                },
            ),
        }

        # Add watermark if configured
        from django.conf import settings

        watermark_uid = getattr(settings, "CLOUDFLARE_WATERMARK_UID", None)
        if watermark_uid:
            upload_params["watermark_uid"] = watermark_uid

        # Upload URL expiry is managed by Cloudflare's default policy (30 days)
        # This provides sufficient time for large file uploads while maintaining security

        response = client.create_direct_upload(**upload_params)

        if not response.success:
            logger.error(
                f"Failed to generate upload URL for episode {self.id}: {response.error}"
            )
            return {
                "success": False,
                "error": response.error,
                "error_code": getattr(response, "error_code", "UNKNOWN_ERROR"),
            }

        result_data = response.data

        # Update episode with new upload details
        upload_url = result_data.get("uploadURL")
        self.cloudflare_video_id = result_data.get("uid")
        self.cloudflare_processing_status = "pending"
        self.save(update_fields=["cloudflare_video_id", "cloudflare_processing_status"])

        logger.info(
            f"Generated upload URL for episode {self.id}, video ID: {self.cloudflare_video_id}"
        )

        return {
            "success": True,
            "video_id": self.cloudflare_video_id,
            "upload_url": upload_url,
            "message": f"Upload URL generated for episode: {self.title}",
        }

    def generate_bunny_tus_upload(self, **kwargs):
        """
        Generate a TUS resumable upload configuration for Bunny CDN.

        This provides better upload reliability with resumable uploads,
        progress tracking, and no API key exposure risk.

        Returns:
            Dict containing TUS upload configuration and authentication
        """
        import logging

        from .bunny_stream_utils import BunnyStreamClient

        logger = logging.getLogger(__name__)
        client = BunnyStreamClient()

        # Prepare video metadata
        upload_params = {
            "title": kwargs.get(
                "title", f"{self.show.title} - Episode {self.episode_number}"
            ),
        }

        # Create resumable upload with TUS configuration
        response = client.create_resumable_upload(**upload_params)

        if not response.success:
            logger.error(
                f"Failed to generate Bunny TUS upload for episode {self.id}: {response.error}"
            )
            return {
                "success": False,
                "error": response.error,
                "error_code": getattr(response, "error_code", "UNKNOWN_ERROR"),
            }

        result_data = response.data

        # Update episode with new upload details
        self.bunny_video_id = result_data.get("guid") or result_data.get("video_id")
        self.bunny_processing_status = "pending"
        self.save(update_fields=["bunny_video_id", "bunny_processing_status"])

        logger.info(
            f"Generated Bunny TUS upload for episode {self.id}, video ID: {self.bunny_video_id}"
        )

        return {
            "success": True,
            "video_id": self.bunny_video_id,
            "upload_type": "tus_resumable",
            "tus_endpoint": result_data.get("tus_endpoint"),
            "upload_url": result_data.get("upload_url"),  # For compatibility
            "headers": result_data.get("headers", {}),
            "metadata": result_data.get("metadata", {}),
            "expiration_time": result_data.get("expiration_time"),
            "expires_in": result_data.get("expires_in", 3600),
            "message": f"Bunny TUS resumable upload ready for episode: {self.title}",
        }

    def refresh_cloudflare_status(self):
        """
        Refresh processing status from Cloudflare.
        Returns True if status was updated.
        """
        from .cloudflare_utils import update_episode_from_cloudflare

        return update_episode_from_cloudflare(self)

    def refresh_bunny_status(self):
        """
        Refresh processing status from Bunny CDN.
        Returns True if status was updated.
        """
        from django.conf import settings

        if not self.bunny_video_id:
            has_any_video = False
            for lang_code, _ in settings.LANGUAGES:
                if self.get_language_video_id(lang_code, "bunny"):
                    has_any_video = True
                    break

            if not has_any_video:
                return False

        try:
            import logging

            from .bunny_stream_utils import BunnyStreamClient

            logger = logging.getLogger(__name__)
            client = BunnyStreamClient()
            any_updated = False
            videos_to_check = []

            if self.bunny_video_id:
                videos_to_check.append(("main", self.bunny_video_id))

            for lang_code, _ in settings.LANGUAGES:
                lang_video_id = self.get_language_video_id(lang_code, "bunny")
                if lang_video_id and lang_video_id != self.bunny_video_id:
                    videos_to_check.append((lang_code, lang_video_id))

            for identifier, video_id in videos_to_check:
                response = client.get_video_details(video_id)

                if response.success:
                    video_data = response.data
                    old_status = (
                        self.get_language_status(identifier, "bunny")
                        if identifier != "main"
                        else None
                    )

                    status_obj = video_data.get("status", {})
                    if isinstance(status_obj, dict):
                        # New API format: status: { state: "ready" | "processing" | "failed" }
                        status_state = status_obj.get("state", "").lower()
                        if status_state == "ready":
                            new_status = "ready"
                        elif status_state == "processing":
                            new_status = "processing"
                        elif status_state == "failed":
                            # Check if there's a bunny_status that indicates success
                            bunny_status = video_data.get("meta", {}).get(
                                "bunny_status", 0
                            )
                            if bunny_status == 4:  # Successfully processed
                                new_status = "ready"
                            else:
                                new_status = "failed"
                        else:
                            new_status = "processing"
                    else:
                        # Legacy format: status is a number
                        bunny_status = status_obj or video_data.get("status", 0)
                        if bunny_status == 4:  # Finished processing
                            new_status = "ready"
                        elif bunny_status == 3:  # Processing
                            new_status = "processing"
                        elif bunny_status == 2:  # Uploaded, awaiting processing
                            new_status = "processing"
                        elif bunny_status == 1:  # Created, awaiting upload
                            new_status = "pending"
                        else:
                            new_status = "failed"

                    if identifier == "main":
                        # Main video ID - update default language field
                        # episode.bunny_processing_status accesses default language via django-modeltranslation
                        from django.conf import settings

                        default_lang = settings.LANGUAGE_CODE
                        old_default_status = self.get_language_status(
                            default_lang, "bunny"
                        )
                        if old_default_status != new_status:
                            self.set_language_status(default_lang, new_status, "bunny")
                            any_updated = True
                            logger.info(
                                f"Updated Bunny status for episode {self.id} "
                                f"(main/{default_lang}): {old_default_status} -> {new_status}"
                            )
                    else:
                        if old_status != new_status:
                            self.set_language_status(identifier, new_status, "bunny")
                            any_updated = True
                            logger.info(
                                f"Updated Bunny status for episode {self.id} ({identifier}): "
                                f"{old_status} -> {new_status}"
                            )

                    # Update duration if available
                    duration = video_data.get("duration", 0) or video_data.get(
                        "length", 0
                    )
                    if duration and not self.video_duration:
                        self.video_duration = duration
                        any_updated = True
                        logger.info(
                            f"Updated duration for episode {self.id}: {self.video_duration} -> {duration}"
                        )
                else:
                    logger.warning(
                        f"Failed to refresh Bunny status for episode {self.id} ({identifier}): {response.error}"
                    )

            if any_updated:
                self.save()

            return any_updated

        except Exception as e:
            import logging

            logger = logging.getLogger(__name__)
            logger.error(f"Error refreshing Bunny status for episode {self.id}: {e}")
            return False

    def refresh_video_status(self):
        """Refresh status from the appropriate provider based on primary_provider"""
        if self.primary_provider == "bunny":
            return self.refresh_bunny_status()
        else:  # Default to Cloudflare
            return self.refresh_cloudflare_status()

    def save(self, *args, **kwargs):
        """Override save to automatically invalidate cache when key fields change"""
        # Fields that affect cached metadata
        cache_affecting_fields = [
            "cloudflare_video_id",
            "bunny_video_id",
            "preferred_provider",
            "cloudflare_processing_status",
            "bunny_processing_status",
            "is_active",
            "title",
            "video_duration",
        ]

        # Check if this is an update and if cache-affecting fields changed
        if self.pk:  # Existing object
            try:
                old_instance = Episode.objects.get(pk=self.pk)
                should_invalidate = any(
                    getattr(old_instance, field) != getattr(self, field)
                    for field in cache_affecting_fields
                )

                if should_invalidate:
                    import logging

                    logger = logging.getLogger(__name__)
                    logger.info(
                        f"Auto-invalidating cache for episode {self.id} due to field changes"
                    )
                    # Invalidate cache before saving to ensure fresh data on next request
                    self._clear_caches_without_save()
            except Episode.DoesNotExist:
                pass  # Object was deleted, nothing to compare

        super().save(*args, **kwargs)

    def _clear_caches_without_save(self):
        """Clear caches without triggering save (to avoid recursion)"""
        try:
            from django.core.cache import cache

            # Clear episode metadata cache for both providers
            video_id = self.cloudflare_video_id or self.bunny_video_id
            if video_id:
                metadata_cache_key = f"episode_metadata_{self.id}_{video_id}"
                cache.delete(metadata_cache_key)

            # Clear sync status cache for both providers
            if self.cloudflare_video_id:
                sync_cache_key = f"metadata_sync_{self.cloudflare_video_id}"
                cache.delete(sync_cache_key)

            if self.bunny_video_id:
                sync_cache_key = f"metadata_sync_bunny_{self.bunny_video_id}"
                cache.delete(sync_cache_key)

        except Exception as e:
            import logging

            logger = logging.getLogger(__name__)
            logger.warning(f"Failed to auto-clear cache for episode {self.id}: {e}")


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

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Metadata for {self.episode.title}"


class EpisodeSubtitle(models.Model):
    """
    Subtitle/caption track for an episode's audio language video.

    Two scopes:
    - Episode-level (audio_language=NULL): Shared across all audio tracks (e.g. English subs).
      Uploaded once, pushed to every audio language video on both providers.
    - Audio-specific (audio_language set): Only for that audio track (e.g. Tamil, Tanglish).

    VTT files are uploaded to Cloudflare + Bunny directly. Azure Blob stores a backup copy only.
    Frontend fetches captions directly from the stream provider, never from our server.
    """

    episode = models.ForeignKey(
        Episode, on_delete=models.CASCADE, related_name="subtitles"
    )
    # NULL = episode-level subtitle shared across all audio languages
    audio_language = models.ForeignKey(
        Language,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        help_text="NULL for episode-level subtitles (e.g. English), set for audio-specific (e.g. Tamil, Tanglish)",
    )
    subtitle_language_code = models.CharField(
        max_length=10,
        help_text="Language code (max 3 chars a-z): en, ta, tae (Tanglish), hi, hie (Hinglish), etc.",
    )
    subtitle_label = models.CharField(
        max_length=50,
        help_text="Display label: English, Tamil, Tanglish, etc.",
    )

    # Azure Blob backup (never served to users)
    vtt_backup = models.FileField(
        upload_to="subtitles/",
        blank=True,
        null=True,
        help_text="Backup copy in Azure Blob. Not served to users.",
    )

    # Provider upload status for audio-specific subtitles
    cloudflare_uploaded = models.BooleanField(default=False)
    bunny_uploaded = models.BooleanField(default=False)

    # Provider sync status for episode-level subtitles (per audio language video)
    # Format: {"ta": {"cloudflare": true, "bunny": true}, "hi": {"cloudflare": true, "bunny": false}}
    provider_sync_status = models.JSONField(
        default=dict,
        blank=True,
        help_text="Per-audio-language sync status for episode-level subtitles",
    )

    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("episode", "audio_language", "subtitle_language_code")
        ordering = ["episode", "audio_language", "subtitle_language_code"]

    def __str__(self):
        scope = self.audio_language.code if self.audio_language else "all"
        return f"{self.episode.title} [{scope}] - {self.subtitle_label}"

    @property
    def is_episode_level(self):
        """Episode-level subtitles are shared across all audio tracks."""
        return self.audio_language is None


class Season(models.Model):
    show = models.ForeignKey(Show, on_delete=models.CASCADE, related_name="seasons")
    number = models.PositiveIntegerField()
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    history = HistoricalRecords()

    class Meta:
        unique_together = ("show", "number")
        ordering = ["number"]

    def __str__(self):
        return f"{self.show.title} - Season {self.number}"


class Rating(models.Model):
    """
    User ratings for shows (1-5 stars) with feedback comments.
    One rating per user per show.
    Both rating and comment are completely optional - users can submit without either.
    """

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="show_ratings"
    )
    show = models.ForeignKey(Show, on_delete=models.CASCADE, related_name="ratings")
    rating = models.PositiveSmallIntegerField(
        help_text="Rating from 1 to 5 stars (optional)",
        choices=[
            (1, "1 Star"),
            (2, "2 Stars"),
            (3, "3 Stars"),
            (4, "4 Stars"),
            (5, "5 Stars"),
        ],
        null=True,
        blank=True,
    )
    comment = models.TextField(
        blank=True,
        null=True,
        help_text="Optional feedback comment from user",
    )
    popup_shown = models.BooleanField(
        default=False,
        help_text="Whether the rating popup has been shown to this user for this show",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    history = HistoricalRecords()

    class Meta:
        unique_together = ("user", "show")
        ordering = ["-updated_at"]

    def __str__(self):
        return f"{self.user.email} - {self.show.title}: {self.rating} stars"

    def save(self, *args, **kwargs):
        """Invalidate show metadata cache on save"""
        super().save(*args, **kwargs)
        # Invalidate metadata cache for this show
        from contents.cache_service import content_cache

        content_cache.invalidate_show_metadata(self.show_id)
        content_cache.invalidate_show_all_caches(self.show_id)
