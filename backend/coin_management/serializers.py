from rest_framework import serializers

from payment_integration.models import CoinPackage  # For validation only

from .models import CoinTransaction, UserCoin


class UserCoinSerializer(serializers.ModelSerializer):
    """Serializer for user coin account"""

    username = serializers.CharField(source="user.username", read_only=True)

    class Meta:
        model = UserCoin
        fields = [
            "balance",
            "lifetime_earned",
            "lifetime_spent",
            "username",
            "updated_at",
        ]
        read_only_fields = [
            "balance",
            "lifetime_earned",
            "lifetime_spent",
            "updated_at",
        ]


class CoinTransactionSerializer(serializers.ModelSerializer):
    """Serializer for coin transactions"""

    username = serializers.CharField(source="user.username", read_only=True)
    episode_title = serializers.CharField(source="episode.title", read_only=True)
    package_name = serializers.CharField(source="package.name", read_only=True)

    class Meta:
        model = CoinTransaction
        fields = [
            "id",
            "amount",
            "transaction_type",
            "description",
            "username",
            "episode_title",
            "package_name",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]


class CoinSpendSerializer(serializers.Serializer):
    """Serializer for spending coins on episodes"""

    episode_id = serializers.IntegerField()
    amount = serializers.IntegerField(min_value=1)

    def validate_episode_id(self, value):
        from contents.models import Episode

        try:
            Episode.objects.get(id=value)
            return value
        except Episode.DoesNotExist:
            raise serializers.ValidationError("Episode not found")

    def validate(self, data):
        from contents.models import Episode

        episode = Episode.objects.get(id=data["episode_id"])

        if data["amount"] != episode.coin_cost:
            raise serializers.ValidationError(
                f"Incorrect amount. Episode costs {episode.coin_cost} coins"
            )

        return data


class CoinBalanceUpdateSerializer(serializers.Serializer):
    """Serializer for admin coin balance adjustments"""

    amount = serializers.IntegerField()
    description = serializers.CharField(max_length=255)
    transaction_type = serializers.ChoiceField(
        choices=["admin_adjustment", "bonus", "refund"]
    )

    def validate_amount(self, value):
        if value == 0:
            raise serializers.ValidationError("Amount cannot be zero")
        return value
