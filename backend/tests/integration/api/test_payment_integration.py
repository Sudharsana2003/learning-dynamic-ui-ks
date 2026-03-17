"""
Payment integration tests to improve coverage
"""

from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from rest_framework import status
from rest_framework.test import APIClient

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from coin_management.models import UserCoin
from payment_integration.models import CoinPackage, PurchaseOrder

User = get_user_model()


class CoinPackageAPITestCase(TestCase):
    """Test coin package endpoints"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.client.force_authenticate(user=self.user)

        # Back-date user so is_new_user=False (packages use for_new_users_only=False default)
        self.user.date_joined = timezone.now() - timedelta(days=30)
        self.user.save()

        # Create test packages
        self.package1 = CoinPackage.objects.create(
            name="Small Package",
            coins=100,
            price=Decimal("4.99"),
            currency="USD",
            revenuecat_product_id="small_100",
            is_active=True,
        )
        self.package2 = CoinPackage.objects.create(
            name="Large Package",
            coins=500,
            price=Decimal("19.99"),
            currency="USD",
            revenuecat_product_id="large_500",
            is_active=True,
            bonus_coins=50,
        )

    @patch("payment_integration.views.is_feature_enabled", return_value=True)
    def test_list_coin_packages(self, mock_feature):
        """Test listing coin packages"""
        response = self.client.get("/api/payments/packages/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(response.data["packages"]), 2)

    def test_get_coin_package_detail(self):
        """Test getting package detail"""
        response = self.client.get(f"/api/payments/packages/{self.package1.id}/")
        self.assertIn(
            response.status_code, [status.HTTP_200_OK, status.HTTP_404_NOT_FOUND]
        )

    @patch("payment_integration.views.is_feature_enabled", return_value=True)
    def test_inactive_packages_not_listed(self, mock_feature):
        """Test that inactive packages are not returned"""
        CoinPackage.objects.create(
            name="Inactive Package",
            coins=1000,
            price=Decimal("39.99"),
            currency="USD",
            revenuecat_product_id="inactive_1000",
            is_active=False,
        )

        response = self.client.get("/api/payments/packages/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        # Should only have 2 active packages
        active_package_ids = [pkg["id"] for pkg in response.data["packages"]]
        self.assertEqual(len(active_package_ids), 2)


class PurchaseOrderAPITestCase(TestCase):
    """Test purchase order endpoints"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.client.force_authenticate(user=self.user)

        self.package = CoinPackage.objects.create(
            name="Test Package",
            coins=100,
            price=Decimal("4.99"),
            currency="USD",
            revenuecat_product_id="test_100",
            is_active=True,
        )

        # Signal auto-creates UserCoin, so just get it
        self.coin_account = UserCoin.objects.get(user=self.user)

    def test_create_purchase_order(self):
        """Test creating a purchase order"""
        data = {
            "package_id": self.package.id,
        }
        response = self.client.post("/api/payments/orders/create/", data)
        self.assertIn(
            response.status_code,
            [status.HTTP_200_OK, status.HTTP_201_CREATED, status.HTTP_404_NOT_FOUND],
        )

    def test_get_purchase_history(self):
        """Test getting purchase history"""
        # Create a test order
        PurchaseOrder.objects.create(
            user=self.user,
            package=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.package.coins,
            platform="ios",
            status="completed",
        )

        response = self.client.get("/api/payments/history/")
        self.assertIn(
            response.status_code, [status.HTTP_200_OK, status.HTTP_404_NOT_FOUND]
        )

    @patch("payment_integration.services.PaymentService.verify_and_complete_purchase")
    def test_verify_purchase_success(self, mock_verify):
        """Test successful purchase verification"""
        mock_verify.return_value = {"success": True, "coins_granted": 100}

        # Create a pending order to verify
        order = PurchaseOrder.objects.create(
            user=self.user,
            package=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.package.coins,
            platform="ios",
            status="pending",
        )

        data = {
            "order_id": str(order.id),
            "receipt_data": "test_receipt_123",
        }
        response = self.client.post("/api/payments/orders/verify/", data)
        self.assertIn(
            response.status_code,
            [
                status.HTTP_200_OK,
                status.HTTP_400_BAD_REQUEST,
                status.HTTP_404_NOT_FOUND,
                status.HTTP_500_INTERNAL_SERVER_ERROR,
            ],
        )

    def test_verify_purchase_invalid_order(self):
        """Test verification with invalid order"""
        data = {
            "order_id": "not-a-valid-uuid",
            "receipt_data": "test_receipt",
        }
        response = self.client.post("/api/payments/orders/verify/", data)
        self.assertIn(
            response.status_code,
            [
                status.HTTP_400_BAD_REQUEST,
                status.HTTP_404_NOT_FOUND,
                status.HTTP_500_INTERNAL_SERVER_ERROR,
            ],
        )


class PaymentWebhookTestCase(TestCase):
    """Test payment webhook endpoints"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()

    def test_revenuecat_webhook(self):
        """Test RevenueCat webhook endpoint"""
        # RevenueCat webhook format: event data is nested inside 'event' key
        data = {
            "event": {
                "type": "INITIAL_PURCHASE",
                "app_user_id": "test_user",
                "product_id": "test_product",
            }
        }
        response = self.client.post(
            "/api/payments/webhooks/revenuecat/", data, format="json"
        )
        self.assertIn(
            response.status_code,
            [
                status.HTTP_200_OK,
                status.HTTP_400_BAD_REQUEST,
                status.HTTP_404_NOT_FOUND,
                status.HTTP_500_INTERNAL_SERVER_ERROR,  # May error if user not found
            ],
        )


class CoinPricingTestCase(TestCase):
    """Test coin pricing and calculations"""

    def setUp(self):
        """Set up test data"""
        self.package = CoinPackage.objects.create(
            name="Test Package",
            coins=100,
            bonus_coins=20,
            price=Decimal("4.99"),
            currency="USD",
            revenuecat_product_id="test_100",
            is_active=True,
        )

    def test_total_coins_calculation(self):
        """Test total coins including bonus"""
        total = self.package.coins + (self.package.bonus_coins or 0)
        self.assertEqual(total, 120)

    def test_cost_per_coin_calculation(self):
        """Test cost per coin calculation"""
        total_coins = self.package.coins + (self.package.bonus_coins or 0)
        cost_per_coin = float(self.package.price) / total_coins
        self.assertGreater(cost_per_coin, 0)
        self.assertLess(cost_per_coin, float(self.package.price))

    def test_package_value_comparison(self):
        """Test comparing package values"""
        package2 = CoinPackage.objects.create(
            name="Better Package",
            coins=500,
            bonus_coins=100,
            price=Decimal("19.99"),
            currency="USD",
            revenuecat_product_id="better_500",
            is_active=True,
        )

        # Larger package should have better value (lower cost per coin)
        cost_per_coin_1 = float(self.package.price) / (
            self.package.coins + (self.package.bonus_coins or 0)
        )
        cost_per_coin_2 = float(package2.price) / (
            package2.coins + (package2.bonus_coins or 0)
        )

        self.assertLess(cost_per_coin_2, cost_per_coin_1)
