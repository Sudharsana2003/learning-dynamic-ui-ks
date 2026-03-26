"""
Coin management API endpoint tests to improve coverage
"""

from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from rest_framework import status
from rest_framework.test import APIClient

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from coin_management.models import CoinTransaction, UserCoin
from payment_integration.models import CoinProductConfig, StoreProduct

User = get_user_model()


def _create_coin_product(
    name="Test Package",
    coins=100,
    bonus_coins=0,
    price=Decimal("4.99"),
    currency="USD",
    revenuecat_product_id="package_default",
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


class CoinTransactionAPITestCase(TestCase):
    """Test coin transaction API endpoints"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        # Signal auto-creates UserCoin, so just get it and update balance
        self.coin_account = UserCoin.objects.get(user=self.user)
        self.coin_account.balance = 100
        self.coin_account.save()
        self.client.force_authenticate(user=self.user)

    def test_get_coin_transactions_success(self):
        """Test getting coin transactions"""
        # Create test transactions (user already has welcome bonus transaction)
        CoinTransaction.objects.create(
            user=self.user,
            transaction_type="earned",
            amount=50,
            description="Test earned",
        )
        CoinTransaction.objects.create(
            user=self.user,
            transaction_type="spent",
            amount=-10,
            description="Test spent",
        )

        response = self.client.get("/api/coins/account/transactions/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # 2 new transactions + 1 welcome bonus = 3 total
        self.assertEqual(len(response.data), 3)

    def test_get_coin_transactions_unauthenticated(self):
        """Test getting transactions without authentication"""
        self.client.force_authenticate(user=None)
        response = self.client.get("/api/coins/account/transactions/")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_get_coin_transactions_initial(self):
        """Test getting transactions shows welcome bonus transaction"""
        # New users automatically get a welcome bonus transaction
        response = self.client.get("/api/coins/account/transactions/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # At least the welcome bonus transaction exists
        self.assertGreaterEqual(len(response.data), 1)

    def test_get_coin_balance(self):
        """Test getting coin balance"""
        response = self.client.get("/api/coins/account/balance/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("balance", response.data)
        self.assertEqual(response.data["balance"], 100)

    def test_get_coin_balance_new_user(self):
        """Test getting balance for new user (receives welcome bonus)"""
        user2 = User.objects.create_user(
            username="testuser2",
            email="test2@example.com",
            phone_number="+1234567891",
            password="testpass123",
        )
        self.client.force_authenticate(user=user2)
        response = self.client.get("/api/coins/account/balance/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # New users receive DEFAULT_COIN_GRANT_NEW_USER welcome bonus (default: 10)
        self.assertEqual(response.data["balance"], 10)


class CoinPackageAPITestCase(TestCase):
    """Test coin package API endpoints"""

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

    @patch("payment_integration.views.is_feature_enabled", return_value=True)
    def test_get_coin_packages_success(self, mock_feature):
        """Test getting active coin packages"""
        _create_coin_product(
            name="Package 1",
            coins=100,
            price=Decimal("4.99"),
            revenuecat_product_id="package_1",
            product_id="package_1",
        )
        _create_coin_product(
            name="Package 2",
            coins=500,
            price=Decimal("19.99"),
            revenuecat_product_id="package_2",
            product_id="package_2",
        )
        # Inactive package should not appear
        _create_coin_product(
            name="Package 3",
            coins=1000,
            price=Decimal("39.99"),
            revenuecat_product_id="package_3",
            product_id="package_3",
            is_active=False,
        )

        response = self.client.get("/api/payments/packages/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["packages"]), 2)

    def test_get_coin_packages_empty(self):
        """Test getting packages when none exist"""
        response = self.client.get("/api/payments/packages/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["packages"]), 0)
