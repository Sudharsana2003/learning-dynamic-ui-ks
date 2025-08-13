from django.db import models
from django.contrib.auth import get_user_model
from django.utils import timezone
from django.core.validators import MinValueValidator
import uuid

User = get_user_model()


class CoinPackage(models.Model):
    """Available coin packages for purchase"""
    name = models.CharField(max_length=100)
    coins = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    price = models.DecimalField(
        max_digits=10, decimal_places=2,
        validators=[MinValueValidator(0.01)]
    )
    currency = models.CharField(max_length=3, default='INR')
    bonus_coins = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)
    display_order = models.PositiveIntegerField(default=0)

    # RevenueCat integration fields
    revenuecat_product_id = models.CharField(
        max_length=255, unique=True, null=True, blank=True
    )
    platform_store_id = models.CharField(
        max_length=255, blank=True
    )  # App Store/Play Store ID

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['display_order', 'price']

    def __str__(self):
        return (f"{self.name} - {self.total_coins} coins "
                f"for {self.price} {self.currency}")

    @property
    def total_coins(self):
        """Total coins including bonus"""
        return self.coins + self.bonus_coins

    @property
    def coins_per_currency_unit(self):
        """Value calculation - coins per currency unit"""
        return self.total_coins / float(self.price)


class PaymentMethod(models.Model):
    """Store user payment methods (for future use)"""
    PAYMENT_TYPES = [
        ('credit_card', 'Credit Card'),
        ('debit_card', 'Debit Card'),
        ('upi', 'UPI'),
        ('net_banking', 'Net Banking'),
        ('wallet', 'Digital Wallet'),
        ('apple_pay', 'Apple Pay'),
        ('google_pay', 'Google Pay'),
    ]

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='payment_methods'
    )
    payment_type = models.CharField(max_length=20, choices=PAYMENT_TYPES)
    provider = models.CharField(max_length=100)  # e.g., 'Visa', 'Razorpay'
    last_four_digits = models.CharField(max_length=4, blank=True)
    is_default = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)

    # Store tokenized payment info (never store actual card details)
    provider_token = models.CharField(max_length=255, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-is_default', '-created_at']

    def __str__(self):
        return (f"{self.user.username} - {self.payment_type} "
                f"(*{self.last_four_digits})")


class PurchaseOrder(models.Model):
    """Track purchase orders before they're completed"""
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('processing', 'Processing'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
        ('cancelled', 'Cancelled'),
        ('refunded', 'Refunded'),
    ]

    PLATFORM_CHOICES = [
        ('ios', 'iOS App Store'),
        ('android', 'Google Play Store'),
        ('web', 'Web'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='purchase_orders'
    )
    package = models.ForeignKey(
        CoinPackage,
        on_delete=models.CASCADE,
        related_name='purchase_orders'
    )

    # Order details
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=3, default='INR')
    coins_to_grant = models.PositiveIntegerField()

    # Status tracking
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default='pending'
    )
    platform = models.CharField(max_length=20, choices=PLATFORM_CHOICES)

    # External service IDs
    revenuecat_transaction_id = models.CharField(max_length=255, blank=True)
    # App Store/Play Store transaction ID
    store_transaction_id = models.CharField(max_length=255, blank=True)
    # Razorpay/Stripe payment ID
    payment_gateway_id = models.CharField(max_length=255, blank=True)

    # Metadata
    user_agent = models.TextField(blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['user', '-created_at']),
            models.Index(fields=['status', '-created_at']),
            models.Index(fields=['revenuecat_transaction_id']),
            models.Index(fields=['store_transaction_id']),
        ]

    def __str__(self):
        return f"Order {self.id} - {self.user.username} - {self.status}"

    def mark_completed(self):
        """Mark order as completed and set timestamp"""
        self.status = 'completed'
        self.completed_at = timezone.now()
        self.save()

    def mark_failed(self, error_message=""):
        """Mark order as failed"""
        self.status = 'failed'
        self.save()

        # Create failure record
        PurchaseFailure.objects.create(
            order=self,
            error_message=error_message,
            failed_at=timezone.now()
        )


class PurchaseFailure(models.Model):
    """Track failed purchase attempts for debugging"""
    order = models.OneToOneField(
        PurchaseOrder, on_delete=models.CASCADE, related_name='failure_detail'
    )
    error_message = models.TextField()
    error_code = models.CharField(max_length=50, blank=True)
    retry_count = models.PositiveIntegerField(default=0)
    failed_at = models.DateTimeField()

    # Store raw error data from payment services
    raw_error_data = models.JSONField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Failure for Order {self.order.id} - {self.error_code}"


class SubscriptionPlan(models.Model):
    """Subscription plans for premium features"""
    BILLING_PERIODS = [
        ('monthly', 'Monthly'),
        ('quarterly', 'Quarterly'),
        ('yearly', 'Yearly'),
        ('lifetime', 'Lifetime'),
    ]

    name = models.CharField(max_length=100)
    description = models.TextField()
    price = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=3, default='INR')
    billing_period = models.CharField(max_length=20, choices=BILLING_PERIODS)

    # Benefits
    monthly_coin_grant = models.PositiveIntegerField(default=0)
    ad_free = models.BooleanField(default=True)
    early_access = models.BooleanField(default=False)
    exclusive_content = models.BooleanField(default=False)

    # RevenueCat integration
    revenuecat_entitlement_id = models.CharField(max_length=255, unique=True)
    revenuecat_product_id = models.CharField(max_length=255, unique=True)

    is_active = models.BooleanField(default=True)
    display_order = models.PositiveIntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['display_order', 'price']

    def __str__(self):
        return (f"{self.name} - {self.price} {self.currency}/"
                f"{self.billing_period}")


class UserSubscription(models.Model):
    """Track user subscriptions"""
    STATUS_CHOICES = [
        ('active', 'Active'),
        ('cancelled', 'Cancelled'),
        ('expired', 'Expired'),
        ('paused', 'Paused'),
        ('grace_period', 'Grace Period'),
    ]

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='subscriptions'
    )
    plan = models.ForeignKey(
        SubscriptionPlan, on_delete=models.CASCADE,
        related_name='user_subscriptions'
    )

    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default='active'
    )

    # Subscription period
    started_at = models.DateTimeField()
    expires_at = models.DateTimeField()
    cancelled_at = models.DateTimeField(null=True, blank=True)

    # RevenueCat integration
    revenuecat_subscriber_id = models.CharField(max_length=255, blank=True)
    original_transaction_id = models.CharField(max_length=255, blank=True)

    # Auto-renewal
    auto_renew = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['user', 'status']),
            models.Index(fields=['expires_at', 'status']),
            models.Index(fields=['revenuecat_subscriber_id']),
        ]

    def __str__(self):
        return f"{self.user.username} - {self.plan.name} - {self.status}"

    @property
    def is_active(self):
        """Check if subscription is currently active"""
        return (
            self.status == 'active' and
            self.expires_at > timezone.now()
        )

    def cancel(self):
        """Cancel the subscription"""
        self.status = 'cancelled'
        self.cancelled_at = timezone.now()
        self.auto_renew = False
        self.save()


class RefundRequest(models.Model):
    """Track refund requests"""
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
        ('processed', 'Processed'),
    ]

    REFUND_TYPES = [
        ('full', 'Full Refund'),
        ('partial', 'Partial Refund'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='refund_requests'
    )
    order = models.ForeignKey(
        PurchaseOrder, on_delete=models.CASCADE, related_name='refund_requests'
    )

    refund_type = models.CharField(
        max_length=20, choices=REFUND_TYPES, default='full'
    )
    refund_amount = models.DecimalField(max_digits=10, decimal_places=2)
    reason = models.TextField()

    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default='pending'
    )

    # Admin review
    reviewed_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='reviewed_refunds'
    )
    admin_notes = models.TextField(blank=True)

    # Processing
    processed_at = models.DateTimeField(null=True, blank=True)
    external_refund_id = models.CharField(max_length=255, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"Refund {self.id} - {self.user.username} - {self.status}"


class RevenueCatWebhook(models.Model):
    """Store RevenueCat webhook events for debugging and audit"""
    event_type = models.CharField(max_length=100)
    app_user_id = models.CharField(max_length=255)
    original_app_user_id = models.CharField(max_length=255, blank=True)
    product_id = models.CharField(max_length=255)
    purchased_at = models.DateTimeField()

    # Raw webhook data
    webhook_data = models.JSONField()
    processed = models.BooleanField(default=False)
    processed_at = models.DateTimeField(null=True, blank=True)
    error_message = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['app_user_id', '-created_at']),
            models.Index(fields=['event_type', 'processed']),
            models.Index(fields=['product_id', '-created_at']),
        ]

    def __str__(self):
        return f"{self.event_type} - {self.app_user_id} - {self.product_id}"
