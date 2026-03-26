"""
Pytest unit tests for payment_integration/services.py UnifiedPurchaseService.

Tests cover:
- Unified purchase completion (coin, subscription, content, weekend pass)
- Refund processing with coin deduction
- Purchase history retrieval
- Error handling for missing products, insufficient coins, external failures

All external dependencies (RevenueCat, CoinAccountService, database) are mocked.
"""

import uuid
from datetime import datetime
from datetime import timezone as dt_timezone
from decimal import Decimal
from unittest.mock import Mock, patch

import pytest

from payment_integration.services import UnifiedPurchaseService


@pytest.mark.django_db
class TestCompletePurchase:
    """Test UnifiedPurchaseService.complete_purchase() method"""

    def test_complete_purchase_product_not_found(self):
        """Test handling of non-existent product"""
        service = UnifiedPurchaseService()

        with patch.object(service, "find_product", return_value=None):
            result = service.complete_purchase(
                user=Mock(),
                platform_store_id="nonexistent",
                store_transaction_id="store_tx_123",
                platform="ios",
            )

        assert result["success"] is False
        assert "not found" in result["error"].lower()

    def test_complete_coin_purchase_success(self):
        """Test successful coin purchase completion"""
        service = UnifiedPurchaseService()

        mock_user = Mock()
        mock_user.email = "user@example.com"

        mock_product = Mock()
        mock_product.product_type = "coin_package"
        mock_product.name = "100 Coins Pack"
        mock_product.price = Decimal("99.99")
        mock_product.currency = "USD"

        mock_coin_config = Mock()
        mock_coin_config.total_coins = 100
        mock_product.coin_configs.filter.return_value.first.return_value = (
            mock_coin_config
        )

        with (
            patch.object(service, "find_product", return_value=mock_product),
            patch(
                "payment_integration.services.PurchaseOrder.objects"
            ) as mock_order_qs,
            patch.object(service.coin_service, "add_coins") as mock_add_coins,
            patch.object(service.coin_service, "get_balance"),
        ):
            # No existing completed order
            mock_order_qs.filter.return_value.first.return_value = None
            # No pending order
            pending_qs = mock_order_qs.select_for_update.return_value
            pending_qs.filter.return_value.order_by.return_value.first.return_value = (
                None
            )

            mock_order = Mock()
            mock_order.id = uuid.uuid4()
            mock_order_qs.create.return_value = mock_order

            mock_add_coins.return_value = (1500, Mock())

            result = service.complete_purchase(
                user=mock_user,
                platform_store_id="test_100",
                store_transaction_id="store_tx_123",
                platform="ios",
                revenuecat_transaction_id="rc_tx_456",
            )

            assert result["success"] is True
            assert result["coins_granted"] == 100

    def test_complete_purchase_unknown_product_type(self):
        """Test handling of unknown product type"""
        service = UnifiedPurchaseService()

        mock_product = Mock()
        mock_product.product_type = "unknown_type"

        with patch.object(service, "find_product", return_value=mock_product):
            result = service.complete_purchase(
                user=Mock(),
                platform_store_id="test",
                store_transaction_id="tx",
                platform="ios",
            )

        assert result["success"] is False
        assert "unknown product type" in result["error"].lower()


@pytest.mark.django_db
class TestProcessRefund:
    """Test UnifiedPurchaseService.process_refund() method"""

    def test_process_refund_full_amount(self):
        """Test full refund processing"""
        service = UnifiedPurchaseService()

        order_id = uuid.uuid4()
        mock_order = Mock()
        mock_order.id = order_id
        mock_order.status = "completed"
        mock_order.amount = Decimal("99.99")
        mock_order.coins_to_grant = 100
        mock_order.user = Mock(email="user@example.com")

        mock_queryset = Mock()
        mock_queryset.get.return_value = mock_order

        with (
            patch("payment_integration.services.PurchaseOrder.objects", mock_queryset),
            patch.object(service.coin_service, "get_balance") as mock_get_balance,
            patch.object(service.coin_service, "spend_coins") as mock_spend,
        ):

            mock_get_balance.return_value = 500  # User has enough coins
            mock_spend.return_value = (400, Mock())  # new_balance, coin_transaction

            result = service.process_refund(
                order_id=order_id, reason="Customer request"
            )

            assert result["success"] is True
            assert result["refund_amount"] == Decimal("99.99")
            assert result["coins_deducted"] == 100
            assert result["new_balance"] == 400

            # Verify coins were deducted
            mock_spend.assert_called_once_with(
                user=mock_order.user,
                amount=100,
                description="Refund deduction: Customer request",
            )

            # Verify order status was updated
            assert mock_order.status == "refunded"
            mock_order.save.assert_called_once()

    def test_process_refund_partial_amount(self):
        """Test partial refund processing"""
        service = UnifiedPurchaseService()

        order_id = uuid.uuid4()
        mock_order = Mock()
        mock_order.id = order_id
        mock_order.status = "completed"
        mock_order.amount = Decimal("100.00")
        mock_order.coins_to_grant = 100
        mock_order.user = Mock(email="user@example.com")

        mock_queryset = Mock()
        mock_queryset.get.return_value = mock_order

        with (
            patch("payment_integration.services.PurchaseOrder.objects", mock_queryset),
            patch.object(service.coin_service, "get_balance") as mock_get_balance,
            patch.object(service.coin_service, "spend_coins") as mock_spend,
        ):

            mock_get_balance.return_value = 200
            mock_spend.return_value = (150, Mock())

            # Refund 50% of amount
            result = service.process_refund(
                order_id=order_id,
                refund_amount=Decimal("50.00"),
                reason="Partial refund",
            )

            assert result["success"] is True
            assert result["refund_amount"] == Decimal("50.00")
            assert result["coins_deducted"] == 50  # 50% of 100 coins
            assert result["new_balance"] == 150

    def test_process_refund_order_not_found(self):
        """Test handling of non-existent or non-completed order"""
        service = UnifiedPurchaseService()

        mock_queryset = Mock()
        mock_queryset.get.side_effect = Exception("DoesNotExist")

        with patch("payment_integration.services.PurchaseOrder.objects", mock_queryset):
            with patch(
                "payment_integration.services.PurchaseOrder.DoesNotExist", Exception
            ):
                result = service.process_refund(order_id=uuid.uuid4())

        assert result["success"] is False
        assert "not found" in result["error"].lower()

    def test_process_refund_insufficient_coins(self):
        """Test handling of insufficient coins for refund"""
        service = UnifiedPurchaseService()

        order_id = uuid.uuid4()
        mock_order = Mock()
        mock_order.id = order_id
        mock_order.status = "completed"
        mock_order.amount = Decimal("99.99")
        mock_order.coins_to_grant = 100
        mock_order.user = Mock(email="user@example.com")

        mock_queryset = Mock()
        mock_queryset.get.return_value = mock_order

        with (
            patch("payment_integration.services.PurchaseOrder.objects", mock_queryset),
            patch.object(service.coin_service, "get_balance") as mock_get_balance,
        ):

            mock_get_balance.return_value = 50  # Not enough coins

            result = service.process_refund(order_id=order_id)

        assert result["success"] is False
        assert "insufficient coins" in result["error"].lower()
        assert "Required: 100" in result["error"]
        assert "Available: 50" in result["error"]

    def test_process_refund_coin_service_error(self):
        """Test handling of coin service ValueError"""
        service = UnifiedPurchaseService()

        order_id = uuid.uuid4()
        mock_order = Mock()
        mock_order.id = order_id
        mock_order.status = "completed"
        mock_order.amount = Decimal("99.99")
        mock_order.coins_to_grant = 100
        mock_order.user = Mock(email="user@example.com")

        mock_queryset = Mock()
        mock_queryset.get.return_value = mock_order

        with (
            patch("payment_integration.services.PurchaseOrder.objects", mock_queryset),
            patch.object(service.coin_service, "get_balance") as mock_get_balance,
            patch.object(service.coin_service, "spend_coins") as mock_spend,
        ):

            mock_get_balance.return_value = 500
            mock_spend.side_effect = ValueError("Invalid coin amount")

            result = service.process_refund(order_id=order_id)

        assert result["success"] is False
        assert result["error"] == "Invalid coin amount"

    def test_process_refund_zero_coins_deduction(self):
        """Test refund with very small amount resulting in 0 coins deduction"""
        service = UnifiedPurchaseService()

        order_id = uuid.uuid4()
        mock_order = Mock()
        mock_order.id = order_id
        mock_order.status = "completed"
        mock_order.amount = Decimal("100.00")
        mock_order.coins_to_grant = 100
        mock_order.user = Mock(email="user@example.com")

        mock_queryset = Mock()
        mock_queryset.get.return_value = mock_order

        with (
            patch("payment_integration.services.PurchaseOrder.objects", mock_queryset),
            patch.object(service.coin_service, "get_balance") as mock_get_balance,
            patch.object(service.coin_service, "spend_coins") as mock_spend,
        ):

            mock_get_balance.return_value = 100
            mock_spend.return_value = (100, Mock())

            # Refund tiny amount: 0.40 / 100 * 100 = 0.4 -> int(0.4) = 0 coins
            result = service.process_refund(
                order_id=order_id, refund_amount=Decimal("0.40")
            )

            # Should succeed but with 0 coins deducted
            assert result["success"] is True
            assert result["coins_deducted"] == 0


@pytest.mark.django_db
class TestGetPurchaseHistory:
    """Test UnifiedPurchaseService.get_purchase_history() method"""

    def test_get_purchase_history_success(self):
        """Test retrieving purchase history"""
        service = UnifiedPurchaseService()

        mock_user = Mock()

        # Create mock orders
        order1 = Mock()
        order1.id = uuid.uuid4()
        order1.product.name = "100 Coins Pack"
        order1.amount = Decimal("99.99")
        order1.currency = "USD"
        order1.coins_to_grant = 100
        order1.status = "completed"
        order1.created_at = datetime(2026, 1, 1, 10, 0, 0, tzinfo=dt_timezone.utc)
        order1.completed_at = datetime(2026, 1, 1, 10, 5, 0, tzinfo=dt_timezone.utc)

        order2 = Mock()
        order2.id = uuid.uuid4()
        order2.product.name = "500 Coins Pack"
        order2.amount = Decimal("499.99")
        order2.currency = "USD"
        order2.coins_to_grant = 500
        order2.status = "pending"
        order2.created_at = datetime(2026, 1, 10, 15, 0, 0, tzinfo=dt_timezone.utc)
        order2.completed_at = None

        mock_queryset = Mock()
        mock_filter = Mock()
        mock_select = Mock()

        mock_queryset.filter.return_value = mock_filter
        mock_filter.select_related.return_value = mock_select
        mock_select.order_by.return_value = [order1, order2]

        with patch("payment_integration.services.PurchaseOrder.objects", mock_queryset):
            result = service.get_purchase_history(mock_user, limit=10)

        assert len(result) == 2

        # Check first order
        assert result[0]["order_id"] == str(order1.id)
        assert result[0]["package_name"] == "100 Coins Pack"
        assert result[0]["amount"] == "99.99"
        assert result[0]["currency"] == "USD"
        assert result[0]["coins_granted"] == 100
        assert result[0]["status"] == "completed"
        assert result[0]["completed_at"] is not None

        # Check second order (pending, no completion)
        assert result[1]["order_id"] == str(order2.id)
        assert result[1]["status"] == "pending"
        assert result[1]["completed_at"] is None

    def test_get_purchase_history_empty(self):
        """Test retrieving history when no orders exist"""
        service = UnifiedPurchaseService()

        mock_user = Mock()

        mock_queryset = Mock()
        mock_filter = Mock()
        mock_select = Mock()

        mock_queryset.filter.return_value = mock_filter
        mock_filter.select_related.return_value = mock_select
        mock_select.order_by.return_value = []

        with patch("payment_integration.services.PurchaseOrder.objects", mock_queryset):
            result = service.get_purchase_history(mock_user)

        assert result == []

    def test_get_purchase_history_limit(self):
        """Test history retrieval respects limit parameter"""
        service = UnifiedPurchaseService()

        mock_user = Mock()

        # Create 15 mock orders
        mock_orders = []
        for i in range(15):
            order = Mock()
            order.id = uuid.uuid4()
            order.product.name = f"Pack {i}"
            order.amount = Decimal("99.99")
            order.currency = "USD"
            order.coins_to_grant = 100
            order.status = "completed"
            order.created_at = datetime(
                2026, 1, i + 1, 10, 0, 0, tzinfo=dt_timezone.utc
            )
            order.completed_at = datetime(
                2026, 1, i + 1, 10, 5, 0, tzinfo=dt_timezone.utc
            )
            mock_orders.append(order)

        mock_queryset = Mock()
        mock_filter = Mock()
        mock_select = Mock()

        # Mock slicing to return only first 5
        mock_order_by_result = Mock()
        mock_order_by_result.__getitem__ = lambda self, key: mock_orders[:5]

        mock_queryset.filter.return_value = mock_filter
        mock_filter.select_related.return_value = mock_select
        mock_select.order_by.return_value = mock_order_by_result

        with patch("payment_integration.services.PurchaseOrder.objects", mock_queryset):
            result = service.get_purchase_history(mock_user, limit=5)

        # Should only return 5 orders
        assert len(result) == 5

    def test_get_purchase_history_order_by_recent(self):
        """Test that history is ordered by most recent first"""
        service = UnifiedPurchaseService()

        mock_user = Mock()

        mock_queryset = Mock()
        mock_filter = Mock()
        mock_select = Mock()

        mock_queryset.filter.return_value = mock_filter
        mock_filter.select_related.return_value = mock_select
        mock_select.order_by.return_value = []

        with patch("payment_integration.services.PurchaseOrder.objects", mock_queryset):
            service.get_purchase_history(mock_user)

        # Verify order_by was called with -created_at
        mock_select.order_by.assert_called_once_with("-created_at")


class TestUnifiedPurchaseServiceInitialization:
    """Test UnifiedPurchaseService initialization"""

    def test_service_initialization(self):
        """Test that service initializes with dependencies"""
        with (
            patch("payment_integration.services.RevenueCatService"),
            patch("payment_integration.services.CoinAccountService"),
        ):

            service = UnifiedPurchaseService()

            # Verify dependencies were initialized
            assert service.revenuecat is not None
            assert service.coin_service is not None
