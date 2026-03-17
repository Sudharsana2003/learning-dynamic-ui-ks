from unittest.mock import patch

from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from django.contrib.auth import get_user_model
from django.test import TestCase

from coin_management.services import CoinAccountService
from payment_integration.models import CoinPackage, PurchaseOrder
from payment_integration.services import PaymentService

User = get_user_model()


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
        self.package = CoinPackage.objects.create(
            name="Test Package",
            coins=100,
            price=9.99,
            currency="USD",
            revenuecat_product_id="test_package_100",
            is_active=True,
        )

    @patch("payment_integration.views.is_feature_enabled", return_value=True)
    def test_coin_packages_list(self, mock_feature):
        """Test getting list of coin packages"""
        url = "/api/payments/packages/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["packages"]), 1)
        self.assertEqual(response.data["packages"][0]["name"], "Test Package")

    @patch("payment_integration.views.is_feature_enabled", return_value=True)
    def test_create_purchase_order_authenticated(self, mock_feature):
        """Test creating purchase order with authentication"""
        self.client.force_authenticate(user=self.user)

        url = "/api/payments/orders/create/"
        data = {"package_id": self.package.id, "platform": "ios"}
        response = self.client.post(url, data)

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("id", response.data)

        # Verify order was created in database
        order = PurchaseOrder.objects.get(id=response.data["id"])
        self.assertEqual(order.user, self.user)
        self.assertEqual(order.package, self.package)
        self.assertEqual(order.status, "pending")

    def test_create_purchase_order_unauthenticated(self):
        """Test creating purchase order without authentication fails"""
        url = "/api/payments/orders/create/"
        data = {"package_id": self.package.id, "platform": "ios"}
        response = self.client.post(url, data)

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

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


class PaymentModelsTestCase(TestCase):
    """Test cases for payment models"""

    def setUp(self):
        """Set up test data"""
        self.user = User.objects.create_user(
            username="testuser2", email="test@example.com", password="testpass123"
        )

        self.package = CoinPackage.objects.create(
            name="Test Package",
            coins=100,
            price=9.99,
            currency="USD",
            revenuecat_product_id="test_package_100",
            is_active=True,
        )

    def test_purchase_order_creation(self):
        """Test purchase order model creation"""
        order = PurchaseOrder.objects.create(
            user=self.user,
            package=self.package,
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


class PaymentServiceTest(TestCase):
    """Test Payment Service functionality with coin integration"""

    def setUp(self):
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", password="testpass123"
        )

        self.package = CoinPackage.objects.create(
            name="Test Package",
            coins=100,
            price=9.99,
            currency="USD",
            revenuecat_product_id="test_package_100",
            is_active=True,
        )

        self.payment_service = PaymentService()
        self.coin_service = CoinAccountService()

    def test_complete_purchase_success(self):
        """Test successful purchase completion with coin addition"""
        # Create a purchase order
        order = PurchaseOrder.objects.create(
            user=self.user,
            package=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.package.total_coins,
            platform="ios",
            status="pending",
        )

        # Call with the new API signature (store_transaction_id, revenuecat_transaction_id)
        result = self.payment_service.verify_and_complete_purchase(
            order_id=str(order.id),
            store_transaction_id="store_tx_123",
            revenuecat_transaction_id="rc_tx_456",
        )

        self.assertTrue(result["success"])
        self.assertEqual(result["store_transaction_id"], "store_tx_123")
        self.assertEqual(result["revenuecat_transaction_id"], "rc_tx_456")

        # Check order status updated
        order.refresh_from_db()
        self.assertEqual(order.status, "completed")
        self.assertEqual(order.store_transaction_id, "store_tx_123")
        self.assertEqual(order.revenuecat_transaction_id, "rc_tx_456")

        # Check coins added to user account (welcome bonus 10 + purchased 100)
        balance = self.coin_service.get_balance(self.user)
        self.assertGreaterEqual(balance, 100)

    def test_complete_purchase_missing_transaction_ids(self):
        """Test purchase completion with missing transaction IDs"""
        order = PurchaseOrder.objects.create(
            user=self.user,
            package=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.package.total_coins,
            platform="ios",
            status="pending",
        )

        # Missing store_transaction_id
        result = self.payment_service.verify_and_complete_purchase(
            order_id=str(order.id),
            store_transaction_id=None,
            revenuecat_transaction_id="rc_tx_456",
        )

        self.assertFalse(result["success"])
        self.assertIn("Store transaction identifier is required", result["error"])

        # Missing revenuecat_transaction_id
        result = self.payment_service.verify_and_complete_purchase(
            order_id=str(order.id),
            store_transaction_id="store_tx_123",
            revenuecat_transaction_id=None,
        )

        self.assertFalse(result["success"])
        self.assertIn("RevenueCat transaction identifier is required", result["error"])

    def test_complete_purchase_duplicate_transaction(self):
        """Test that duplicate transactions are rejected"""
        # Create and complete first order
        order1 = PurchaseOrder.objects.create(
            user=self.user,
            package=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.package.total_coins,
            platform="ios",
            status="pending",
        )

        result1 = self.payment_service.verify_and_complete_purchase(
            order_id=str(order1.id),
            store_transaction_id="same_store_tx",
            revenuecat_transaction_id="rc_tx_1",
        )
        self.assertTrue(result1["success"])

        # Create second order and try to use same store transaction ID
        order2 = PurchaseOrder.objects.create(
            user=self.user,
            package=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.package.total_coins,
            platform="ios",
            status="pending",
        )

        result2 = self.payment_service.verify_and_complete_purchase(
            order_id=str(order2.id),
            store_transaction_id="same_store_tx",
            revenuecat_transaction_id="rc_tx_2",
        )

        self.assertFalse(result2["success"])
        self.assertIn("already been processed", result2["error"])

    def test_create_purchase_order(self):
        """Test creating a purchase order"""
        order = self.payment_service.create_purchase_order(
            user=self.user, package=self.package, platform="ios"
        )

        self.assertIsInstance(order, PurchaseOrder)
        self.assertEqual(order.user, self.user)
        self.assertEqual(order.package, self.package)
        self.assertEqual(order.status, "pending")

    def test_get_purchase_history(self):
        """Test getting user purchase history"""
        # Create completed orders
        PurchaseOrder.objects.create(
            user=self.user,
            package=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.package.total_coins,
            platform="ios",
            status="completed",
        )

        PurchaseOrder.objects.create(
            user=self.user,
            package=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.package.total_coins,
            platform="ios",
            status="failed",
        )

        history = self.payment_service.get_purchase_history(self.user)

        self.assertEqual(len(history), 2)


class CoinPackageAPITest(APITestCase):
    """Test Coin Package API endpoints"""

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", password="testpass123"
        )

        self.package = CoinPackage.objects.create(
            name="Test Package",
            coins=100,
            price=9.99,
            currency="USD",
            revenuecat_product_id="test_package_100",
            is_active=True,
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
    def test_create_purchase_order_authenticated(self, mock_feature):
        """Test creating purchase order with authentication"""
        self.client.force_authenticate(user=self.user)

        response = self.client.post(
            "/api/payments/orders/create/", {"package_id": self.package.id}
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        data = response.json()

        self.assertIn("id", data)
        self.assertEqual(data["package"], self.package.id)
        self.assertEqual(data["status"], "pending")

    def test_create_purchase_order_unauthenticated(self):
        """Test creating purchase order without authentication"""
        response = self.client.post(
            "/api/payments/orders/create/", {"package_id": self.package.id}
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    @patch("payment_integration.views.is_feature_enabled", return_value=True)
    @patch(
        "payment_integration.services.PaymentService."
        "find_or_create_and_complete_purchase"
    )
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
            "/api/payments/orders/verify/",
            {
                "platform_store_id": "test_package_100",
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
            package=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.package.total_coins,
            platform="ios",
            status="completed",
        )

        response = self.client.get("/api/payments/history/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]["order_id"], str(order.id))
        self.assertEqual(data[0]["status"], "completed")
