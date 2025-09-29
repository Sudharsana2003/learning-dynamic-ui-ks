from rest_framework import serializers

from .models import Episode, Genre, Show


class GenreSerializer(serializers.ModelSerializer):
    class Meta:
        model = Genre
        fields = ["id", "name", "tag_image"]


class ShowSerializer(serializers.ModelSerializer):
    genre = GenreSerializer(read_only=True)
    class Meta:
        model = Show
        fields = "__all__"


class ShowListSerializer(serializers.ModelSerializer):
    """Optimized serializer for show lists"""

    episode_count = serializers.SerializerMethodField(read_only=True)
    genre = GenreSerializer(read_only=True)  # Return genre as object
    reserved_count = serializers.SerializerMethodField(read_only=True)
    total_views = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Show
        fields = [
            "id",
            "title",
            "description",
            "thumbnail",
            "genre",
            "is_coming_soon",
            "created_at",
            "tags",
            "episode_count",
            "trailer_url",
            "reserved_count",
            "total_views"
        ]
        
    
    def get_reserved_count(self, obj):
        from user_progress.models import Reservation
        return Reservation.objects.filter(show=obj).count()
    
    def get_episode_count(self, obj):
        return obj.episodes.count()
    
    def get_total_views(self, obj):
        """Calculate total views from all episodes of this show"""
        from django.db.models import Sum
        total = obj.episodes.aggregate(total_views=Sum('total_views'))['total_views']
        return total or 0


class EpisodeSerializer(serializers.ModelSerializer):
    show_title = serializers.CharField(source="show.title", read_only=True)
    formatted_duration = serializers.CharField(read_only=True)

    class Meta:
        model = Episode
        fields = "__all__"


class EpisodeListSerializer(serializers.ModelSerializer):
    """Optimized serializer for episode lists"""

    show_title = serializers.CharField(source="show.title", read_only=True)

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


class EpisodeDetailSerializer(serializers.ModelSerializer):
    show = ShowSerializer(read_only=True)

    class Meta:
        model = Episode
        fields = [
            "id",
            "show",
            "title",
            "episode_number",
        ]
