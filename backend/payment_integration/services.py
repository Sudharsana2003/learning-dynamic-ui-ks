import logging
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from coin_management.services import CoinAccountService
from core.feature_flags import is_feature_enabled

from .models import (
    CoinPackage,
    PurchaseOrder,
    UserSubscription,
    UserWeekendPass,
    WeekendPassOffer,
)
from .revenuecat_service import RevenueCatService

logger = logging.getLogger(__name__)

# Billing period to days mapping
BILLING_PERIOD_DAYS = {
    "weekly": 7,
    "monthly": 30,
    "quarterly": 90,
    "yearly": 365,
    "lifetime": 36500,  # ~100 years
}


class PaymentService:
    """Service for handling payment processing and coin granting"""

    def __init__(self):
        self.revenuecat = RevenueCatService()
        self.coin_service = CoinAccountService()

    @transaction.atomic
    def create_purchase_order(
        self, user, package, platform="ios", ip_address=None, user_agent=None
    ):
        """
        Create a new purchase order

        Args:
            user: User instance
            package: CoinPackage instance
            platform: Platform ('ios', 'android', 'web')
            ip_address: User's IP address
            user_agent: User's user agent string

        Returns:
            PurchaseOrder instance
        """
        order = PurchaseOrder.objects.create(
            user=user,
            package=package,
            amount=package.price,
            currency=package.currency,
            coins_to_grant=package.total_coins,
            platform=platform,
            ip_address=ip_address,
            user_agent=user_agent or "",
        )

        logger.info(f"Created purchase order {order.id} for {user.email}")
        return order

    @transaction.atomic
    def verify_and_complete_purchase(
        self, order_id, store_transaction_id, revenuecat_transaction_id
    ):
        """
        Complete purchase order by granting coins with full transaction audit trail.

        Validates order exists, prevents duplicate purchases using store transaction ID,
        grants coins to user, and records all transaction identifiers for audit trail.

        Args:
            order_id: UUID of the purchase order (internal payment reference)
            store_transaction_id: Platform store transaction ID (App Store/Google Play) - mandatory
            revenuecat_transaction_id: RevenueCat's internal transaction identifier - mandatory

        Returns:
            dict: Contains success status, granted coins, new balance, and transaction details
        """
        try:
            order = PurchaseOrder.objects.select_for_update().get(
                id=order_id, status="pending"
            )
        except PurchaseOrder.DoesNotExist:
            logger.error(f"Order not found or not pending: {order_id}")
            return {
                "success": False,
                "error": "Order not found or already processed",
            }

        # Validate store transaction ID presence
        if not store_transaction_id:
            logger.error(f"Missing store transaction ID for order {order.id}")
            return {
                "success": False,
                "error": "Store transaction identifier is required",
            }

        # Validate RevenueCat transaction ID presence
        if not revenuecat_transaction_id:
            logger.error(f"Missing RevenueCat transaction ID for order {order.id}")
            return {
                "success": False,
                "error": "RevenueCat transaction identifier is required",
            }

        # Prevent duplicate coin grants using store transaction ID
        existing_order = (
            PurchaseOrder.objects.filter(
                store_transaction_id=store_transaction_id, status="completed"
            )
            .exclude(id=order_id)
            .first()
        )

        if existing_order:
            logger.warning(
                f"Duplicate transaction prevented: Store transaction {store_transaction_id} "
                f"already processed in order {existing_order.id}"
            )
            return {
                "success": False,
                "error": "This transaction has already been processed",
            }

        # Grant coins to user account
        try:
            new_balance, coin_transaction = self.coin_service.add_coins(
                user=order.user,
                amount=order.coins_to_grant,
                transaction_type="purchased",
                description=f"Purchase: {order.package.name}",
                package=order.package,
                revenuecat_transaction_id=revenuecat_transaction_id,
            )

            # Record all transaction identifiers for complete audit trail
            order.store_transaction_id = store_transaction_id
            order.revenuecat_transaction_id = revenuecat_transaction_id
            order.mark_completed()

            logger.info(
                f"Purchase completed - Order: {order.id}, "
                f"User: {order.user.email}, "
                f"Coins granted: {order.coins_to_grant}, "
                f"Store TX: {store_transaction_id}, "
                f"RevenueCat TX: {revenuecat_transaction_id}"
            )

            return {
                "success": True,
                "order_id": str(order.id),
                "coins_granted": order.coins_to_grant,
                "new_balance": new_balance,
                "store_transaction_id": store_transaction_id,
                "revenuecat_transaction_id": revenuecat_transaction_id,
            }

        except Exception as e:
            logger.error(
                f"Failed to grant coins for order {order.id}: {e}", exc_info=True
            )
            order.mark_failed(str(e))
            return {"success": False, "error": "Failed to grant coins"}

    @transaction.atomic
    def find_or_create_and_complete_purchase(
        self,
        user,
        platform_store_id,
        store_transaction_id,
        platform,
        revenuecat_transaction_id=None,
    ):
        """
        Find or create a purchase order and complete it. Used by both the client
        verify endpoint and the webhook handler.

        Idempotent: if the transaction was already completed, returns success
        without double-granting coins.

        Args:
            user: User instance
            platform_store_id: Product identifier matching CoinPackage.platform_store_id
            store_transaction_id: App Store/Google Play transaction ID (primary idempotency key)
            platform: 'ios', 'android', or 'web'
            revenuecat_transaction_id: RevenueCat's transaction ID (optional, from webhook)

        Returns:
            dict: Contains success status, granted coins, new balance
        """
        # Use store_transaction_id as fallback if no RevenueCat ID available
        rc_transaction_id = revenuecat_transaction_id or store_transaction_id

        # Idempotency: check if this transaction was already completed
        existing_completed = PurchaseOrder.objects.filter(
            store_transaction_id=store_transaction_id, status="completed"
        ).first()

        if existing_completed:
            logger.info(
                f"Transaction already completed: {store_transaction_id} "
                f"(order {existing_completed.id})"
            )
            balance = self.coin_service.get_balance(user)
            return {
                "success": True,
                "order_id": str(existing_completed.id),
                "coins_granted": existing_completed.coins_to_grant,
                "new_balance": balance,
                "already_completed": True,
            }

        # Look up package
        try:
            package = CoinPackage.objects.get(
                platform_store_id=platform_store_id, is_active=True
            )
        except CoinPackage.DoesNotExist:
            logger.error(
                f"Package not found with platform_store_id: {platform_store_id}"
            )
            return {"success": False, "error": "Package not found"}

        # Check if coin system is enabled
        if not is_feature_enabled("enable_coin_system"):
            logger.warning(
                f"Coin purchase attempted but coin system is disabled. "
                f"Product: {platform_store_id}"
            )
            return {"success": False, "error": "Coin system is currently disabled"}

        # Find existing pending order or create a new one
        order = (
            PurchaseOrder.objects.select_for_update()
            .filter(user=user, package=package, status="pending")
            .order_by("-created_at")
            .first()
        )

        if not order:
            logger.info(
                f"No pending order found for user {user.id} and product "
                f"{platform_store_id}. Creating new order."
            )
            order = self.create_purchase_order(
                user=user, package=package, platform=platform
            )

        # Complete the purchase
        result = self.verify_and_complete_purchase(
            order_id=str(order.id),
            store_transaction_id=store_transaction_id,
            revenuecat_transaction_id=rc_transaction_id,
        )

        if result.get("success"):
            result["already_completed"] = False

        return result

    @transaction.atomic
    def process_refund(self, order_id, refund_amount=None, reason=""):
        """
        Process a refund for a completed purchase

        Args:
            order_id: UUID of the purchase order
            refund_amount: Amount to refund (defaults to full amount)
            reason: Reason for refund

        Returns:
            dict: Result with refund details
        """
        try:
            order = PurchaseOrder.objects.get(id=order_id, status="completed")
        except PurchaseOrder.DoesNotExist:
            return {"success": False, "error": "Order not found or not completed"}

        if refund_amount is None:
            refund_amount = order.amount

        # Calculate coins to deduct (proportional to refund amount)
        coins_to_deduct = int((refund_amount / order.amount) * order.coins_to_grant)

        # Check if user has enough coins for deduction
        current_balance = self.coin_service.get_balance(order.user)
        if current_balance < coins_to_deduct:
            return {
                "success": False,
                "error": f"Insufficient coins for refund. "
                f"Required: {coins_to_deduct}, "
                f"Available: {current_balance}",
            }

        # Deduct coins
        try:
            new_balance, _ = self.coin_service.spend_coins(
                user=order.user,
                amount=coins_to_deduct,
                description=f"Refund deduction: {reason}",
            )

            # Update order status
            order.status = "refunded"
            order.save()

            logger.info(
                f"Processed refund for order {order.id}. "
                f"Deducted {coins_to_deduct} coins. "
                f"New balance: {new_balance}"
            )

            return {
                "success": True,
                "refund_amount": refund_amount,
                "coins_deducted": coins_to_deduct,
                "new_balance": new_balance,
            }

        except ValueError as e:
            return {"success": False, "error": str(e)}

    def _extract_transaction_id(self, verification_result):
        """Extract latest store transaction ID from RevenueCat verification result"""
        subscriber = verification_result.get("subscriber", {})
        non_subscriptions = subscriber.get("non_subscriptions", {})

        # Flatten all transactions from all products
        all_transactions = []
        for product_id, tx_list in non_subscriptions.items():
            all_transactions.extend(tx_list)

        if not all_transactions:
            return None

        # Get the most recent transaction by purchase_date
        latest_transaction = max(
            all_transactions, key=lambda tx: tx.get("purchase_date", "")
        )

        return latest_transaction.get("store_transaction_id")

    def get_purchase_history(self, user, limit=10):
        """
        Get user's purchase history

        Args:
            user: User instance
            limit: Maximum number of orders to return

        Returns:
            List of purchase order data
        """
        orders = (
            PurchaseOrder.objects.filter(user=user)
            .select_related("package")
            .order_by("-created_at")[:limit]
        )

        history = []
        for order in orders:
            history.append(
                {
                    "order_id": str(order.id),
                    "package_name": order.package.name,
                    "amount": str(order.amount),
                    "currency": order.currency,
                    "coins_granted": order.coins_to_grant,
                    "status": order.status,
                    "created_at": order.created_at.isoformat(),
                    "completed_at": (
                        order.completed_at.isoformat() if order.completed_at else None
                    ),
                }
            )

        return history


class SubscriptionService:
    """Service for handling subscription management"""

    def __init__(self):
        self.revenuecat = RevenueCatService()

    def get_active_subscription(self, user):
        """
        Get user's active subscription if any.

        Args:
            user: User instance

        Returns:
            UserSubscription instance or None
        """
        return (
            UserSubscription.objects.filter(
                user=user,
                status="active",
                expires_at__gt=timezone.now(),
            )
            .select_related("plan")
            .first()
        )

    def has_active_subscription(self, user):
        """
        Check if user has an active subscription.

        Args:
            user: User instance

        Returns:
            bool: True if user has active subscription
        """
        return self.get_active_subscription(user) is not None

    def get_subscription_status(self, user):
        """
        Get detailed subscription status for a user.

        Args:
            user: User instance

        Returns:
            dict: Subscription status details
        """
        subscription = self.get_active_subscription(user)

        if subscription:
            days_remaining = (subscription.expires_at - timezone.now()).days
            return {
                "has_subscription": True,
                "subscription_id": subscription.id,
                "plan_name": subscription.plan.name,
                "plan_id": subscription.plan.id,
                "status": subscription.status,
                "started_at": subscription.started_at.isoformat(),
                "expires_at": subscription.expires_at.isoformat(),
                "days_remaining": max(0, days_remaining),
                "auto_renew": subscription.auto_renew,
                "benefits": {
                    "ad_free": subscription.plan.ad_free,
                    "early_access": subscription.plan.early_access,
                    "exclusive_content": subscription.plan.exclusive_content,
                    "monthly_coin_grant": subscription.plan.monthly_coin_grant,
                },
            }

        return {
            "has_subscription": False,
            "subscription_id": None,
            "plan_name": None,
            "plan_id": None,
            "status": None,
            "started_at": None,
            "expires_at": None,
            "days_remaining": 0,
            "auto_renew": False,
            "benefits": None,
        }

    @transaction.atomic
    def create_subscription(
        self,
        user,
        plan,
        revenuecat_subscriber_id="",
        original_transaction_id="",
        purchased_at=None,
        expires_at=None,
    ):
        """
        Create or renew a subscription for a user.

        Args:
            user: User instance
            plan: SubscriptionPlan instance
            revenuecat_subscriber_id: RevenueCat subscriber ID
            original_transaction_id: Store transaction ID
            purchased_at: When the subscription was purchased
            expires_at: When the subscription expires (optional, calculated if not provided)

        Returns:
            UserSubscription instance
        """
        now = timezone.now()
        started_at = purchased_at or now

        # Calculate expiration if not provided
        if not expires_at:
            days = BILLING_PERIOD_DAYS.get(plan.billing_period, 30)
            expires_at = started_at + timedelta(days=days)

        # Check for existing active subscription
        existing = self.get_active_subscription(user)
        if existing:
            # If same plan, extend the subscription
            if existing.plan_id == plan.id:
                existing.expires_at = expires_at
                existing.auto_renew = True
                existing.save()
                logger.info(
                    f"Extended subscription for user {user.email} "
                    f"to {expires_at.isoformat()}"
                )
                return existing
            else:
                # Different plan - cancel old and create new
                existing.status = "cancelled"
                existing.cancelled_at = now
                existing.save()
                logger.info(
                    f"Cancelled old subscription {existing.id} for user {user.email}"
                )

        # Create new subscription
        subscription = UserSubscription.objects.create(
            user=user,
            plan=plan,
            status="active",
            started_at=started_at,
            expires_at=expires_at,
            revenuecat_subscriber_id=revenuecat_subscriber_id,
            original_transaction_id=original_transaction_id,
            auto_renew=True,
        )

        logger.info(
            f"Created subscription {subscription.id} for user {user.email} "
            f"- Plan: {plan.name}, Expires: {expires_at.isoformat()}"
        )

        return subscription

    @transaction.atomic
    def renew_subscription(self, subscription, new_expires_at=None):
        """
        Renew an existing subscription.

        Args:
            subscription: UserSubscription instance
            new_expires_at: New expiration date (optional)

        Returns:
            Updated UserSubscription instance
        """
        if not new_expires_at:
            days = BILLING_PERIOD_DAYS.get(subscription.plan.billing_period, 30)
            new_expires_at = subscription.expires_at + timedelta(days=days)

        subscription.expires_at = new_expires_at
        subscription.status = "active"
        subscription.auto_renew = True
        subscription.save()

        logger.info(
            f"Renewed subscription {subscription.id} for user {subscription.user.email} "
            f"until {new_expires_at.isoformat()}"
        )

        return subscription

    @transaction.atomic
    def cancel_subscription(self, subscription, immediate=False):
        """
        Cancel a subscription.

        Args:
            subscription: UserSubscription instance
            immediate: If True, expire immediately; if False, let it run until expires_at

        Returns:
            Updated UserSubscription instance
        """
        subscription.cancelled_at = timezone.now()
        subscription.auto_renew = False

        if immediate:
            subscription.status = "cancelled"
            subscription.expires_at = timezone.now()
        else:
            # Will expire at the end of current period
            subscription.status = "cancelled"

        subscription.save()

        logger.info(
            f"Cancelled subscription {subscription.id} for user {subscription.user.email} "
            f"- Immediate: {immediate}"
        )

        return subscription

    @transaction.atomic
    def expire_subscription(self, subscription):
        """
        Mark a subscription as expired.

        Args:
            subscription: UserSubscription instance

        Returns:
            Updated UserSubscription instance
        """
        subscription.status = "expired"
        subscription.auto_renew = False
        subscription.save()

        logger.info(
            f"Expired subscription {subscription.id} for user {subscription.user.email}"
        )

        return subscription

    @transaction.atomic
    def set_grace_period(self, subscription):
        """
        Set subscription to grace period (billing issue).

        Args:
            subscription: UserSubscription instance

        Returns:
            Updated UserSubscription instance
        """
        subscription.status = "grace_period"
        subscription.save()

        logger.info(
            f"Set grace period for subscription {subscription.id} "
            f"- User: {subscription.user.email}"
        )

        return subscription

    def check_content_access(self, user):
        """
        Check if user has access to premium content.

        Args:
            user: User instance

        Returns:
            dict: Access status and details
        """
        subscription = self.get_active_subscription(user)

        if subscription:
            return {
                "has_access": True,
                "access_type": "subscription",
                "plan_name": subscription.plan.name,
                "expires_at": subscription.expires_at.isoformat(),
            }

        return {
            "has_access": False,
            "access_type": None,
            "plan_name": None,
            "expires_at": None,
        }

    def get_subscription_history(self, user, limit=10):
        """
        Get user's subscription history.

        Args:
            user: User instance
            limit: Maximum number of subscriptions to return

        Returns:
            List of subscription data
        """
        subscriptions = (
            UserSubscription.objects.filter(user=user)
            .select_related("plan")
            .order_by("-created_at")[:limit]
        )

        history = []
        for sub in subscriptions:
            history.append(
                {
                    "subscription_id": sub.id,
                    "plan_name": sub.plan.name,
                    "plan_id": sub.plan.id,
                    "status": sub.status,
                    "started_at": sub.started_at.isoformat(),
                    "expires_at": sub.expires_at.isoformat(),
                    "cancelled_at": (
                        sub.cancelled_at.isoformat() if sub.cancelled_at else None
                    ),
                    "auto_renew": sub.auto_renew,
                }
            )

        return history


class WeekendPassService:
    """Service for weekend pass operations.

    Mirrors SubscriptionService pattern for access checks and
    PaymentService.find_or_create_and_complete_purchase() for idempotent purchases.
    """

    def __init__(self):
        self.coin_service = CoinAccountService()

    def get_active_weekend_pass(self, user):
        """Get user's active weekend pass if any.

        Same pattern as SubscriptionService.get_active_subscription().
        """
        return (
            UserWeekendPass.objects.filter(
                user=user,
                status="active",
                expires_at__gt=timezone.now(),
            )
            .select_related("offer")
            .first()
        )

    def has_active_weekend_pass(self, user):
        """Check if user has an active weekend pass."""
        return self.get_active_weekend_pass(user) is not None

    def get_active_offer(self):
        """Get current admin-configured active offer."""
        return WeekendPassOffer.objects.filter(is_active=True).first()

    def check_eligibility(self, user):
        """Check if user is eligible for weekend pass.

        Eligible = feature enabled + within availability window +
        no active subscription + no active weekend pass + offer exists.
        """
        if not is_feature_enabled("enable_weekend_pass"):
            return {
                "offer": None,
                "eligible": False,
                "already_purchased": False,
                "has_subscription": False,
                "feature_enabled": False,
                "in_availability_window": False,
            }

        has_subscription = SubscriptionService().has_active_subscription(user)
        has_active_pass = self.has_active_weekend_pass(user)
        offer = self.get_active_offer()

        in_window = offer.is_within_availability_window() if offer else False

        return {
            "offer": offer,
            "eligible": (
                not has_subscription
                and not has_active_pass
                and offer is not None
                and in_window
            ),
            "already_purchased": has_active_pass,
            "has_subscription": has_subscription,
            "feature_enabled": True,
            "in_availability_window": in_window,
        }

    def get_weekend_expiry(self, offer=None):
        """Calculate expiry based on offer's configured end day at 23:59:59 UTC.

        If no offer provided, falls back to Sunday (day 6).
        """
        end_day = 6  # Default: Sunday
        if offer:
            end_day = offer.availability_end_day

        now = timezone.now()
        current_day = now.weekday()  # 0=Mon, 6=Sun
        days_until_end = end_day - current_day
        if days_until_end < 0:
            days_until_end += 7
        # If we're on the end day, expiry is today end-of-day
        end_date = (now + timedelta(days=days_until_end)).replace(
            hour=23, minute=59, second=59, microsecond=0
        )
        return end_date

    @transaction.atomic
    def find_or_create_and_complete_purchase(
        self,
        user,
        platform_store_id,
        store_transaction_id,
        platform,
        revenuecat_transaction_id=None,
    ):
        """Find or create a weekend pass purchase and complete it.

        Idempotent: if the transaction was already completed, returns success
        without double-granting. Same pattern as PaymentService.find_or_create_and_complete_purchase().
        """
        rc_transaction_id = revenuecat_transaction_id or store_transaction_id

        # Idempotency check
        existing_completed = UserWeekendPass.objects.filter(
            store_transaction_id=store_transaction_id,
            status="active",
        ).first()

        if existing_completed:
            logger.info(
                f"Weekend pass transaction already completed: "
                f"{store_transaction_id} (pass {existing_completed.id})"
            )
            return {
                "success": True,
                "weekend_pass_id": existing_completed.id,
                "already_completed": True,
            }

        # Look up offer
        try:
            offer = WeekendPassOffer.objects.get(
                platform_store_id=platform_store_id, is_active=True
            )
        except WeekendPassOffer.DoesNotExist:
            logger.error(
                f"Weekend pass offer not found with "
                f"platform_store_id: {platform_store_id}"
            )
            return {"success": False, "error": "Weekend pass offer not found"}

        expires_at = self.get_weekend_expiry(offer)

        # Create weekend pass
        weekend_pass = UserWeekendPass.objects.create(
            user=user,
            offer=offer,
            status="active",
            started_at=timezone.now(),
            expires_at=expires_at,
            coins_credited=offer.bonus_coins,
            store_transaction_id=store_transaction_id,
            revenuecat_transaction_id=rc_transaction_id,
            platform=platform,
        )

        # Credit bonus coins
        if offer.bonus_coins > 0:
            try:
                new_balance, _ = self.coin_service.add_coins(
                    user=user,
                    amount=offer.bonus_coins,
                    transaction_type="bonus",
                    description=f"Weekend Pass bonus: {offer.name}",
                )
                logger.info(
                    f"Weekend pass bonus coins credited - "
                    f"User: {user.email}, Coins: {offer.bonus_coins}, "
                    f"New balance: {new_balance}"
                )
            except Exception as e:
                logger.error(
                    f"Failed to credit weekend pass bonus coins: {e}",
                    exc_info=True,
                )

        logger.info(
            f"Weekend pass activated - Pass: {weekend_pass.id}, "
            f"User: {user.email}, Offer: {offer.name}, "
            f"Expires: {expires_at.isoformat()}, "
            f"Store TX: {store_transaction_id}"
        )

        return {
            "success": True,
            "weekend_pass_id": weekend_pass.id,
            "expires_at": expires_at.isoformat(),
            "coins_credited": offer.bonus_coins,
            "already_completed": False,
        }
