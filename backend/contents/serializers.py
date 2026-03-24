from rest_framework import serializers

from django.db.models import Avg, Sum

from user_progress.models import Reservation
from utils.translation_utils import get_translated_field_value

from .models import Episode, Genre, Rating, Season, Show, Trailer, TrailerLike


class GenreSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()

    class Meta:
        model = Genre
        fields = ["id", "name", "tag_image"]

    def get_name(self, obj):
        """Return translated genre name based on current language"""
        return get_translated_field_value(obj, "name")


class ShowMetadataSerializer(serializers.Serializer):
    """Serializer for cached show metadata aggregations"""

    show_id = serializers.IntegerField()
    episode_count = serializers.IntegerField()
    total_views = serializers.IntegerField(default=0)
    average_rating = serializers.FloatField(default=0.0)
    is_active = serializers.BooleanField()
    last_updated = serializers.DateTimeField(required=False, allow_null=True)


class ShowSerializer(serializers.ModelSerializer):
    """
    Full show serializer with rating statistics.

    For optimal performance, apply these query optimizations at the VIEW level:
        .select_related("genre")
        .prefetch_related("trailers")
        .annotate(avg_rating=Avg("ratings__rating"), rating_count=Count("ratings"))
    """

    genre = GenreSerializer(read_only=True)
    episode_count = serializers.SerializerMethodField(read_only=True)
    reserved_count = serializers.SerializerMethodField(read_only=True)
    title = serializers.SerializerMethodField()
    description = serializers.SerializerMethodField()
    trailers = serializers.SerializerMethodField()
    average_rating = serializers.SerializerMethodField()
    total_ratings = serializers.SerializerMethodField()

    class Meta:
        model = Show
        fields = "__all__"

    def get_episode_count(self, obj):
        from django.db.models import Q

        return obj.episodes.filter(
            Q(is_active=True),
            Q(season__isnull=True) | Q(season__is_active=True),
        ).count()

    def get_reserved_count(self, obj):
        return Reservation.objects.filter(show=obj).count()

    def get_title(self, obj):
        """Return translated show title based on current language"""
        return get_translated_field_value(obj, "title")

    def get_description(self, obj):
        """Return translated show description based on current language"""
        return get_translated_field_value(obj, "description")

    def get_trailers(self, obj):
        """Return active trailers for this show"""
        trailers = obj.trailers.filter(is_active=True).order_by("order")
        # Forward declare TrailerListSerializer to avoid circular imports
        from .serializers import TrailerListSerializer

        return TrailerListSerializer(trailers, many=True, context=self.context).data

    def get_average_rating(self, obj):
        """
        Return average rating.
        Uses annotated 'avg_rating' from view if available, otherwise queries.
        """
        # Check if value was pre-computed via annotation at view level
        if hasattr(obj, "avg_rating"):
            avg = obj.avg_rating
            return round(avg, 2) if avg else 0.0

        # Fallback to query (not optimal - prefer annotating in view)
        avg = Rating.objects.filter(show=obj).aggregate(Avg("rating"))["rating__avg"]
        return round(avg, 2) if avg else 0.0

    def get_total_ratings(self, obj):
        """
        Return total number of ratings.
        Uses annotated 'rating_count' from view if available, otherwise queries.
        """
        # Check if value was pre-computed via annotation at view level
        if hasattr(obj, "rating_count"):
            return obj.rating_count

        # Fallback to query (not optimal - prefer annotating in view)
        return Rating.objects.filter(show=obj).count()


class ShowListSerializer(serializers.ModelSerializer):
    """Optimized serializer for show lists with translation support"""

    episode_count = serializers.SerializerMethodField(read_only=True)
    season_count = serializers.SerializerMethodField(read_only=True)
    genre = GenreSerializer(read_only=True)  # Return genre as object
    reserved_count = serializers.SerializerMethodField(read_only=True)
    total_views = serializers.SerializerMethodField(read_only=True)
    title = serializers.SerializerMethodField()
    description = serializers.SerializerMethodField()

    class Meta:
        model = Show
        fields = [
            "id",
            "title",
            "description",
            "thumbnail",
            "word_art",
            "genre",
            "is_coming_soon",
            "created_at",
            "tags",
            "episode_count",
            "season_count",
            "reserved_count",
            "total_views",
        ]

    def to_representation(self, obj):
        representation = super().to_representation(obj)
        if obj.is_coming_soon:
            user = self.context["request"].user
            is_reserved = Reservation.objects.filter(user=user, show=obj).exists()
            representation["is_reserved"] = is_reserved
        return representation

    def get_reserved_count(self, obj):
        # Use annotated value if available, otherwise fallback to query
        if hasattr(obj, "reserved_count"):
            return obj.reserved_count
        return Reservation.objects.filter(show=obj).count()

    def get_episode_count(self, obj):
        # Use annotated value if available, otherwise fallback to query
        if hasattr(obj, "episode_count"):
            return obj.episode_count
        from django.db.models import Q

        return obj.episodes.filter(
            Q(is_active=True),
            Q(season__isnull=True) | Q(season__is_active=True),
        ).count()

    def get_season_count(self, obj):
        if hasattr(obj, "season_count"):
            return obj.season_count
        return obj.seasons.filter(is_active=True).count()

    def get_title(self, obj):
        """Return translated show title based on current language"""
        return get_translated_field_value(obj, "title")

    def get_description(self, obj):
        """Return translated show description based on current language"""
        return get_translated_field_value(obj, "description")

    def get_total_views(self, obj):
        """Calculate total views from all episodes of this show"""
        # Use annotated value if available, otherwise fallback to query
        if hasattr(obj, "total_episode_views"):
            return obj.total_episode_views or 0
        total = obj.episodes.aggregate(total_views=Sum("total_views"))["total_views"]
        return total or 0


class EpisodeSerializer(serializers.ModelSerializer):
    show_title = serializers.SerializerMethodField()
    formatted_duration = serializers.CharField(read_only=True)
    title = serializers.SerializerMethodField()

    class Meta:
        model = Episode
        fields = "__all__"

    def get_show_title(self, obj):
        """Return translated show title based on current language"""
        return get_translated_field_value(obj.show, "title")

    def get_title(self, obj):
        """Return translated episode title based on current language"""
        return get_translated_field_value(obj, "title")


class EpisodeListSerializer(serializers.ModelSerializer):
    """Optimized serializer for episode lists with translation support"""

    show_title = serializers.SerializerMethodField()
    title = serializers.SerializerMethodField()

    class Meta:
        model = Episode
        fields = [
            "id",
            "title",
            "episode_number",
            "thumbnail",
            "is_free",
            "coin_cost",
            "view_count",
            "duration_seconds",
            "release_date",
            "show_title",
        ]

    def get_show_title(self, obj):
        """Return translated show title based on current language"""
        return get_translated_field_value(obj.show, "title")

    def get_title(self, obj):
        """Return translated episode title based on current language"""
        return get_translated_field_value(obj, "title")


class EpisodeDetailSerializer(serializers.ModelSerializer):
    show = ShowSerializer(read_only=True)
    title = serializers.SerializerMethodField()

    class Meta:
        model = Episode
        fields = [
            "id",
            "show",
            "title",
            "episode_number",
        ]

    def get_title(self, obj):
        """Return translated episode title based on current language"""
        return get_translated_field_value(obj, "title")


class TrailerSerializer(serializers.ModelSerializer):
    """Serializer for Trailer model with translation support"""

    show_title = serializers.SerializerMethodField()
    title = serializers.SerializerMethodField()
    primary_provider = serializers.CharField(read_only=True)
    is_streamable = serializers.BooleanField(read_only=True)
    available_languages = serializers.ListField(read_only=True)

    class Meta:
        model = Trailer
        fields = [
            "id",
            "show",
            "show_title",
            "title",
            "order",
            "video_duration",
            "is_active",
            "created_at",
            "primary_provider",
            "is_streamable",
            "available_languages",
            "cloudflare_video_id",
            "bunny_video_id",
            "cloudflare_processing_status",
            "bunny_processing_status",
            "preferred_provider",
            "metadata_synced",
        ]

    def get_show_title(self, obj):
        """Return translated show title based on current language"""
        return get_translated_field_value(obj.show, "title")

    def get_title(self, obj):
        """Return translated show title (trailer uses show name)"""
        return get_translated_field_value(obj.show, "title")


class TrailerListSerializer(serializers.ModelSerializer):
    """Optimized serializer for trailer lists with translation support"""

    show_title = serializers.SerializerMethodField()
    title = serializers.SerializerMethodField()
    is_streamable = serializers.BooleanField(read_only=True)
    is_liked = serializers.SerializerMethodField()

    class Meta:
        model = Trailer
        fields = [
            "id",
            "show",
            "show_title",
            "title",
            "order",
            "video_duration",
            "is_active",
            "is_streamable",
            "is_liked",
        ]

    def get_show_title(self, obj):
        """Return translated show title based on current language"""
        return get_translated_field_value(obj.show, "title")

    def get_title(self, obj):
        """Return translated show title (trailer uses show name)"""
        return get_translated_field_value(obj.show, "title")

    def get_is_liked(self, obj):
        """Check if current user has liked this trailer (optimized with prefetch)"""
        # Check if liked_trailer_ids was prefetched in context
        liked_trailer_ids = self.context.get("liked_trailer_ids")
        if liked_trailer_ids is not None:
            return obj.id in liked_trailer_ids

        # Fallback to query if not prefetched (backward compatibility)
        request = self.context.get("request")
        if request and hasattr(request, "user") and request.user.is_authenticated:
            return TrailerLike.objects.filter(trailer=obj, user=request.user).exists()
        return False


class SeasonSerializer(serializers.ModelSerializer):
    title = serializers.SerializerMethodField()
    episodes = EpisodeSerializer(many=True, read_only=True)

    class Meta:
        model = Season
        fields = [
            "id",
            "show",
            "number",
            "title",
            "is_active",
            "created_at",
            "updated_at",
            "episodes",
        ]

    def get_title(self, obj):
        return get_translated_field_value(obj, "title")


class RatingCreateUpdateSerializer(serializers.Serializer):
    """Serializer for creating/updating ratings"""

    rating = serializers.IntegerField(
        min_value=1, max_value=5, required=False, allow_null=True
    )
    comment = serializers.CharField(required=False, allow_blank=True, max_length=1000)
    popup_shown = serializers.BooleanField(required=False, default=False)
