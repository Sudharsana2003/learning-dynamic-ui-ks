from rest_framework import serializers
from .models import Show, Episode, Genre, Reservation
from user_management.models import CustomUser as User

class GenreSerializer(serializers.ModelSerializer):
    class Meta:
        model = Genre
        fields = '__all__'

class EpisodeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Episode
        fields = '__all__'

class ShowSerializer(serializers.ModelSerializer):
    genre = GenreSerializer()
    episodes = EpisodeSerializer(many=True, read_only=True)
    thumbnail_url = serializers.SerializerMethodField()

    class Meta:
        model = Show
        fields = ['id', 'title', 'genre', 'thumbnail', 'thumbnail_url', 'description', 'is_coming_soon', 'created_at', 'tags', 'episodes']

    def get_thumbnail_url(self, obj):
        if obj.thumbnail:
            request = self.context.get('request')
            return request.build_absolute_uri(obj.thumbnail.url)
        return None

class ShowListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Show
        fields = ['id', 'title', 'thumbnail']

class ReservationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Reservation
        fields = '__all__'
