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


class UserCoinBalanceSerializer(serializers.Serializer):
    """Serializer for cached user balance with metadata"""

    user_id = serializers.IntegerField()
    balance = serializers.DecimalField(max_digits=10, decimal_places=2)
    currency = serializers.CharField(default="coins")
    last_transaction_date = serializers.DateTimeField(required=False, allow_null=True)
    cached = serializers.BooleanField(default=False)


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
    language_code = serializers.CharField(max_length=10, required=False, default=None)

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


class ConsumptionRecordSerializer(serializers.ModelSerializer):
    """Serializer for episode consumption records related to coin spending"""

    episode_title = serializers.CharField(source="episode.title", read_only=True)
    show_title = serializers.CharField(source="episode.show.title", read_only=True)
    episode_number = serializers.IntegerField(
        source="episode.episode_number", read_only=True
    )
    episode_id = serializers.IntegerField(source="episode.id", read_only=True)
    show_id = serializers.IntegerField(source="episode.show.id", read_only=True)
    show_thumbnail = serializers.CharField(
        source="episode.show.thumbnail", read_only=True
    )
    coins_spent = serializers.SerializerMethodField()

    class Meta:
        model = CoinTransaction
        fields = [
            "id",
            "episode_title",
            "show_title",
            "episode_number",
            "episode_id",
            "show_id",
            "show_thumbnail",
            "coins_spent",
            "created_at",
        ]

    def get_coins_spent(self, obj):
        return abs(obj.amount)
