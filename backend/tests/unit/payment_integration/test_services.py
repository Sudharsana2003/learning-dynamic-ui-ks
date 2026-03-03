"""
Pytest unit tests for payment_integration/services.py.

Tests cover:
- Purchase order creation
- Purchase verification and completion with duplicate prevention
- Coin granting logic and transaction tracking
- Refund processing with coin deduction
- Purchase history retrieval
- Transaction ID extraction
- Error handling for missing orders, insufficient coins, external failures

All external dependencies (RevenueCat, CoinAccountService, database) are mocked.
"""

import uuid
from datetime import datetime
from datetime import timezone as dt_timezone
from decimal import Decimal
from unittest.mock import Mock, patch

import pytest

from payment_integration.services import PaymentService


@pytest.mark.django_db
class TestCreatePurchaseOrder:
    """Test PaymentService.create_purchase_order() method"""

    def test_create_purchase_order_success(self):
        """Test successful purchase order creation"""
        service = PaymentService()

        mock_user = Mock()
        mock_user.email = "user@example.com"

        mock_package = Mock()
        mock_package.name = "100 Coins Pack"
        mock_package.price = Decimal("99.99")
        mock_package.currency = "USD"
        mock_package.total_coins = 100

        with patch(
            "payment_integration.services.PurchaseOrder.objects.create"
        ) as mock_create:
            mock_order = Mock()
            mock_order.id = uuid.uuid4()
            mock_create.return_value = mock_order

            result = service.create_purchase_order(
                user=mock_user,
                package=mock_package,
                platform="ios",
                ip_address="192.168.1.1",
                user_agent="iOS/15.0",
            )

            assert result == mock_order

            # Verify order was created with correct parameters
            mock_create.assert_called_once()
            call_kwargs = mock_create.call_args[1]
            assert call_kwargs["user"] == mock_user
            assert call_kwargs["package"] == mock_package
            assert call_kwargs["amount"] == Decimal("99.99")
            assert call_kwargs["currency"] == "USD"
            assert call_kwargs["coins_to_grant"] == 100
            assert call_kwargs["platform"] == "ios"
            assert call_kwargs["ip_address"] == "192.168.1.1"
            assert call_kwargs["user_agent"] == "iOS/15.0"

    def test_create_purchase_order_default_user_agent(self):
        """Test order creation with empty user_agent defaults to empty string"""
        service = PaymentService()

        mock_user = Mock()
        mock_user.email = "user@example.com"

        mock_package = Mock()
        mock_package.name = "50 Coins Pack"
        mock_package.price = Decimal("49.99")
        mock_package.currency = "INR"
        mock_package.total_coins = 50

        with patch(
            "payment_integration.services.PurchaseOrder.objects.create"
        ) as mock_create:
            mock_order = Mock()
            mock_create.return_value = mock_order

            service.create_purchase_order(
                user=mock_user,
                package=mock_package,
                platform="android",
                user_agent=None,
            )

            call_kwargs = mock_create.call_args[1]
            assert call_kwargs["user_agent"] == ""

    def test_create_purchase_order_web_platform(self):
        """Test order creation with web platform"""
        service = PaymentService()

        mock_user = Mock()
        mock_user.email = "webuser@example.com"

        mock_package = Mock()
        mock_package.name = "500 Coins Pack"
        mock_package.price = Decimal("499.99")
        mock_package.currency = "EUR"
        mock_package.total_coins = 500

        with patch(
            "payment_integration.services.PurchaseOrder.objects.create"
        ) as mock_create:
            mock_order = Mock()
            mock_create.return_value = mock_order

            service.create_purchase_order(
                user=mock_user, package=mock_package, platform="web"
            )

            call_kwargs = mock_create.call_args[1]
            assert call_kwargs["platform"] == "web"


@pytest.mark.django_db
class TestVerifyAndCompletePurchase:
    """Test PaymentService.verify_and_complete_purchase() method"""

    def test_verify_and_complete_purchase_success(self):
        """Test successful purchase verification and completion"""
        service = PaymentService()

        order_id = uuid.uuid4()

        mock_package = Mock()
        mock_package.name = "100 Coins Pack"

        mock_order = Mock()
        mock_order.id = order_id
        mock_order.status = "pending"
        mock_order.coins_to_grant = 100
        mock_order.package = mock_package
        mock_order.user = Mock(email="user@example.com")

        mock_queryset = Mock()
        mock_queryset.select_for_update.return_value.get.return_value = mock_order
        mock_queryset.filter.return_value.exclude.return_value.first.return_value = None

        with (
            patch("payment_integration.services.PurchaseOrder.objects", mock_queryset),
            patch.object(service.coin_service, "add_coins") as mock_add_coins,
        ):

            mock_add_coins.return_value = (
                1500,
                Mock(),
            )  # new_balance, coin_transaction

            result = service.verify_and_complete_purchase(
                order_id=order_id,
                store_transaction_id="store_tx_123",
                revenuecat_transaction_id="rc_tx_456",
            )

            assert result["success"] is True
            assert result["order_id"] == str(order_id)
            assert result["coins_granted"] == 100
            assert result["new_balance"] == 1500
            assert result["store_transaction_id"] == "store_tx_123"
            assert result["revenuecat_transaction_id"] == "rc_tx_456"

            # Verify coins were added
            mock_add_coins.assert_called_once_with(
                user=mock_order.user,
                amount=100,
                transaction_type="purchased",
                description="Purchase: 100 Coins Pack",
                package=mock_order.package,
                revenuecat_transaction_id="rc_tx_456",
            )

            # Verify transaction IDs were stored
            assert mock_order.store_transaction_id == "store_tx_123"
            assert mock_order.revenuecat_transaction_id == "rc_tx_456"

            # Verify order was marked as completed
            mock_order.mark_completed.assert_called_once()

    def test_verify_purchase_order_not_found(self):
        """Test handling of non-existent order"""
        service = PaymentService()

        mock_queryset = Mock()
        mock_queryset.select_for_update.return_value.get.side_effect = Exception(
            "DoesNotExist"
        )

        with patch("payment_integration.services.PurchaseOrder.objects", mock_queryset):
            with patch(
                "payment_integration.services.PurchaseOrder.DoesNotExist", Exception
            ):
                result = service.verify_and_complete_purchase(
                    order_id=uuid.uuid4(),
                    store_transaction_id="store_tx_123",
                    revenuecat_transaction_id="rc_tx_456",
                )

        assert result["success"] is False
        assert "not found" in result["error"].lower()

    def test_verify_purchase_missing_store_transaction_id(self):
        """Test validation of missing store transaction ID"""
        service = PaymentService()

        order_id = uuid.uuid4()
        mock_order = Mock()
        mock_order.id = order_id
        mock_order.status = "pending"

        mock_queryset = Mock()
        mock_queryset.select_for_update.return_value.get.return_value = mock_order

        with patch("payment_integration.services.PurchaseOrder.objects", mock_queryset):
            result = service.verify_and_complete_purchase(
                order_id=order_id,
                store_transaction_id=None,  # Missing
                revenuecat_transaction_id="rc_tx_456",
            )

        assert result["success"] is False
        assert "store transaction identifier" in result["error"].lower()

    def test_verify_purchase_missing_revenuecat_transaction_id(self):
        """Test validation of missing RevenueCat transaction ID"""
        service = PaymentService()

        order_id = uuid.uuid4()
        mock_order = Mock()
        mock_order.id = order_id
        mock_order.status = "pending"

        mock_queryset = Mock()
        mock_queryset.select_for_update.return_value.get.return_value = mock_order

        with patch("payment_integration.services.PurchaseOrder.objects", mock_queryset):
            result = service.verify_and_complete_purchase(
                order_id=order_id,
                store_transaction_id="store_tx_123",
                revenuecat_transaction_id=None,  # Missing
            )

        assert result["success"] is False
        assert "revenuecat transaction identifier" in result["error"].lower()

    def test_verify_purchase_duplicate_prevention(self):
        """Test prevention of duplicate coin grants for same store transaction"""
        service = PaymentService()

        order_id = uuid.uuid4()
        mock_order = Mock()
        mock_order.id = order_id
        mock_order.status = "pending"

        # Mock existing completed order with same store transaction ID
        mock_existing_order = Mock()
        mock_existing_order.id = uuid.uuid4()
        mock_existing_order.status = "completed"

        mock_queryset = Mock()
        mock_queryset.select_for_update.return_value.get.return_value = mock_order

        # Mock filter chain for duplicate check
        mock_filter = Mock()
        mock_exclude = Mock()
        mock_filter.return_value = mock_exclude
        mock_exclude.exclude.return_value.first.return_value = mock_existing_order
        mock_queryset.filter = mock_filter

        with patch("payment_integration.services.PurchaseOrder.objects", mock_queryset):
            result = service.verify_and_complete_purchase(
                order_id=order_id,
                store_transaction_id="duplicate_tx_123",
                revenuecat_transaction_id="rc_tx_456",
            )

        assert result["success"] is False
        assert "already been processed" in result["error"]

    def test_verify_purchase_coin_granting_failure(self):
        """Test handling of coin service failure"""
        service = PaymentService()

        order_id = uuid.uuid4()

        mock_package = Mock()
        mock_package.name = "100 Coins Pack"

        mock_order = Mock()
        mock_order.id = order_id
        mock_order.status = "pending"
        mock_order.coins_to_grant = 100
        mock_order.package = mock_package
        mock_order.user = Mock(email="user@example.com")

        mock_queryset = Mock()
        mock_queryset.select_for_update.return_value.get.return_value = mock_order
        mock_queryset.filter.return_value.exclude.return_value.first.return_value = None

        with (
            patch("payment_integration.services.PurchaseOrder.objects", mock_queryset),
            patch.object(service.coin_service, "add_coins") as mock_add_coins,
        ):

            mock_add_coins.side_effect = Exception("Database error")

            result = service.verify_and_complete_purchase(
                order_id=order_id,
                store_transaction_id="store_tx_123",
                revenuecat_transaction_id="rc_tx_456",
            )

        assert result["success"] is False
        assert "failed to grant coins" in result["error"].lower()

        # Verify order was marked as failed
        mock_order.mark_failed.assert_called_once()

    def test_verify_purchase_empty_store_transaction_id(self):
        """Test validation of empty string store transaction ID"""
        service = PaymentService()

        order_id = uuid.uuid4()
        mock_order = Mock()
        mock_order.id = order_id
        mock_order.status = "pending"

        mock_queryset = Mock()
        mock_queryset.select_for_update.return_value.get.return_value = mock_order

        with patch("payment_integration.services.PurchaseOrder.objects", mock_queryset):
            result = service.verify_and_complete_purchase(
                order_id=order_id,
                store_transaction_id="",  # Empty string
                revenuecat_transaction_id="rc_tx_456",
            )

        assert result["success"] is False
        assert "store transaction identifier" in result["error"].lower()


@pytest.mark.django_db
class TestProcessRefund:
    """Test PaymentService.process_refund() method"""

    def test_process_refund_full_amount(self):
        """Test full refund processing"""
        service = PaymentService()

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
        service = PaymentService()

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
        service = PaymentService()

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
        service = PaymentService()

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
        service = PaymentService()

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
        service = PaymentService()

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
class TestExtractTransactionId:
    """Test PaymentService._extract_transaction_id() method"""

    def test_extract_transaction_id_success(self):
        """Test extracting transaction ID from verification result"""
        service = PaymentService()

        verification_result = {
            "subscriber": {
                "non_subscriptions": {
                    "com.app.coins.100": [
                        {
                            "store_transaction_id": "1000000123456789",
                            "purchase_date": "2026-01-01T10:00:00Z",
                        },
                        {
                            "store_transaction_id": "1000000987654321",
                            "purchase_date": "2026-01-10T15:30:00Z",
                        },
                    ]
                }
            }
        }

        result = service._extract_transaction_id(verification_result)

        # Should return the most recent transaction
        assert result == "1000000987654321"

    def test_extract_transaction_id_multiple_products(self):
        """Test extracting from multiple product transactions"""
        service = PaymentService()

        verification_result = {
            "subscriber": {
                "non_subscriptions": {
                    "com.app.coins.100": [
                        {
                            "store_transaction_id": "tx_old",
                            "purchase_date": "2026-01-01T10:00:00Z",
                        }
                    ],
                    "com.app.coins.500": [
                        {
                            "store_transaction_id": "tx_newest",
                            "purchase_date": "2026-01-15T12:00:00Z",
                        }
                    ],
                }
            }
        }

        result = service._extract_transaction_id(verification_result)

        # Should return the newest across all products
        assert result == "tx_newest"

    def test_extract_transaction_id_no_subscriber(self):
        """Test handling of missing subscriber data"""
        service = PaymentService()

        verification_result = {}

        result = service._extract_transaction_id(verification_result)

        assert result is None

    def test_extract_transaction_id_no_non_subscriptions(self):
        """Test handling of missing non_subscriptions"""
        service = PaymentService()

        verification_result = {"subscriber": {}}

        result = service._extract_transaction_id(verification_result)

        assert result is None

    def test_extract_transaction_id_empty_transactions(self):
        """Test handling of empty transaction list"""
        service = PaymentService()

        verification_result = {
            "subscriber": {"non_subscriptions": {"com.app.coins.100": []}}
        }

        result = service._extract_transaction_id(verification_result)

        assert result is None

    def test_extract_transaction_id_missing_purchase_date(self):
        """Test handling of transactions without purchase_date"""
        service = PaymentService()

        verification_result = {
            "subscriber": {
                "non_subscriptions": {
                    "com.app.coins.100": [
                        {
                            "store_transaction_id": "tx_no_date"
                            # Missing purchase_date
                        }
                    ]
                }
            }
        }

        result = service._extract_transaction_id(verification_result)

        # Should still return the transaction ID
        assert result == "tx_no_date"


@pytest.mark.django_db
class TestGetPurchaseHistory:
    """Test PaymentService.get_purchase_history() method"""

    def test_get_purchase_history_success(self):
        """Test retrieving purchase history"""
        service = PaymentService()

        mock_user = Mock()

        # Create mock orders
        order1 = Mock()
        order1.id = uuid.uuid4()
        order1.package.name = "100 Coins Pack"
        order1.amount = Decimal("99.99")
        order1.currency = "USD"
        order1.coins_to_grant = 100
        order1.status = "completed"
        order1.created_at = datetime(2026, 1, 1, 10, 0, 0, tzinfo=dt_timezone.utc)
        order1.completed_at = datetime(2026, 1, 1, 10, 5, 0, tzinfo=dt_timezone.utc)

        order2 = Mock()
        order2.id = uuid.uuid4()
        order2.package.name = "500 Coins Pack"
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
        service = PaymentService()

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
        service = PaymentService()

        mock_user = Mock()

        # Create 15 mock orders
        mock_orders = []
        for i in range(15):
            order = Mock()
            order.id = uuid.uuid4()
            order.package.name = f"Pack {i}"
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
        service = PaymentService()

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


class TestPaymentServiceInitialization:
    """Test PaymentService initialization"""

    def test_service_initialization(self):
        """Test that service initializes with dependencies"""
        with (
            patch("payment_integration.services.RevenueCatService"),
            patch("payment_integration.services.CoinAccountService"),
        ):

            service = PaymentService()

            # Verify dependencies were initialized
            assert service.revenuecat is not None
            assert service.coin_service is not None
