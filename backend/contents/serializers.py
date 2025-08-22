from rest_framework import serializers

from .models import Episode, Genre, Show


class GenreSerializer(serializers.ModelSerializer):
    class Meta:
        model = Genre
        fields = ["id", "name"]


class ShowSerializer(serializers.ModelSerializer):
    class Meta:
        model = Show
        fields = "__all__"


class ShowListSerializer(serializers.ModelSerializer):
    """Optimized serializer for show lists"""

    episode_count = serializers.IntegerField(read_only=True)
    genre = GenreSerializer(read_only=True)  # Return genre as object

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
        ]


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
