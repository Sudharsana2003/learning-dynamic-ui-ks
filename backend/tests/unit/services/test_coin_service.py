"""
Unit tests for coin management services
"""

from django.contrib.auth import get_user_model
from django.test import TestCase

from coin_management.models import CoinTransaction, UserCoin
from coin_management.services import CoinAccountService

User = get_user_model()


class CoinAccountServiceTestCase(TestCase):
    """Test CoinAccountService methods"""

    def setUp(self):
        """Set up test data"""
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.service = CoinAccountService()

    def test_get_or_create_account_new(self):
        """Test creating a new coin account"""
        account = self.service.get_or_create_account(self.user)
        self.assertIsNotNone(account)
        self.assertEqual(account.user, self.user)
        self.assertEqual(account.balance, 0)

    def test_get_or_create_account_existing(self):
        """Test getting existing coin account"""
        existing_account = UserCoin.objects.create(user=self.user, balance=50)
        account = self.service.get_or_create_account(self.user)
        self.assertEqual(account.id, existing_account.id)
        self.assertEqual(account.balance, 50)

    def test_add_coins_success(self):
        """Test adding coins to account"""
        account = UserCoin.objects.create(user=self.user, balance=10)

        self.service.add_coins(self.user, 50, "Test credit")

        account.refresh_from_db()
        self.assertEqual(account.balance, 60)

        # Verify transaction was created
        transaction = CoinTransaction.objects.filter(
            user=self.user, transaction_type="credit"
        ).first()
        self.assertIsNotNone(transaction)
        self.assertEqual(transaction.amount, 50)

    def test_deduct_coins_success(self):
        """Test deducting coins from account"""
        account = UserCoin.objects.create(user=self.user, balance=100)

        self.service.deduct_coins(self.user, 30, "Test debit")

        account.refresh_from_db()
        self.assertEqual(account.balance, 70)

        # Verify transaction was created
        transaction = CoinTransaction.objects.filter(
            user=self.user, transaction_type="debit"
        ).first()
        self.assertIsNotNone(transaction)
        self.assertEqual(transaction.amount, 30)

    def test_deduct_coins_insufficient_balance(self):
        """Test deducting more coins than available"""
        UserCoin.objects.create(user=self.user, balance=10)

        with self.assertRaises(ValueError):
            self.service.deduct_coins(self.user, 50, "Test debit")

    def test_get_balance(self):
        """Test getting account balance"""
        UserCoin.objects.create(user=self.user, balance=75)
        balance = self.service.get_balance(self.user)
        self.assertEqual(balance, 75)

    def test_get_balance_no_account(self):
        """Test getting balance when no account exists"""
        balance = self.service.get_balance(self.user)
        self.assertEqual(balance, 0)

    def test_get_transaction_history(self):
        """Test getting transaction history"""

        # Create multiple transactions
        CoinTransaction.objects.create(
            user=self.user,
            transaction_type="credit",
            amount=50,
            balance_after=50,
            description="Credit 1",
        )
        CoinTransaction.objects.create(
            user=self.user,
            transaction_type="debit",
            amount=20,
            balance_after=30,
            description="Debit 1",
        )
        CoinTransaction.objects.create(
            user=self.user,
            transaction_type="credit",
            amount=70,
            balance_after=100,
            description="Credit 2",
        )

        transactions = self.service.get_transaction_history(self.user)
        self.assertEqual(transactions.count(), 3)

        # Should be ordered by most recent first
        first_transaction = transactions.first()
        self.assertEqual(first_transaction.description, "Credit 2")

    def test_has_sufficient_balance_true(self):
        """Test checking sufficient balance - true case"""
        UserCoin.objects.create(user=self.user, balance=100)
        has_balance = self.service.has_sufficient_balance(self.user, 50)
        self.assertTrue(has_balance)

    def test_has_sufficient_balance_false(self):
        """Test checking sufficient balance - false case"""
        UserCoin.objects.create(user=self.user, balance=10)
        has_balance = self.service.has_sufficient_balance(self.user, 50)
        self.assertFalse(has_balance)

    def test_has_sufficient_balance_exact(self):
        """Test checking sufficient balance - exact amount"""
        UserCoin.objects.create(user=self.user, balance=50)
        has_balance = self.service.has_sufficient_balance(self.user, 50)
        self.assertTrue(has_balance)
