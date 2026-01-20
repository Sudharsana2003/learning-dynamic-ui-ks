"""
Coin management API endpoint tests to improve coverage
"""

from decimal import Decimal

from rest_framework import status
from rest_framework.test import APIClient

from django.contrib.auth import get_user_model
from django.test import TestCase

from coin_management.models import CoinTransaction, UserCoin
from payment_integration.models import CoinPackage

User = get_user_model()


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
        self.coin_account = UserCoin.objects.create(user=self.user, balance=100)
        self.client.force_authenticate(user=self.user)

    def test_get_coin_transactions_success(self):
        """Test getting coin transactions"""
        # Create test transactions
        CoinTransaction.objects.create(
            user=self.user,
            transaction_type="credit",
            amount=50,
            balance_after=100,
            description="Test credit",
        )
        CoinTransaction.objects.create(
            user=self.user,
            transaction_type="debit",
            amount=10,
            balance_after=90,
            description="Test debit",
        )

        response = self.client.get("/coin/transactions/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("data", response.data)
        self.assertEqual(len(response.data["data"]), 2)

    def test_get_coin_transactions_unauthenticated(self):
        """Test getting transactions without authentication"""
        self.client.force_authenticate(user=None)
        response = self.client.get("/coin/transactions/")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_get_coin_transactions_empty(self):
        """Test getting transactions when none exist"""
        response = self.client.get("/coin/transactions/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["data"]), 0)

    def test_get_coin_balance(self):
        """Test getting coin balance"""
        response = self.client.get("/coin/balance/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("balance", response.data)
        self.assertEqual(response.data["balance"], 100)

    def test_get_coin_balance_no_account(self):
        """Test getting balance when account doesn't exist"""
        user2 = User.objects.create_user(
            username="testuser2",
            email="test2@example.com",
            phone_number="+1234567891",
            password="testpass123",
        )
        self.client.force_authenticate(user=user2)
        response = self.client.get("/coin/balance/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["balance"], 0)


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

    def test_get_coin_packages_success(self):
        """Test getting active coin packages"""
        CoinPackage.objects.create(
            name="Package 1",
            coins=100,
            price=Decimal("4.99"),
            currency="USD",
            revenuecat_product_id="package_1",
            is_active=True,
        )
        CoinPackage.objects.create(
            name="Package 2",
            coins=500,
            price=Decimal("19.99"),
            currency="USD",
            revenuecat_product_id="package_2",
            is_active=True,
        )
        # Inactive package should not appear
        CoinPackage.objects.create(
            name="Package 3",
            coins=1000,
            price=Decimal("39.99"),
            currency="USD",
            revenuecat_product_id="package_3",
            is_active=False,
        )

        response = self.client.get("/payment/coin-packages/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 2)

    def test_get_coin_packages_empty(self):
        """Test getting packages when none exist"""
        response = self.client.get("/payment/coin-packages/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 0)
