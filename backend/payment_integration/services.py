import logging
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from coin_management.services import CoinAccountService
from core.feature_flags import is_feature_enabled

from .models import (
    ContentPurchaseOrder,
    PurchaseOrder,
    StoreProduct,
    UserSubscription,
    UserWeekendPass,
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


class UnifiedPurchaseService:
    """
    Unified purchase service for all product types.

    Single entry point for webhook and client verify -- routes by product_type.
    Also contains access-check and history helpers migrated from the removed
    PaymentService, SubscriptionService, WeekendPassService, and
    ContentPurchaseService classes.
    """

    def __init__(self):
        self.coin_service = CoinAccountService()
        self.revenuecat = RevenueCatService()

    # ------------------------------------------------------------------
    # Product lookup
    # ------------------------------------------------------------------

    def find_product(self, platform_store_id):
        """Single lookup across all product types."""
        return StoreProduct.objects.filter(
            platform_store_id=platform_store_id, is_active=True
        ).first()

    # ------------------------------------------------------------------
    # Unified purchase completion (routes by product_type)
    # ------------------------------------------------------------------

    @transaction.atomic
    def complete_purchase(
        self,
        user,
        platform_store_id,
        store_transaction_id,
        platform,
        revenuecat_transaction_id=None,
        episode_id=None,
        show_id=None,
    ):
        """
        Unified idempotent purchase completion. Routes by product_type.

        Used by both client verify endpoints and webhook handler.
        """
        product = self.find_product(platform_store_id)
        if not product:
            logger.error(f"Product not found: {platform_store_id}")
            return {"success": False, "error": "Product not found"}

        rc_tx_id = revenuecat_transaction_id or store_transaction_id

        if product.product_type == StoreProduct.ProductType.COIN_PACKAGE:
            return self._complete_coin_purchase(
                user, product, store_transaction_id, platform, rc_tx_id
            )
        elif product.product_type in (
            StoreProduct.ProductType.CONTENT_EPISODE,
            StoreProduct.ProductType.CONTENT_SERIES,
        ):
            return self._complete_content_purchase(
                user,
                product,
                store_transaction_id,
                platform,
                rc_tx_id,
                episode_id,
                show_id,
            )
        elif product.product_type == StoreProduct.ProductType.WEEKEND_PASS:
            return self._complete_weekend_pass(
                user, product, store_transaction_id, platform, rc_tx_id
            )
        elif product.product_type == StoreProduct.ProductType.SUBSCRIPTION:
            return self._complete_subscription(
                user, product, store_transaction_id, platform, rc_tx_id
            )
        else:
            return {
                "success": False,
                "error": f"Unknown product type: {product.product_type}",
            }

    # ------------------------------------------------------------------
    # Coin purchase
    # ------------------------------------------------------------------

    def _complete_coin_purchase(
        self, user, product, store_transaction_id, platform, rc_tx_id
    ):
        """Complete a coin package purchase."""
        # Idempotency check
        existing = PurchaseOrder.objects.filter(
            store_transaction_id=store_transaction_id, status="completed"
        ).first()
        if existing:
            balance = self.coin_service.get_balance(user)
            return {
                "success": True,
                "order_id": str(existing.id),
                "coins_granted": existing.coins_to_grant,
                "new_balance": balance,
                "already_completed": True,
            }

        if not is_feature_enabled("enable_coin_system"):
            return {"success": False, "error": "Coin system is currently disabled"}

        # Get coin config (prefer new-user config if applicable)
        coin_config = product.coin_configs.filter(for_new_users_only=False).first()
        if not coin_config:
            return {"success": False, "error": "Coin config not found for product"}

        coins_to_grant = coin_config.total_coins

        # Find or create order
        order = (
            PurchaseOrder.objects.select_for_update()
            .filter(user=user, product=product, status="pending")
            .order_by("-created_at")
            .first()
        )
        if not order:
            order = PurchaseOrder.objects.create(
                user=user,
                product=product,
                amount=product.price,
                currency=product.currency,
                coins_to_grant=coins_to_grant,
                platform=platform,
            )

        # Grant coins
        try:
            new_balance, _ = self.coin_service.add_coins(
                user=user,
                amount=coins_to_grant,
                transaction_type="purchased",
                description=f"Purchase: {product.name}",
                package=product,
                revenuecat_transaction_id=rc_tx_id,
            )
            order.store_transaction_id = store_transaction_id
            order.revenuecat_transaction_id = rc_tx_id
            order.mark_completed()

            logger.info(
                f"Coin purchase completed - Order: {order.id}, "
                f"User: {user.email}, Coins: {coins_to_grant}"
            )
            return {
                "success": True,
                "order_id": str(order.id),
                "coins_granted": coins_to_grant,
                "new_balance": new_balance,
                "already_completed": False,
            }
        except Exception as e:
            logger.error(f"Failed to grant coins: {e}", exc_info=True)
            order.mark_failed(str(e))
            return {"success": False, "error": "Failed to grant coins"}

    # ------------------------------------------------------------------
    # Content (episode / series) purchase
    # ------------------------------------------------------------------

    def _complete_content_purchase(
        self,
        user,
        product,
        store_transaction_id,
        platform,
        rc_tx_id,
        episode_id,
        show_id,
    ):
        """Complete an episode/series content purchase."""
        from contents.models import Episode, Show

        # Idempotency check
        existing = ContentPurchaseOrder.objects.filter(
            store_transaction_id=store_transaction_id, status="completed"
        ).first()
        if existing:
            return {
                "success": True,
                "order_id": str(existing.id),
                "already_completed": True,
            }

        is_episode = product.product_type == StoreProduct.ProductType.CONTENT_EPISODE
        episode = None
        show = None

        if is_episode:
            if not episode_id:
                return {
                    "success": False,
                    "error": "episode_id required for episode package",
                }
            try:
                episode = Episode.objects.get(id=episode_id)
                show = episode.show
            except Episode.DoesNotExist:
                return {"success": False, "error": "Episode not found"}
        else:
            if not show_id:
                return {
                    "success": False,
                    "error": "show_id required for series package",
                }
            try:
                show = Show.objects.get(id=show_id)
            except Show.DoesNotExist:
                return {"success": False, "error": "Show not found"}

        # Find or create order
        order = (
            ContentPurchaseOrder.objects.filter(
                store_transaction_id=store_transaction_id,
            )
            .exclude(status="completed")
            .first()
        )
        if not order:
            order = ContentPurchaseOrder.objects.create(
                user=user,
                product=product,
                episode=episode,
                show=show,
                amount=product.price,
                currency=product.currency,
                platform=platform,
                store_transaction_id=store_transaction_id,
                revenuecat_transaction_id=rc_tx_id,
                status="pending",
            )

        order.mark_completed()

        # Create unlock records
        from user_progress.models import UserEpisodeUnlock

        if is_episode and episode:
            UserEpisodeUnlock.objects.get_or_create(
                user=user,
                episode=episode,
                defaults={"coins_spent": 0, "unlock_method": "promotion"},
            )
        elif show:
            for ep in Episode.objects.filter(show=show, is_active=True):
                UserEpisodeUnlock.objects.get_or_create(
                    user=user,
                    episode=ep,
                    defaults={"coins_spent": 0, "unlock_method": "promotion"},
                )

        logger.info(
            f"Content purchase completed - Order: {order.id}, "
            f"User: {user.email}, Product: {product.product_id}"
        )
        return {
            "success": True,
            "order_id": str(order.id),
            "already_completed": False,
            "package_type": "episode" if is_episode else "series",
        }

    # ------------------------------------------------------------------
    # Weekend pass purchase
    # ------------------------------------------------------------------

    def _complete_weekend_pass(
        self, user, product, store_transaction_id, platform, rc_tx_id
    ):
        """Complete a weekend pass purchase."""
        # Idempotency check
        existing = UserWeekendPass.objects.filter(
            store_transaction_id=store_transaction_id, status="active"
        ).first()
        if existing:
            return {
                "success": True,
                "weekend_pass_id": existing.id,
                "already_completed": True,
            }

        # Get weekend pass config
        wp_config = product.weekend_pass_configs.first()
        bonus_coins = wp_config.bonus_coins if wp_config else 0

        # Calculate expiry from config
        end_day = wp_config.availability_end_day if wp_config else 6
        expires_at = self.get_weekend_expiry(end_day=end_day)

        weekend_pass = UserWeekendPass.objects.create(
            user=user,
            product=product,
            status="active",
            started_at=timezone.now(),
            expires_at=expires_at,
            coins_credited=bonus_coins,
            store_transaction_id=store_transaction_id,
            revenuecat_transaction_id=rc_tx_id,
            platform=platform,
        )

        if bonus_coins > 0:
            try:
                self.coin_service.add_coins(
                    user=user,
                    amount=bonus_coins,
                    transaction_type="bonus",
                    description=f"Weekend Pass bonus: {product.name}",
                )
            except Exception as e:
                logger.error(f"Failed to credit weekend pass bonus: {e}", exc_info=True)

        logger.info(
            f"Weekend pass activated - Pass: {weekend_pass.id}, "
            f"User: {user.email}, Expires: {expires_at.isoformat()}"
        )
        return {
            "success": True,
            "weekend_pass_id": weekend_pass.id,
            "expires_at": expires_at.isoformat(),
            "coins_credited": bonus_coins,
            "already_completed": False,
        }

    # ------------------------------------------------------------------
    # Subscription purchase
    # ------------------------------------------------------------------

    def _complete_subscription(
        self, user, product, store_transaction_id, platform, rc_tx_id
    ):
        """Complete a subscription purchase."""
        # Idempotency check
        existing = UserSubscription.objects.filter(
            original_transaction_id=store_transaction_id, status="active"
        ).first()
        if existing:
            return {
                "success": True,
                "subscription_id": existing.id,
                "already_completed": True,
            }

        sub_config = product.subscription_configs.first()
        if not sub_config:
            return {"success": False, "error": "Subscription config not found"}

        billing_days = BILLING_PERIOD_DAYS.get(sub_config.billing_period, 30)
        now = timezone.now()

        subscription = UserSubscription.objects.create(
            user=user,
            product=product,
            status="active",
            started_at=now,
            expires_at=now + timedelta(days=billing_days),
            revenuecat_subscriber_id=rc_tx_id,
            original_transaction_id=store_transaction_id,
        )

        logger.info(
            f"Subscription activated - ID: {subscription.id}, "
            f"User: {user.email}, Plan: {product.name}"
        )
        return {
            "success": True,
            "subscription_id": subscription.id,
            "already_completed": False,
        }

    # ==================================================================
    # Refund & purchase history  (migrated from old PaymentService)
    # ==================================================================

    @transaction.atomic
    def process_refund(self, order_id, refund_amount=None, reason=""):
        """
        Process a refund for a completed purchase.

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

    def get_purchase_history(self, user, limit=10):
        """
        Get user's purchase history.

        Args:
            user: User instance
            limit: Maximum number of orders to return

        Returns:
            List of purchase order data
        """
        orders = (
            PurchaseOrder.objects.filter(user=user)
            .select_related("product")
            .order_by("-created_at")[:limit]
        )

        history = []
        for order in orders:
            history.append(
                {
                    "order_id": str(order.id),
                    "package_name": order.product.name if order.product else "Unknown",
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

    # ==================================================================
    # Subscription helpers  (migrated from old SubscriptionService)
    # ==================================================================

    def get_active_subscription(self, user):
        """Get user's active subscription if any."""
        return (
            UserSubscription.objects.filter(
                user=user,
                status="active",
                expires_at__gt=timezone.now(),
            )
            .select_related("product")
            .first()
        )

    def has_active_subscription(self, user):
        """Check if user has an active subscription."""
        return self.get_active_subscription(user) is not None

    def get_subscription_status(self, user):
        """Get detailed subscription status for a user."""
        subscription = self.get_active_subscription(user)

        if subscription:
            sub_config = subscription.product.subscription_configs.first()
            days_remaining = (subscription.expires_at - timezone.now()).days
            return {
                "has_subscription": True,
                "subscription_id": subscription.id,
                "plan_name": subscription.product.name,
                "plan_id": subscription.product.id,
                "status": subscription.status,
                "started_at": subscription.started_at.isoformat(),
                "expires_at": subscription.expires_at.isoformat(),
                "days_remaining": max(0, days_remaining),
                "auto_renew": subscription.auto_renew,
                "benefits": {
                    "ad_free": sub_config.ad_free if sub_config else False,
                    "early_access": sub_config.early_access if sub_config else False,
                    "exclusive_content": (
                        sub_config.exclusive_content if sub_config else False
                    ),
                    "monthly_coin_grant": (
                        sub_config.monthly_coin_grant if sub_config else 0
                    ),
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
        product,
        revenuecat_subscriber_id="",
        original_transaction_id="",
        purchased_at=None,
        expires_at=None,
    ):
        """
        Create or renew a subscription for a user.

        Args:
            user: User instance
            product: StoreProduct instance (subscription type)
            revenuecat_subscriber_id: RevenueCat subscriber ID
            original_transaction_id: Store transaction ID
            purchased_at: When the subscription was purchased
            expires_at: When the subscription expires
        """
        sub_config = product.subscription_configs.first()
        billing_period = sub_config.billing_period if sub_config else "monthly"

        now = timezone.now()
        started_at = purchased_at or now

        # Calculate expiration if not provided
        if not expires_at:
            days = BILLING_PERIOD_DAYS.get(billing_period, 30)
            expires_at = started_at + timedelta(days=days)

        # Check for existing active subscription
        existing = self.get_active_subscription(user)
        if existing:
            # If same product, extend the subscription
            if existing.product_id == product.id:
                existing.expires_at = expires_at
                existing.auto_renew = True
                existing.save()
                logger.info(
                    f"Extended subscription for user {user.email} "
                    f"to {expires_at.isoformat()}"
                )
                return existing
            else:
                # Different product - cancel old and create new
                existing.status = "cancelled"
                existing.cancelled_at = now
                existing.save()
                logger.info(
                    f"Cancelled old subscription {existing.id} for user {user.email}"
                )

        # Create new subscription
        subscription = UserSubscription.objects.create(
            user=user,
            product=product,
            status="active",
            started_at=started_at,
            expires_at=expires_at,
            revenuecat_subscriber_id=revenuecat_subscriber_id,
            original_transaction_id=original_transaction_id,
            auto_renew=True,
        )

        logger.info(
            f"Created subscription {subscription.id} for user {user.email} "
            f"- Product: {product.name}, Expires: {expires_at.isoformat()}"
        )

        return subscription

    @transaction.atomic
    def renew_subscription(self, subscription, new_expires_at=None):
        """Renew an existing subscription."""
        if not new_expires_at:
            sub_config = subscription.product.subscription_configs.first()
            billing_period = sub_config.billing_period if sub_config else "monthly"
            days = BILLING_PERIOD_DAYS.get(billing_period, 30)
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
        """Cancel a subscription."""
        subscription.cancelled_at = timezone.now()
        subscription.auto_renew = False

        if immediate:
            subscription.status = "cancelled"
            subscription.expires_at = timezone.now()
        else:
            subscription.status = "cancelled"

        subscription.save()

        logger.info(
            f"Cancelled subscription {subscription.id} for user {subscription.user.email} "
            f"- Immediate: {immediate}"
        )

        return subscription

    @transaction.atomic
    def expire_subscription(self, subscription):
        """Mark a subscription as expired."""
        subscription.status = "expired"
        subscription.auto_renew = False
        subscription.save()

        logger.info(
            f"Expired subscription {subscription.id} for user {subscription.user.email}"
        )

        return subscription

    @transaction.atomic
    def set_grace_period(self, subscription):
        """Set subscription to grace period (billing issue)."""
        subscription.status = "grace_period"
        subscription.save()

        logger.info(
            f"Set grace period for subscription {subscription.id} "
            f"- User: {subscription.user.email}"
        )

        return subscription

    def check_content_access(self, user):
        """Check if user has access to premium content via subscription."""
        subscription = self.get_active_subscription(user)

        if subscription:
            return {
                "has_access": True,
                "access_type": "subscription",
                "plan_name": subscription.product.name,
                "expires_at": subscription.expires_at.isoformat(),
            }

        return {
            "has_access": False,
            "access_type": None,
            "plan_name": None,
            "expires_at": None,
        }

    def get_subscription_history(self, user, limit=10):
        """Get user's subscription history."""
        subscriptions = (
            UserSubscription.objects.filter(user=user)
            .select_related("product")
            .order_by("-created_at")[:limit]
        )

        history = []
        for sub in subscriptions:
            history.append(
                {
                    "subscription_id": sub.id,
                    "plan_name": sub.product.name if sub.product else "Unknown",
                    "plan_id": sub.product.id if sub.product else None,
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

    # ==================================================================
    # Weekend pass helpers  (migrated from old WeekendPassService)
    # ==================================================================

    def get_active_weekend_pass(self, user):
        """Get user's active weekend pass if any."""
        return (
            UserWeekendPass.objects.filter(
                user=user,
                status="active",
                expires_at__gt=timezone.now(),
            )
            .select_related("product")
            .first()
        )

    def has_active_weekend_pass(self, user):
        """Check if user has an active weekend pass."""
        return self.get_active_weekend_pass(user) is not None

    def get_active_offer(self):
        """Get current admin-configured active weekend pass offer (StoreProduct)."""
        return StoreProduct.objects.filter(
            product_type=StoreProduct.ProductType.WEEKEND_PASS, is_active=True
        ).first()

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

        has_subscription = self.has_active_subscription(user)
        has_active_pass = self.has_active_weekend_pass(user)
        offer = self.get_active_offer()

        in_window = False
        if offer:
            wp_config = offer.weekend_pass_configs.first()
            if wp_config:
                in_window = wp_config.is_within_availability_window()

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

    def get_weekend_expiry(self, end_day=6):
        """Calculate expiry based on configured end day at 23:59:59 UTC.

        Args:
            end_day: Day of week (0=Mon, 6=Sun). Defaults to Sunday.
        """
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

    # ==================================================================
    # Content access helpers  (migrated from old ContentPurchaseService)
    # ==================================================================

    FREE_EPISODE_THRESHOLD = 5

    def has_series_access(self, user, show_id):
        """Check if user has purchased the full series."""
        return ContentPurchaseOrder.objects.filter(
            user=user,
            show_id=show_id,
            product__product_type=StoreProduct.ProductType.CONTENT_SERIES,
            status="completed",
        ).exists()

    def has_episode_access(self, user, episode_id):
        """Check if user has purchased a specific episode."""
        return ContentPurchaseOrder.objects.filter(
            user=user,
            episode_id=episode_id,
            product__product_type=StoreProduct.ProductType.CONTENT_EPISODE,
            status="completed",
        ).exists()

    def has_content_access(self, user, episode):
        """Check if user has access via any content purchase (episode or series).
        Does NOT check episode_number -- that's the caller's responsibility.
        """
        if self.has_series_access(user, episode.show_id):
            return True
        if self.has_episode_access(user, episode.id):
            return True
        return False
