from rest_framework import serializers
from django.contrib.auth import get_user_model
from .models import UserEpisodeUnlock, Reservation
from contents.models import Episode
from contents.serializers import EpisodeSerializer

User = get_user_model()


class UserEpisodeUnlockSerializer(serializers.ModelSerializer):
    """Serializer for user episode unlock records"""
    episode_details = EpisodeSerializer(source='episode', read_only=True)
    episode_title = serializers.CharField(
        source='episode.title', read_only=True
    )
    show_title = serializers.CharField(
        source='episode.show.title', read_only=True
    )
    user_username = serializers.CharField(
        source='user.username', read_only=True
    )

    class Meta:
        model = UserEpisodeUnlock
        fields = [
            'id', 'user', 'episode', 'coins_spent', 'unlock_method',
            'unlocked_at', 'episode_details', 'episode_title',
            'show_title', 'user_username'
        ]
        read_only_fields = ['user', 'unlocked_at']


class EpisodeUnlockRequestSerializer(serializers.Serializer):
    """Serializer for episode unlock requests"""
    episode_id = serializers.IntegerField(min_value=1)
    unlock_method = serializers.ChoiceField(
        choices=UserEpisodeUnlock.UNLOCK_METHODS,
        default='coins'
    )

    def validate_episode_id(self, value):
        """Validate that episode exists and is active"""
        try:
            Episode.objects.get(id=value, is_active=True)
            return value
        except Episode.DoesNotExist:
            raise serializers.ValidationError(
                "Episode not found or not available"
            )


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
    class Meta:
        model = Reservation
        fields = '__all__'
