from rest_framework import serializers

from django.contrib.auth import get_user_model

from contents.models import Episode
from contents.serializers import EpisodeSerializer, GenreSerializer, ShowSerializer

from .models import Reservation, UserEpisodeUnlock, SavedEpisode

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


class ReservationSerializer(serializers.ModelSerializer):
    """Serializer for show reservations"""
    show = ShowSerializer()

    class Meta:
        model = Reservation
        fields = ["id", "show", "created_at"]


class VideoStreamSerializer(serializers.Serializer):
    """Serializer for video streaming URLs and metadata with multi-language support"""

    stream_url = serializers.URLField(allow_null=True)
    thumbnail_url = serializers.URLField(allow_null=True)
    poster_url = serializers.URLField(allow_null=True)
    expires_at = serializers.DateTimeField(allow_null=True)
    duration_seconds = serializers.IntegerField(default=1800)
    quality = serializers.CharField(default="hls")
    language_code = serializers.CharField(allow_null=True, required=False)

    # Security metadata
    is_authenticated = serializers.BooleanField(default=True)
    requires_entitlement = serializers.BooleanField(default=True)
    ip_restricted = serializers.BooleanField(default=True)
    platform_restricted = serializers.BooleanField(default=True)


class AudioTrackSerializer(serializers.Serializer):
    """Serializer for audio track information - simplified"""

    language_code = serializers.CharField()
    language_name = serializers.CharField()
    track_label = serializers.CharField()
    is_default = serializers.BooleanField()
    is_ready = serializers.BooleanField()


class EpisodeMetadataSerializer(serializers.Serializer):
    """Serializer for comprehensive episode metadata"""

    episode_id = serializers.IntegerField()
    cloudflare_video_id = serializers.CharField()
    title = serializers.CharField()
    duration = serializers.FloatField(allow_null=True)
    processing_status = serializers.CharField()

    # Multi-language support
    available_languages = serializers.ListField(child=serializers.CharField())
    default_language = serializers.CharField(allow_null=True)
    audio_tracks = AudioTrackSerializer(many=True)

    # Platform restrictions
    platform_restrictions = serializers.ListField(child=serializers.CharField())
    is_mobile_only = serializers.BooleanField()

    # Technical metadata (optional fields from Cloudflare)
    thumbnails = serializers.DictField(required=False)
    cloudflare_metadata = serializers.DictField(required=False)


class EpisodePlaybackSerializer(serializers.Serializer):
    """Serializer for episode playback data with access control"""

    episode_id = serializers.IntegerField()
    episode_title = serializers.CharField()
    show_title = serializers.CharField()

    # Access control
    has_access = serializers.BooleanField()
    access_reason = serializers.CharField()

    # Video streaming data
    stream_data = VideoStreamSerializer(allow_null=True)

    # Episode metadata
    description = serializers.CharField(allow_null=True)
    duration = serializers.IntegerField(allow_null=True)
    episode_number = serializers.IntegerField(allow_null=True)
    season_number = serializers.IntegerField(allow_null=True)

    # Unlock information
    coin_cost = serializers.IntegerField()
    user_balance = serializers.IntegerField()
    can_afford = serializers.BooleanField()
    already_unlocked = serializers.BooleanField()
    unlock_method = serializers.CharField(required=False, allow_null=True)
    unlocked_at = serializers.DateTimeField(required=False, allow_null=True)


class VideoAccessRequestSerializer(serializers.Serializer):
    """Serializer for video access requests with multi-language support"""

    episode_id = serializers.IntegerField(min_value=1)
    quality = serializers.ChoiceField(choices=["hls", "mp4", "embed"], default="hls")
    duration_seconds = serializers.IntegerField(
        min_value=300,  # 5 minutes minimum
        max_value=3600,  # 1 hour maximum
        default=1800,  # 30 minutes default
    )
    language_code = serializers.CharField(
        max_length=10,
        required=False,
        allow_null=True,
        help_text="Language code for audio track (e.g., 'hi', 'en', 'ta')",
    )
    platform = serializers.ChoiceField(
        choices=["android", "ios"],
        required=False,
        help_text="Mobile platform for platform-specific optimizations",
    )

    def validate_episode_id(self, value):
        """Validate that episode exists and is active"""
        try:
            Episode.objects.get(id=value, is_active=True)
            return value
        except Episode.DoesNotExist:
            raise serializers.ValidationError("Episode not found or not available")

    def validate_language_code(self, value):
        """Validate that language code is supported"""
        if value:
            from language.models import Language

            try:
                Language.objects.get(code=value)
                return value
            except Language.DoesNotExist:
                raise serializers.ValidationError(
                    f"Language code '{value}' is not supported"
                )
                
class EpisodeListSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="title")
    genre = GenreSerializer(read_only=True)
    show = ShowSerializer(read_only=True)

    class Meta:
        model = Episode
        fields = ["id", "name", "show", "unlock_time", "episode_number", "genre", "coin_cost", "video_duration"]
        
        
class EpisodeListFollowRequestSerializer(serializers.Serializer):
    episode_id = serializers.IntegerField()

class EpisodeInListStatusSerializer(serializers.Serializer):
    episode_id = serializers.IntegerField()
    in_list = serializers.BooleanField()

class UserEpisodeListItemSerializer(serializers.ModelSerializer):
    episode = EpisodeListSerializer(read_only=True)

    class Meta:
        model = SavedEpisode
        fields = ("id", "episode", "created_at")
