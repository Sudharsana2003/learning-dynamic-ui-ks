from rest_framework import serializers

from .models import (
    CoinProductConfig,
    PurchaseOrder,
    RefundRequest,
    StoreProduct,
    SubscriptionProductConfig,
    UserSubscription,
    WeekendPassProductConfig,
)


class PurchaseOrderSerializer(serializers.ModelSerializer):
    """Serializer for PurchaseOrder model."""

    user_email = serializers.EmailField(source="user.email", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = PurchaseOrder
        fields = [
            "id",
            "user",
            "user_email",
            "product",
            "product_name",
            "amount",
            "currency",
            "coins_to_grant",
            "platform",
            "status",
            "status_display",
            "revenuecat_transaction_id",
            "store_transaction_id",
            "payment_gateway_id",
            "completed_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "user_email",
            "product_name",
            "status_display",
            "completed_at",
            "created_at",
            "updated_at",
        ]


class UserSubscriptionSerializer(serializers.ModelSerializer):
    """Serializer for UserSubscription model."""

    user_email = serializers.EmailField(source="user.email", read_only=True)
    plan_name = serializers.CharField(source="product.name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    days_remaining = serializers.SerializerMethodField()

    class Meta:
        model = UserSubscription
        fields = [
            "id",
            "user",
            "user_email",
            "product",
            "plan_name",
            "status",
            "status_display",
            "started_at",
            "expires_at",
            "cancelled_at",
            "revenuecat_subscriber_id",
            "auto_renew",
            "days_remaining",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "user_email",
            "plan_name",
            "status_display",
            "days_remaining",
            "created_at",
            "updated_at",
        ]

    def get_days_remaining(self, obj):
        """Calculate days remaining in subscription."""
        if obj.expires_at and obj.status == "active":
            from django.utils import timezone

            remaining = obj.expires_at - timezone.now()
            return max(0, remaining.days)
        return 0


class RefundRequestSerializer(serializers.ModelSerializer):
    """Serializer for RefundRequest model."""

    user_email = serializers.EmailField(source="user.email", read_only=True)
    order_id = serializers.CharField(source="purchase_order.order_id", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    refund_type_display = serializers.CharField(
        source="get_refund_type_display", read_only=True
    )

    class Meta:
        model = RefundRequest
        fields = [
            "id",
            "user",
            "user_email",
            "purchase_order",
            "order_id",
            "refund_amount",
            "refund_type",
            "refund_type_display",
            "reason",
            "status",
            "status_display",
            "admin_notes",
            "processed_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "user_email",
            "order_id",
            "status_display",
            "refund_type_display",
            "processed_at",
            "created_at",
            "updated_at",
        ]


class RefundRequestCreateSerializer(serializers.Serializer):
    """Serializer for creating refund requests."""

    order_id = serializers.CharField()
    reason = serializers.CharField(max_length=500)
    refund_amount = serializers.DecimalField(
        max_digits=10, decimal_places=2, required=False
    )

    def validate_order_id(self, value):
        """Validate order exists and is completed."""
        try:
            order = PurchaseOrder.objects.get(order_id=value)
            if order.status != "completed":
                raise serializers.ValidationError(
                    "Can only request refund for completed orders"
                )
            return value
        except PurchaseOrder.DoesNotExist:
            raise serializers.ValidationError("Invalid order ID")

    def validate_refund_amount(self, value):
        """Validate refund amount is positive."""
        if value and value <= 0:
            raise serializers.ValidationError("Refund amount must be positive")
        return value


# ============================================================
# StoreProduct -- Unified serializers
# ============================================================


class CoinProductConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = CoinProductConfig
        fields = ["coins", "bonus_coins", "total_coins", "for_new_users_only"]


class SubscriptionProductConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubscriptionProductConfig
        fields = [
            "billing_period",
            "monthly_coin_grant",
            "ad_free",
            "early_access",
            "exclusive_content",
            "revenuecat_entitlement_id",
        ]


class WeekendPassProductConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = WeekendPassProductConfig
        fields = [
            "title_line1",
            "title_line2",
            "bonus_coins",
            "unlimited_access",
            "ad_free",
            "availability_start_day",
            "availability_end_day",
        ]


class StoreProductSerializer(serializers.ModelSerializer):
    """Unified serializer for all product types. Includes type-specific config."""

    coin_config = serializers.SerializerMethodField()
    subscription_config = serializers.SerializerMethodField()
    weekend_pass_config = serializers.SerializerMethodField()

    class Meta:
        model = StoreProduct
        fields = [
            "id",
            "product_id",
            "product_type",
            "name",
            "description",
            "price",
            "original_price",
            "currency",
            "discount_percent",
            "platform_store_id",
            "is_active",
            "display_order",
            "coin_config",
            "subscription_config",
            "weekend_pass_config",
        ]

    def get_coin_config(self, obj):
        config = obj.coin_configs.first()
        if config:
            return CoinProductConfigSerializer(config).data
        return None

    def get_subscription_config(self, obj):
        config = obj.subscription_configs.first()
        if config:
            return SubscriptionProductConfigSerializer(config).data
        return None

    def get_weekend_pass_config(self, obj):
        config = obj.weekend_pass_configs.first()
        if config:
            return WeekendPassProductConfigSerializer(config).data
        return None


class UnifiedVerifyPurchaseSerializer(serializers.Serializer):
    """Unified purchase verification -- works for all product types."""

    platform_store_id = serializers.CharField()
    store_transaction_id = serializers.CharField()
    platform = serializers.ChoiceField(choices=["ios", "android", "web"])
    episode_id = serializers.IntegerField(required=False, allow_null=True)
    show_id = serializers.IntegerField(required=False, allow_null=True)
