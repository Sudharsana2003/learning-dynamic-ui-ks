from decimal import Decimal
from unittest.mock import patch

from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from django.contrib.auth import get_user_model
from django.test import TestCase

from coin_management.services import CoinAccountService
from payment_integration.models import CoinProductConfig, PurchaseOrder, StoreProduct
from payment_integration.services import UnifiedPurchaseService

User = get_user_model()


def _create_coin_product(
    name="Test Package",
    coins=100,
    bonus_coins=0,
    price=Decimal("9.99"),
    currency="USD",
    revenuecat_product_id="test_package_100",
    platform_store_id="",
    is_active=True,
    product_id=None,
):
    """Helper to create a StoreProduct coin package with CoinProductConfig."""
    product = StoreProduct.objects.create(
        product_id=product_id or revenuecat_product_id,
        product_type="coin_package",
        name=name,
        price=price,
        currency=currency,
        revenuecat_product_id=revenuecat_product_id,
        platform_store_id=platform_store_id or revenuecat_product_id,
        is_active=is_active,
    )
    config = CoinProductConfig.objects.create(
        store_product=product,
        coins=coins,
        bonus_coins=bonus_coins,
    )
    return product, config


class PaymentIntegrationTestCase(TestCase):
    """Test cases for payment integration functionality"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()

        # Create test user
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", password="testpass123"
        )

        # Create test coin package
        self.package, self.coin_config = _create_coin_product()

    @patch("payment_integration.views.is_feature_enabled", return_value=True)
    def test_coin_packages_list(self, mock_feature):
        """Test getting list of coin packages"""
        url = "/api/payments/packages/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["packages"]), 1)
        self.assertEqual(response.data["packages"][0]["name"], "Test Package")

    @patch("payment_integration.views.is_feature_enabled", return_value=True)
    def test_user_payment_dashboard(self, mock_feature):
        """Test user payment dashboard"""
        self.client.force_authenticate(user=self.user)

        url = "/api/payments/dashboard/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("user_id", response.data)
        self.assertIn("current_coins", response.data)
        self.assertIn("recent_orders", response.data)
        self.assertEqual(response.data["user_id"], self.user.id)
        self.assertGreaterEqual(response.data["current_coins"], 0)

    def test_create_purchase_order_unauthenticated(self):
        """Test creating purchase order without authentication fails"""
        # The old /orders/create/ endpoint has been removed.
        # Verify purchase goes through /verify/ which requires auth
        url = "/api/payments/verify/"
        data = {
            "platform_store_id": "test_package_100",
            "store_transaction_id": "tx",
            "platform": "ios",
        }
        response = self.client.post(url, data)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class PaymentModelsTestCase(TestCase):
    """Test cases for payment models"""

    def setUp(self):
        """Set up test data"""
        self.user = User.objects.create_user(
            username="testuser2", email="test@example.com", password="testpass123"
        )

        self.package, self.coin_config = _create_coin_product(
            product_id="test_package_100_models",
            revenuecat_product_id="test_package_100_models",
        )

    def test_purchase_order_creation(self):
        """Test purchase order model creation"""
        order = PurchaseOrder.objects.create(
            user=self.user,
            product=self.package,
            amount=9.99,
            currency="USD",
            coins_to_grant=100,
            platform="ios",
        )

        self.assertTrue(order.id)  # Should auto-generate
        self.assertEqual(order.status, "pending")  # Default status
        self.assertEqual(
            str(order), f"Order {order.id} - {self.user.username} - pending"
        )


class UnifiedPurchaseServiceTest(TestCase):
    """Test UnifiedPurchaseService functionality with coin integration"""

    def setUp(self):
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", password="testpass123"
        )

        self.package, self.coin_config = _create_coin_product(
            product_id="test_package_100_svc",
            revenuecat_product_id="test_package_100_svc",
            platform_store_id="test_package_100_svc",
        )

        self.service = UnifiedPurchaseService()
        self.coin_service = CoinAccountService()

    def test_complete_purchase_success(self):
        """Test successful purchase completion with coin addition via unified service"""
        result = self.service.complete_purchase(
            user=self.user,
            platform_store_id="test_package_100_svc",
            store_transaction_id="store_tx_123",
            platform="ios",
            revenuecat_transaction_id="rc_tx_456",
        )

        self.assertTrue(result["success"])
        self.assertIn("order_id", result)
        self.assertIn("coins_granted", result)

        # Check coins added to user account (welcome bonus 10 + purchased coins)
        balance = self.coin_service.get_balance(self.user)
        self.assertGreaterEqual(balance, self.coin_config.total_coins)

    def test_complete_purchase_idempotent(self):
        """Test that duplicate transactions are handled idempotently"""
        # First purchase
        result1 = self.service.complete_purchase(
            user=self.user,
            platform_store_id="test_package_100_svc",
            store_transaction_id="same_store_tx",
            platform="ios",
            revenuecat_transaction_id="rc_tx_1",
        )
        self.assertTrue(result1["success"])

        # Second purchase with same store_transaction_id should be idempotent
        result2 = self.service.complete_purchase(
            user=self.user,
            platform_store_id="test_package_100_svc",
            store_transaction_id="same_store_tx",
            platform="ios",
            revenuecat_transaction_id="rc_tx_2",
        )
        self.assertTrue(result2["success"])
        self.assertTrue(result2["already_completed"])

    def test_get_purchase_history(self):
        """Test getting user purchase history"""
        # Create completed orders
        PurchaseOrder.objects.create(
            user=self.user,
            product=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.coin_config.total_coins,
            platform="ios",
            status="completed",
        )

        PurchaseOrder.objects.create(
            user=self.user,
            product=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.coin_config.total_coins,
            platform="ios",
            status="failed",
        )

        history = self.service.get_purchase_history(self.user)

        self.assertEqual(len(history), 2)


class CoinPackageAPITest(APITestCase):
    """Test Coin Package API endpoints"""

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", password="testpass123"
        )

        self.package, self.coin_config = _create_coin_product(
            product_id="test_package_100_api",
            revenuecat_product_id="test_package_100_api",
            platform_store_id="test_package_100_api",
        )

    @patch("payment_integration.views.is_feature_enabled", return_value=True)
    def test_get_coin_packages(self, mock_feature):
        """Test getting available coin packages"""
        response = self.client.get("/api/payments/packages/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertEqual(len(data["packages"]), 1)
        self.assertEqual(data["packages"][0]["name"], "Test Package")
        self.assertEqual(data["packages"][0]["coins"], 100)
        self.assertEqual(data["packages"][0]["price"], "9.99")

    @patch("payment_integration.views.is_feature_enabled", return_value=True)
    @patch("payment_integration.services.UnifiedPurchaseService.complete_purchase")
    def test_verify_purchase_endpoint(self, mock_verify, mock_feature):
        """Test verifying purchase via API endpoint"""
        self.client.force_authenticate(user=self.user)

        mock_verify.return_value = {
            "success": True,
            "coins_granted": 100,
            "new_balance": 100,
            "already_completed": False,
        }

        response = self.client.post(
            "/api/payments/verify/",
            {
                "platform_store_id": "test_package_100_api",
                "store_transaction_id": "store_tx_123",
                "platform": "ios",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertTrue(data["success"])
        self.assertEqual(data["coins_granted"], 100)

    def test_get_purchase_history_authenticated(self):
        """Test getting purchase history with authentication"""
        self.client.force_authenticate(user=self.user)

        # Create a test order
        order = PurchaseOrder.objects.create(
            user=self.user,
            product=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.coin_config.total_coins,
            platform="ios",
            status="completed",
        )

        response = self.client.get("/api/payments/history/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]["order_id"], str(order.id))
        self.assertEqual(data[0]["status"], "completed")
