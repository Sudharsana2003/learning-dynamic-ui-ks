from rest_framework import serializers
from django.utils import translation
from utils.translation_utils import get_translated_field_value

from .models import Episode, Genre, Show, Season


class GenreSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    
    class Meta:
        model = Genre
        fields = ["id", "name", "tag_image"]
    
    def get_name(self, obj):
        """Return translated genre name based on current language"""
        return get_translated_field_value(obj, 'name')


class ShowSerializer(serializers.ModelSerializer):
    genre = GenreSerializer(read_only=True)
    title = serializers.SerializerMethodField()
    description = serializers.SerializerMethodField()
    
    class Meta:
        model = Show
        fields = "__all__"
    
    def get_title(self, obj):
        """Return translated show title based on current language"""
        return get_translated_field_value(obj, 'title')
    
    def get_description(self, obj):
        """Return translated show description based on current language"""
        return get_translated_field_value(obj, 'description')

class ShowListSerializer(serializers.ModelSerializer):
    """Optimized serializer for show lists with translation support"""

    episode_count = serializers.SerializerMethodField(read_only=True)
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
            "genre",
            "is_coming_soon",
            "created_at",
            "tags",
            "episode_count",
            "reserved_count",
            "total_views",
        ]

    def to_representation(self, obj):
        representation = super().to_representation(obj)  
        if obj.is_coming_soon:
            from user_progress.models import Reservation
            user = self.context['request'].user
            is_reserved = Reservation.objects.filter(user=user, show=obj).exists()
            representation['is_reserved'] = is_reserved
        return representation
    
    def get_reserved_count(self, obj):
        from user_progress.models import Reservation
        return Reservation.objects.filter(show=obj).count()
    
    def get_episode_count(self, obj):
        return obj.episodes.filter(is_active=True).count()
    
    def get_title(self, obj):
        """Return translated show title based on current language"""
        return get_translated_field_value(obj, 'title')
    
    def get_description(self, obj):
        """Return translated show description based on current language"""
        return get_translated_field_value(obj, 'description')
    
    def get_total_views(self, obj):
        """Calculate total views from all episodes of this show"""
        from django.db.models import Sum
        total = obj.episodes.aggregate(total_views=Sum('total_views'))['total_views']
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
        return get_translated_field_value(obj.show, 'title')
    
    def get_title(self, obj):
        """Return translated episode title based on current language"""
        return get_translated_field_value(obj, 'title')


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
        return get_translated_field_value(obj.show, 'title')
    
    def get_title(self, obj):
        """Return translated episode title based on current language"""
        return get_translated_field_value(obj, 'title')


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
        return get_translated_field_value(obj, 'title')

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
