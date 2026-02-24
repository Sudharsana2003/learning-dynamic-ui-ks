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
