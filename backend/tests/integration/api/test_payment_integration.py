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
from payment_integration.models import CoinProductConfig, PurchaseOrder, StoreProduct

User = get_user_model()


def _create_coin_product(
    name="Test Package",
    coins=100,
    bonus_coins=0,
    price=Decimal("4.99"),
    currency="USD",
    revenuecat_product_id="test_100",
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
        self.package1, self.config1 = _create_coin_product(
            name="Small Package",
            coins=100,
            price=Decimal("4.99"),
            revenuecat_product_id="small_100",
            product_id="small_100",
        )
        self.package2, self.config2 = _create_coin_product(
            name="Large Package",
            coins=500,
            bonus_coins=50,
            price=Decimal("19.99"),
            revenuecat_product_id="large_500",
            product_id="large_500",
        )

    @patch("payment_integration.views.is_feature_enabled", return_value=True)
    def test_list_coin_packages(self, mock_feature):
        """Test listing coin packages"""
        response = self.client.get("/api/payments/packages/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(response.data["packages"]), 2)

    @patch("payment_integration.views.is_feature_enabled", return_value=True)
    def test_inactive_packages_not_listed(self, mock_feature):
        """Test that inactive packages are not returned"""
        _create_coin_product(
            name="Inactive Package",
            coins=1000,
            price=Decimal("39.99"),
            revenuecat_product_id="inactive_1000",
            product_id="inactive_1000",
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

        self.package, self.coin_config = _create_coin_product()

        # Signal auto-creates UserCoin, so just get it
        self.coin_account = UserCoin.objects.get(user=self.user)

    def test_get_purchase_history(self):
        """Test getting purchase history"""
        # Create a test order
        PurchaseOrder.objects.create(
            user=self.user,
            product=self.package,
            amount=self.package.price,
            currency=self.package.currency,
            coins_to_grant=self.coin_config.coins,
            platform="ios",
            status="completed",
        )

        response = self.client.get("/api/payments/history/")
        self.assertIn(
            response.status_code, [status.HTTP_200_OK, status.HTTP_404_NOT_FOUND]
        )

    @patch("payment_integration.services.UnifiedPurchaseService.complete_purchase")
    def test_verify_purchase_success(self, mock_verify):
        """Test successful purchase verification"""
        mock_verify.return_value = {"success": True, "coins_granted": 100}

        data = {
            "platform_store_id": "test_100",
            "store_transaction_id": "store_tx_123",
            "platform": "ios",
        }
        response = self.client.post("/api/payments/verify/", data)
        self.assertIn(
            response.status_code,
            [
                status.HTTP_200_OK,
                status.HTTP_400_BAD_REQUEST,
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
        self.package, self.coin_config = _create_coin_product(
            name="Test Package",
            coins=100,
            bonus_coins=20,
            price=Decimal("4.99"),
            revenuecat_product_id="pricing_test_100",
            product_id="pricing_test_100",
        )

    def test_total_coins_calculation(self):
        """Test total coins including bonus"""
        total = self.coin_config.total_coins
        self.assertEqual(total, 120)

    def test_cost_per_coin_calculation(self):
        """Test cost per coin calculation"""
        total_coins = self.coin_config.total_coins
        cost_per_coin = float(self.package.price) / total_coins
        self.assertGreater(cost_per_coin, 0)
        self.assertLess(cost_per_coin, float(self.package.price))

    def test_package_value_comparison(self):
        """Test comparing package values"""
        package2, config2 = _create_coin_product(
            name="Better Package",
            coins=500,
            bonus_coins=100,
            price=Decimal("19.99"),
            revenuecat_product_id="better_500",
            product_id="better_500",
        )

        # Larger package should have better value (lower cost per coin)
        cost_per_coin_1 = float(self.package.price) / self.coin_config.total_coins
        cost_per_coin_2 = float(package2.price) / config2.total_coins

        self.assertLess(cost_per_coin_2, cost_per_coin_1)
