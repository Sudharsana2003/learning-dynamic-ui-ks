from rest_framework import serializers

from django.contrib.auth import get_user_model

from contents.models import Episode
from contents.serializers import EpisodeSerializer, ShowSerializer

from .models import Reservation, SavedShow, UserEpisodeUnlock, VideoWatchHistory

User = get_user_model()


class UserEpisodeUnlockSerializer(serializers.ModelSerializer):
    """Serializer for user episode unlock records"""

    episode_details = EpisodeSerializer(source="episode", read_only=True)
    episode_title = serializers.CharField(source="episode.title", read_only=True)
    show_title = serializers.CharField(source="episode.show.title", read_only=True)
    user_username = serializers.CharField(source="user.username", read_only=True)

    class Meta:
        model = UserEpisodeUnlock
        fields = [
            "id",
            "user",
            "episode",
            "coins_spent",
            "unlock_method",
            "unlocked_at",
            "episode_details",
            "episode_title",
            "show_title",
            "user_username",
        ]
        read_only_fields = ["user", "unlocked_at"]


class EpisodeUnlockRequestSerializer(serializers.Serializer):
    """Serializer for episode unlock requests"""

    episode_id = serializers.IntegerField(min_value=1)
    unlock_method = serializers.ChoiceField(
        choices=UserEpisodeUnlock.UNLOCK_METHODS, default="coins"
    )

    def validate_episode_id(self, value):
        """Validate that episode exists and is active"""
        try:
            Episode.objects.get(id=value, is_active=True)
            return value
        except Episode.DoesNotExist:
            raise serializers.ValidationError("Episode not found or not available")


class UserProgressStatsSerializer(serializers.Serializer):
    """Serializer for user progress statistics"""

    total_unlocks = serializers.IntegerField()
    total_coins_spent = serializers.IntegerField()
    unlock_methods_breakdown = serializers.DictField()
    shows_in_progress = serializers.IntegerField()
    completed_shows = serializers.IntegerField()
    favorite_genres = serializers.ListField(child=serializers.CharField())
    recent_unlocks = UserEpisodeUnlockSerializer(many=True, read_only=True)


class EpisodeAccessStatusSerializer(serializers.Serializer):
    """Serializer for episode access status"""

    episode_id = serializers.IntegerField()
    has_access = serializers.BooleanField()
    access_reason = serializers.CharField()
    coin_cost = serializers.IntegerField()
    user_balance = serializers.IntegerField()
    can_afford = serializers.BooleanField()
    already_unlocked = serializers.BooleanField()
    unlock_method = serializers.CharField(required=False)
    unlocked_at = serializers.DateTimeField(required=False)
    has_weekend_pass = serializers.BooleanField(required=False, default=False)
    weekend_pass_expires_at = serializers.CharField(required=False, allow_null=True)


class ReservationSerializer(serializers.ModelSerializer):
    """Serializer for show reservations"""

    show = ShowSerializer()

    class Meta:
        model = Reservation
        fields = ["id", "show", "created_at"]


class SavedShowSerializer(serializers.ModelSerializer):
    show = ShowSerializer()

    class Meta:
        model = SavedShow
        fields = ["id", "show", "created_at"]


class ShowBookmarkRequestSerializer(serializers.Serializer):
    show_id = serializers.IntegerField(min_value=1)


class VideoStreamSerializer(serializers.Serializer):
    """Serializer for video streaming URLs and metadata with multi-language support"""

    stream_url = serializers.URLField(allow_null=True)
    thumbnail_url = serializers.URLField(allow_null=True)
    poster_url = serializers.URLField(allow_null=True)
    expires_at = serializers.DateTimeField(allow_null=True)
    duration_seconds = serializers.IntegerField(default=1800)
    quality = serializers.CharField(default="auto")
    language_code = serializers.CharField(allow_null=True, required=False)

    # Security metadata
    is_authenticated = serializers.BooleanField(default=True)
    requires_entitlement = serializers.BooleanField(default=True)
    ip_restricted = serializers.BooleanField(default=True)


class AudioTrackSerializer(serializers.Serializer):
    """Serializer for audio track information - enhanced"""

    language_code = serializers.CharField()
    language_name = serializers.CharField()
    track_label = serializers.CharField()
    is_default = serializers.BooleanField()
    is_ready = serializers.BooleanField()
    processing_status = serializers.CharField()
    cloudflare_track_id = serializers.CharField(allow_null=True)


class EpisodeMetadataSerializer(serializers.Serializer):
    """Serializer for comprehensive episode metadata"""

    episode_id = serializers.IntegerField()
    cloudflare_video_id = serializers.CharField(allow_null=True)
    title = serializers.CharField()
    duration = serializers.FloatField(allow_null=True)
    processing_status = serializers.CharField()

    # Multi-language support
    available_languages = serializers.ListField(child=serializers.CharField())
    default_language = serializers.CharField(allow_null=True)
    audio_tracks = AudioTrackSerializer(many=True)

    # Technical metadata (optional fields from Cloudflare)
    thumbnails = serializers.DictField(required=False)
    cloudflare_metadata = serializers.DictField(required=False)


class EpisodePlaybackSerializer(serializers.Serializer):
    """Serializer for episode playback data with access control"""

    episode_id = serializers.IntegerField()
    show_id = serializers.IntegerField()
    episode_title = serializers.CharField()
    show_title = serializers.CharField()

    # Access control
    has_access = serializers.BooleanField()
    access_reason = serializers.CharField()
    is_show_saved = serializers.BooleanField(
        required=False,
    )

    # Video streaming data
    stream_data = VideoStreamSerializer(allow_null=True)

    # Episode metadata
    description = serializers.CharField(allow_null=True)
    duration = serializers.IntegerField(allow_null=True)
    episode_number = serializers.IntegerField(allow_null=True)
    season_number = serializers.IntegerField(allow_null=True)

    # Multi-language support
    available_languages = serializers.ListField(
        child=serializers.CharField(), required=False
    )
    default_language = serializers.CharField(allow_null=True, required=False)
    audio_tracks = AudioTrackSerializer(many=True, required=False)
    processing_status = serializers.CharField(required=False)

    # User progress data
    resume_position = serializers.FloatField(allow_null=True, required=False)
    watch_percentage = serializers.FloatField(allow_null=True, required=False)

    # Unlock information
    coin_cost = serializers.IntegerField()
    user_balance = serializers.IntegerField()
    can_afford = serializers.BooleanField()
    already_unlocked = serializers.BooleanField()
    unlock_method = serializers.CharField(required=False, allow_null=True)
    unlocked_at = serializers.DateTimeField(required=False, allow_null=True)

    # Subscription information
    has_subscription = serializers.BooleanField(required=False, default=False)
    subscription_plan = serializers.CharField(required=False, allow_null=True)

    # Weekend pass information
    has_weekend_pass = serializers.BooleanField(required=False, default=False)
    weekend_pass_expires_at = serializers.CharField(required=False, allow_null=True)

    # Subtitles
    subtitles = serializers.ListField(
        child=serializers.DictField(), required=False, default=list
    )


class VideoAccessRequestSerializer(serializers.Serializer):
    """Serializer for video access requests with language support"""

    episode_id = serializers.IntegerField(min_value=1)
    language_code = serializers.CharField(
        max_length=10,
        required=False,
        allow_blank=True,
        help_text="Language code for audio track (e.g., 'hi', 'ta', 'en')",
    )

    def validate_episode_id(self, value):
        """Validate that episode exists and is active"""
        try:
            Episode.objects.get(id=value, is_active=True)
            return value
        except Episode.DoesNotExist:
            raise serializers.ValidationError("Episode not found or not available")

    def validate_language_code(self, value):
        """Validate language code if provided"""
        if value:
            from language.models import Language

            if not Language.objects.filter(code=value, is_active=True).exists():
                raise serializers.ValidationError(
                    f"Language '{value}' is not available"
                )
        return value


class EpisodeListSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="title")
    show = ShowSerializer(read_only=True)
    locked = serializers.SerializerMethodField()
    thumbnail_url = serializers.SerializerMethodField()
    season_number = serializers.IntegerField(
        source="season.number", read_only=True, allow_null=True
    )
    season_title = serializers.CharField(
        source="season.title", read_only=True, allow_null=True
    )

    class Meta:
        model = Episode
        fields = [
            "id",
            "name",
            "show",
            "unlock_time",
            "episode_number",
            "season_number",
            "season_title",
            "coin_cost",
            "video_duration",
            "locked",
            "thumbnail_url",
        ]

    def get_locked(self, obj):
        """
        Determine if episode is locked for the current user.

        Three mutually exclusive monetization modes (only one active at a time):
        1. Coin economy (`enable_coin_system`): locked if coin_cost > 0
        2. IAP content purchase (`enable_show_level_unlock`): locked if global position > 5
        3. Subscription (`enable_membership`): premium access bypasses all locks
        """
        from core.feature_flags import is_feature_enabled

        coin_system_enabled = is_feature_enabled("enable_coin_system")
        iap_enabled = is_feature_enabled("enable_show_level_unlock")
        request = self.context.get("request")

        # Determine if episode needs locking under each system
        coin_locked = coin_system_enabled and obj.coin_cost > 0
        # IAP uses global episode position across all seasons (not per-season episode_number)
        iap_locked = False
        if iap_enabled:
            global_index = self._get_global_episode_index(request, obj)
            iap_locked = global_index > 5

        # If neither system locks this episode, it's free
        if not coin_locked and not iap_locked:
            return False

        if (
            not request
            or not hasattr(request, "user")
            or not request.user.is_authenticated
        ):
            return True

        # Check subscription (bypasses everything)
        has_subscription = self._get_cached_subscription_status(request)
        if has_subscription:
            return False

        # Check existing episode unlocks (covers both coin unlocks and IAP-created unlocks)
        unlocked_episode_ids = self._get_cached_unlocked_episodes(request)
        if obj.id in unlocked_episode_ids:
            return False

        # Check IAP content purchases (series or episode)
        if iap_locked:
            content_purchased = self._get_cached_content_purchases(request)
            if obj.show_id in content_purchased["series_ids"]:
                return False
            if obj.id in content_purchased["episode_ids"]:
                return False

        # Still locked
        return True

    def _get_cached_subscription_status(self, request):
        """
        Get subscription status with request-level caching to avoid N+1 queries.
        The status is cached on the request object for the duration of the request.
        """
        cache_key = "_kadhai_has_subscription"

        # Check if already cached on request
        if hasattr(request, cache_key):
            return getattr(request, cache_key)

        # Query subscription status once
        from payment_integration.services import UnifiedPurchaseService

        has_subscription = UnifiedPurchaseService().has_active_subscription(
            request.user
        )

        # Cache on request object
        setattr(request, cache_key, has_subscription)

        return has_subscription

    def _get_cached_unlocked_episodes(self, request):
        """
        Get set of unlocked episode IDs with request-level caching to avoid N+1 queries.
        """
        cache_key = "_kadhai_unlocked_episode_ids"

        # Check if already cached on request
        if hasattr(request, cache_key):
            return getattr(request, cache_key)

        # Query all unlocked episodes for this user in one query
        from .models import UserEpisodeUnlock

        unlocked_ids = set(
            UserEpisodeUnlock.objects.filter(user=request.user).values_list(
                "episode_id", flat=True
            )
        )

        # Cache on request object
        setattr(request, cache_key, unlocked_ids)

        return unlocked_ids

    def _get_global_episode_index(self, request, obj):
        """
        Get 1-based global position of an episode within its show,
        ordered by season number then episode number.
        Cached per request to avoid repeated queries.
        """
        cache_key = f"_kadhai_episode_order_{obj.show_id}"

        if request and hasattr(request, cache_key):
            order_map = getattr(request, cache_key)
        else:
            from contents.models import Episode

            episode_ids = list(
                Episode.objects.filter(show_id=obj.show_id, is_active=True)
                .order_by("season__number", "episode_number")
                .values_list("id", flat=True)
            )
            order_map = {eid: idx + 1 for idx, eid in enumerate(episode_ids)}
            if request:
                setattr(request, cache_key, order_map)

        return order_map.get(obj.id, 999)

    def _get_cached_content_purchases(self, request):
        """
        Get content purchase data with request-level caching.
        Returns dict with series_ids and episode_ids that user has purchased.
        """
        cache_key = "_kadhai_content_purchases"

        if hasattr(request, cache_key):
            return getattr(request, cache_key)

        from payment_integration.models import ContentPurchaseOrder

        # Get completed series purchases
        series_ids = set(
            ContentPurchaseOrder.objects.filter(
                user=request.user,
                product__product_type="series_unlock",
                status="completed",
            ).values_list("show_id", flat=True)
        )

        # Get completed episode purchases
        episode_ids = set(
            ContentPurchaseOrder.objects.filter(
                user=request.user,
                product__product_type="episode_unlock",
                status="completed",
            ).values_list("episode_id", flat=True)
        )

        result = {"series_ids": series_ids, "episode_ids": episode_ids}
        setattr(request, cache_key, result)

        return result

    def get_thumbnail_url(self, obj):
        return obj.show.thumbnail if obj.show else None


class EpisodeListFollowRequestSerializer(serializers.Serializer):
    episode_id = serializers.IntegerField()


class EpisodeInListStatusSerializer(serializers.Serializer):
    episode_id = serializers.IntegerField()
    in_list = serializers.BooleanField()


class VideoWatchHistorySerializer(serializers.ModelSerializer):
    """Serializer for video watch history records"""

    episode = EpisodeListSerializer(read_only=True)

    class Meta:
        model = VideoWatchHistory
        fields = [
            "id",
            "episode",
            "session_start",  # Timestamp when viewing session began
            "position_reached",  # Last playback position in seconds
            "total_video_duration",  # Total episode duration in seconds
            "completion_percentage",  # Calculated percentage of video watched
            "completed",  # Boolean property indicating full completion
        ]
        read_only_fields = ["session_start"]


class LanguageSwitchRequestSerializer(serializers.Serializer):
    """Serializer for switching language and getting new stream URL"""

    episode_id = serializers.IntegerField(min_value=1)
    language_code = serializers.CharField(
        max_length=10,
        help_text="New language code for audio track (e.g., 'hi', 'ta', 'en')",
    )

    def validate_episode_id(self, value):
        """Validate that episode exists and is active"""
        try:
            Episode.objects.get(id=value, is_active=True)
            return value
        except Episode.DoesNotExist:
            raise serializers.ValidationError("Episode not found or not available")

    def validate_language_code(self, value):
        """Validate language code"""
        from language.models import Language

        if not Language.objects.filter(code=value).exists():
            raise serializers.ValidationError(f"Invalid language code: {value}")
        return value


class VideoStreamResponseSerializer(serializers.Serializer):
    """Serializer for video stream response data"""

    stream_url = serializers.URLField()
    thumbnail_url = serializers.URLField(allow_null=True)
    poster_url = serializers.URLField(allow_null=True)
    expires_at = serializers.DateTimeField(allow_null=True)
    duration_seconds = serializers.IntegerField()
    video_duration_seconds = serializers.FloatField()
    is_authenticated = serializers.BooleanField()
    requires_entitlement = serializers.BooleanField()
    ip_restricted = serializers.BooleanField()
    provider = serializers.CharField()
    language = serializers.DictField()
