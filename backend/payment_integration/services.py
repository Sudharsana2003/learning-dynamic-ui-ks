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

    @transaction.atomic
    def verify_and_complete_purchase(self, order_id, receipt_data):
        """
        Verify purchase with RevenueCat and complete the order

        Args:
            order_id: UUID of the purchase order
            receipt_data: Receipt data from the app store

        Returns:
            dict: Result with success status and details
        """
        try:
            order = PurchaseOrder.objects.get(id=order_id, status="pending")
        except PurchaseOrder.DoesNotExist:
            return {
                "success": False,
                "error": "Order not found or not in pending status",
            }

        # Verify with RevenueCat
        verification_result = self.revenuecat.verify_purchase(
            app_user_id=str(order.user.id),
            receipt_data=receipt_data,
            product_id=order.package.platform_store_id,
            platform=order.platform,
        )

        if not verification_result:
            order.mark_failed("RevenueCat verification failed")
            return {"success": False, "error": "Purchase verification failed"}

        # Extract transaction details
        transaction_id = self._extract_transaction_id(verification_result)
        if not transaction_id:
            # Fallback for testing
            transaction_id = f"test_transaction_{order.id}"

        # Grant coins to user
        try:
            new_balance, coin_transaction = self.coin_service.add_coins(
                user=order.user,
                amount=order.coins_to_grant,
                transaction_type="purchased",
                description=f"Purchase: {order.package.name}",
                package=order.package,
                revenuecat_transaction_id=transaction_id,
            )

            # Complete the order
            order.revenuecat_transaction_id = transaction_id
            order.mark_completed()

            logger.info(
                f"Completed purchase order {order.id}. "
                f"Granted {order.coins_to_grant} coins. "
                f"New balance: {new_balance}"
            )

            return {
                "success": True,
                "order_id": str(order.id),
                "coins_granted": order.coins_to_grant,
                "new_balance": new_balance,
                "transaction_id": transaction_id,
            }

        except Exception as e:
            logger.error(f"Failed to grant coins for order {order.id}: {e}")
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
