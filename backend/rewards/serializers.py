"""
Serializers for reward system API responses.

Provides nested data structures for task details and claim history.
"""

from rest_framework import serializers

from .models import RewardTask, UserRewardClaim


class RewardTaskSerializer(serializers.ModelSerializer):
    """Serializes reward task details for API responses."""

    class Meta:
        model = RewardTask
        fields = [
            "id",
            "task_type",
            "title",
            "coin_reward",
            "frequency",
            "is_active",
            "external_url",
        ]
        read_only_fields = fields


class AvailableRewardSerializer(serializers.Serializer):
    """
    Serializes reward task with user-specific claim status.

    Includes eligibility information and last claim timestamp.
    """

    task = RewardTaskSerializer()
    can_claim = serializers.BooleanField()
    reason = serializers.CharField()
    last_claimed = serializers.DateTimeField(allow_null=True)


class UserRewardClaimSerializer(serializers.ModelSerializer):
    """Serializes reward claim history with task details."""

    task = RewardTaskSerializer(read_only=True)

    class Meta:
        model = UserRewardClaim
        fields = [
            "id",
            "task",
            "claimed_at",
            "coins_earned",
        ]
        read_only_fields = fields


class ClaimRewardRequestSerializer(serializers.Serializer):
    """Validates reward claim requests."""

    task_type = serializers.CharField(
        max_length=50, help_text="Unique identifier of the reward task to claim"
    )


class ClaimRewardResponseSerializer(serializers.Serializer):
    """Standardized response for reward claim operations."""

    success = serializers.BooleanField()
    message = serializers.CharField()
    coins_earned = serializers.IntegerField(required=False, allow_null=True)
    new_balance = serializers.IntegerField(required=False, allow_null=True)
    claim = UserRewardClaimSerializer(required=False, allow_null=True)


class UnifiedHistorySerializer(serializers.Serializer):
    """
    Unified serializer for both reward claims and daily check-in history.
    """

    id = serializers.CharField(help_text="Unique identifier (prefixed with type)")
    type = serializers.ChoiceField(
        choices=[("reward", "Reward"), ("checkin", "Daily Check-in")],
        help_text="Type of reward: 'reward' or 'checkin'",
    )
    title = serializers.CharField(help_text="Display title for the reward")
    date = serializers.DateTimeField(help_text="When the reward was earned")
    coins_earned = serializers.IntegerField(help_text="Coins awarded")
    task = RewardTaskSerializer(
        required=False, allow_null=True, help_text="Task details for reward claims"
    )
    day_number = serializers.IntegerField(
        required=False, allow_null=True, help_text="Day number for check-ins (1-7)"
    )
    streak_count = serializers.IntegerField(
        required=False, allow_null=True, help_text="Streak at time of check-in"
    )
