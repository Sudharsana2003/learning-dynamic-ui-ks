from simple_history.models import HistoricalRecords

from django.db import models


class UserCoin(models.Model):
    """User's coin balance and statistics"""

    user = models.OneToOneField(
        "user_management.CustomUser",
        on_delete=models.CASCADE,
        related_name="coin_account",
    )
    balance = models.PositiveIntegerField(default=0)
    lifetime_earned = models.PositiveIntegerField(default=0)
    lifetime_spent = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    history = HistoricalRecords()

    def __str__(self):
        return f"{self.user.username} - {self.balance} coins"

    def spend_coins(self, amount, description="", episode=None):
        """Spend coins and create transaction record"""
        if self.balance < amount:
            raise ValueError("Insufficient coin balance")

        self.balance -= amount
        self.lifetime_spent += amount
        self.save()

        # Create transaction record
        CoinTransaction.objects.create(
            user=self.user,
            amount=-amount,
            transaction_type="spent",
            description=description,
            episode=episode,
        )

        return self.balance

    def add_coins(
        self, amount, transaction_type="earned", description="", package=None
    ):
        """Add coins and create transaction record"""
        self.balance += amount
        self.lifetime_earned += amount
        self.save()

        # Create transaction record
        CoinTransaction.objects.create(
            user=self.user,
            amount=amount,
            transaction_type=transaction_type,
            description=description,
            package=package,
        )

        return self.balance


class CoinTransaction(models.Model):
    """Record of all coin transactions"""

    TRANSACTION_TYPES = [
        ("earned", "Earned"),
        ("spent", "Spent"),
        ("purchased", "Purchased"),
        ("bonus", "Bonus"),
        ("refund", "Refund"),
        ("admin_adjustment", "Admin Adjustment"),
        ("reward", "Reward"),
        ("referral", "Referral"),
    ]

    user = models.ForeignKey(
        "user_management.CustomUser",
        on_delete=models.CASCADE,
        related_name="coin_transactions",
    )
    amount = models.IntegerField()  # Positive for earn, negative for spend
    transaction_type = models.CharField(max_length=20, choices=TRANSACTION_TYPES)
    description = models.CharField(max_length=255)

    # Optional references
    episode = models.ForeignKey(
        "contents.Episode",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="coin_transactions",
    )
    package = models.ForeignKey(
        "payment_integration.StoreProduct",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="coin_transactions",
    )

    # RevenueCat integration
    revenuecat_transaction_id = models.CharField(
        max_length=255, unique=True, null=True, blank=True
    )

    created_at = models.DateTimeField(auto_now_add=True)
    history = HistoricalRecords()

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "-created_at"]),
            models.Index(fields=["transaction_type", "-created_at"]),
            models.Index(fields=["revenuecat_transaction_id"]),
        ]

    def __str__(self):
        sign = "+" if self.amount > 0 else ""
        return (
            f"{self.user.username}: {sign}{self.amount} coins "
            f"({self.transaction_type})"
        )
