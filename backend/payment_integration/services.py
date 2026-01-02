import logging

from django.db import transaction

from coin_management.services import CoinAccountService

from .models import PurchaseOrder
from .revenuecat_service import RevenueCatService

logger = logging.getLogger(__name__)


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
            order = PurchaseOrder.objects.get(id=order_id, status="pending")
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
