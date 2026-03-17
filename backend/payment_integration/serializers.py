from rest_framework import serializers

from .models import (
    CoinPackage,
    CoinSystemConfig,
    PurchaseOrder,
    RefundRequest,
    SubscriptionPlan,
    UserSubscription,
    WeekendPassOffer,
)


class CoinPackageSerializer(serializers.ModelSerializer):
    """Serializer for CoinPackage model."""

    total_coins = serializers.ReadOnlyField()
    coins_per_currency_unit = serializers.ReadOnlyField()

    class Meta:
        model = CoinPackage
        fields = [
            "id",
            "name",
            "coins",
            "price",
            "currency",
            "bonus_coins",
            "total_coins",
            "coins_per_currency_unit",
            "is_active",
            "for_new_users_only",
            "revenuecat_product_id",
            "platform_store_id",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "created_at",
            "total_coins",
            "coins_per_currency_unit",
        ]


class PurchaseOrderSerializer(serializers.ModelSerializer):
    """Serializer for PurchaseOrder model."""

    user_email = serializers.EmailField(source="user.email", read_only=True)
    package_name = serializers.CharField(source="package.name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = PurchaseOrder
        fields = [
            "id",
            "user",
            "user_email",
            "package",
            "package_name",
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
            "package_name",
            "status_display",
            "completed_at",
            "created_at",
            "updated_at",
        ]


class SubscriptionPlanSerializer(serializers.ModelSerializer):
    """Serializer for SubscriptionPlan model."""

    billing_period_display = serializers.CharField(
        source="get_billing_period_display", read_only=True
    )

    class Meta:
        model = SubscriptionPlan
        fields = [
            "id",
            "name",
            "description",
            "price",
            "currency",
            "billing_period",
            "billing_period_display",
            "monthly_coin_grant",
            "ad_free",
            "early_access",
            "exclusive_content",
            "revenuecat_product_id",
            "revenuecat_entitlement_id",
            "is_active",
            "created_at",
        ]
        read_only_fields = ["id", "billing_period_display", "created_at"]


class UserSubscriptionSerializer(serializers.ModelSerializer):
    """Serializer for UserSubscription model."""

    user_email = serializers.EmailField(source="user.email", read_only=True)
    plan_name = serializers.CharField(source="plan.name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    days_remaining = serializers.SerializerMethodField()

    class Meta:
        model = UserSubscription
        fields = [
            "id",
            "user",
            "user_email",
            "plan",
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


class WeekendPassOfferSerializer(serializers.ModelSerializer):
    """Serializer for WeekendPassOffer model."""

    availability_start_day_name = serializers.CharField(read_only=True)
    availability_end_day_name = serializers.CharField(read_only=True)
    icon_url = serializers.SerializerMethodField()

    class Meta:
        model = WeekendPassOffer
        fields = [
            "id",
            "name",
            "description",
            "title_line1",
            "title_line2",
            "icon_url",
            "price",
            "original_price",
            "currency",
            "discount_percentage",
            "bonus_coins",
            "unlimited_access",
            "ad_free",
            "platform_store_id",
            "is_active",
            "availability_start_day",
            "availability_end_day",
            "availability_start_day_name",
            "availability_end_day_name",
        ]
        read_only_fields = ["id", "icon_url"]

    def get_icon_url(self, obj):
        if obj.icon:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.icon.url)
            return obj.icon.url
        return ""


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


class CreatePurchaseOrderSerializer(serializers.Serializer):
    """Serializer for creating purchase orders."""

    package_id = serializers.IntegerField()
    platform = serializers.ChoiceField(choices=["ios", "android", "web"], default="ios")

    def validate_package_id(self, value):
        """Validate package exists and is active."""
        try:
            CoinPackage.objects.get(id=value, is_active=True)
            return value
        except CoinPackage.DoesNotExist:
            raise serializers.ValidationError(
                "Invalid package ID or package is not active"
            )


class VerifyPurchaseSerializer(serializers.Serializer):
    """Serializer for purchase verification."""

    order_id = serializers.CharField()
    receipt_data = serializers.CharField()

    def validate_order_id(self, value):
        """Validate order exists and is pending."""
        try:
            order = PurchaseOrder.objects.get(order_id=value)
            if order.status != "pending":
                raise serializers.ValidationError("Order is not in pending status")
            return value
        except PurchaseOrder.DoesNotExist:
            raise serializers.ValidationError("Invalid order ID")


class SubscribeSerializer(serializers.Serializer):
    """Serializer for subscription creation."""

    plan_id = serializers.IntegerField()
    receipt_data = serializers.CharField()

    def validate_plan_id(self, value):
        """Validate subscription plan exists and is active."""
        try:
            SubscriptionPlan.objects.get(id=value, is_active=True)
            return value
        except SubscriptionPlan.DoesNotExist:
            raise serializers.ValidationError("Invalid plan ID or plan is not active")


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
