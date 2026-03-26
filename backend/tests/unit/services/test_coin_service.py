"""
Unit tests for coin management services
"""

from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase

from coin_management.models import CoinTransaction, UserCoin
from coin_management.services import CoinAccountService

User = get_user_model()


class CoinAccountServiceTestCase(TestCase):
    """Test CoinAccountService methods"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        """Set up test data"""
        mock_create_user.return_value = True
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.service = CoinAccountService()
        # User creation auto-creates UserCoin via signal with welcome bonus
        self.account = UserCoin.objects.get(user=self.user)
        # Reset balance for clean tests
        self.account.balance = 0
        self.account.save()

    def test_get_or_create_account_existing(self):
        """Test getting existing coin account"""
        self.account.balance = 50
        self.account.save()

        account, created = self.service.get_or_create_account(self.user)
        self.assertFalse(created)
        self.assertEqual(account.id, self.account.id)
        self.assertEqual(account.balance, 50)

    def test_add_coins_success(self):
        """Test adding coins to account"""
        self.account.balance = 10
        self.account.save()

        new_balance, transaction = self.service.add_coins(
            self.user, 50, transaction_type="bonus", description="Test bonus"
        )

        self.account.refresh_from_db()
        self.assertEqual(self.account.balance, 60)
        self.assertEqual(new_balance, 60)

        # Verify transaction was created
        self.assertIsNotNone(transaction)
        self.assertEqual(transaction.amount, 50)
        self.assertEqual(transaction.transaction_type, "bonus")

    def test_spend_coins_success(self):
        """Test spending coins from account"""
        self.account.balance = 100
        self.account.save()

        new_balance, transaction = self.service.spend_coins(
            self.user, 30, description="Test spend"
        )

        self.account.refresh_from_db()
        self.assertEqual(self.account.balance, 70)
        self.assertEqual(new_balance, 70)

        # Verify transaction was created
        self.assertIsNotNone(transaction)
        self.assertEqual(transaction.amount, -30)  # Negative for spend
        self.assertEqual(transaction.transaction_type, "spent")

    def test_spend_coins_insufficient_balance(self):
        """Test spending more coins than available"""
        self.account.balance = 10
        self.account.save()

        with self.assertRaises(ValueError):
            self.service.spend_coins(self.user, 50, description="Test spend")

    def test_get_balance(self):
        """Test getting account balance"""
        self.account.balance = 75
        self.account.save()

        balance = self.service.get_balance(self.user)
        self.assertEqual(balance, 75)

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def test_get_balance_new_user(self, mock_create_user):
        """Test getting balance for new user (auto-created account with welcome bonus)"""
        mock_create_user.return_value = True
        new_user = User.objects.create_user(
            username="newuser",
            email="new@example.com",
            phone_number="+1234567891",
            password="testpass123",
        )
        # New users get welcome bonus of 10 coins
        balance = self.service.get_balance(new_user)
        self.assertEqual(balance, 10)  # Welcome bonus

    def test_get_transaction_history(self):
        """Test getting transaction history"""
        # Create multiple transactions with correct types
        CoinTransaction.objects.create(
            user=self.user,
            transaction_type="bonus",
            amount=50,
            description="Bonus 1",
        )
        CoinTransaction.objects.create(
            user=self.user,
            transaction_type="spent",
            amount=-20,
            description="Spent 1",
        )
        CoinTransaction.objects.create(
            user=self.user,
            transaction_type="purchased",
            amount=70,
            description="Purchase 1",
        )

        transactions = self.service.get_transaction_history(self.user)
        # Plus the welcome bonus transaction from setUp
        self.assertGreaterEqual(len(transactions), 3)

    def test_has_sufficient_coins_true(self):
        """Test checking sufficient balance - true case"""
        self.account.balance = 100
        self.account.save()

        has_balance = self.service.has_sufficient_coins(self.user, 50)
        self.assertTrue(has_balance)

    def test_has_sufficient_coins_false(self):
        """Test checking sufficient balance - false case"""
        self.account.balance = 10
        self.account.save()

        has_balance = self.service.has_sufficient_coins(self.user, 50)
        self.assertFalse(has_balance)

    def test_has_sufficient_coins_exact(self):
        """Test checking sufficient balance - exact amount"""
        self.account.balance = 50
        self.account.save()

        has_balance = self.service.has_sufficient_coins(self.user, 50)
        self.assertTrue(has_balance)

    def test_add_coins_with_package(self):
        """Test adding coins with package reference"""
        from payment_integration.models import CoinProductConfig, StoreProduct

        product = StoreProduct.objects.create(
            product_id="test_package",
            product_type="coin_package",
            name="Test Package",
            price=9.99,
            currency="USD",
            revenuecat_product_id="test_package",
            is_active=True,
        )
        CoinProductConfig.objects.create(
            store_product=product,
            coins=100,
            bonus_coins=0,
        )

        new_balance, transaction = self.service.add_coins(
            self.user,
            100,
            transaction_type="purchased",
            description="Test purchase",
            package=product,
        )

        self.assertEqual(new_balance, 100)
        self.assertEqual(transaction.package, product)
        self.assertEqual(transaction.transaction_type, "purchased")

    def test_spend_coins_with_episode(self):
        """Test spending coins with episode reference"""
        from contents.models import Episode, Genre, Show

        genre = Genre.objects.create(name="Drama")
        show = Show.objects.create(title="Test Show", genre=genre)
        episode = Episode.objects.create(
            show=show,
            title="Episode 1",
            episode_number=1,
            coin_cost=50,
        )

        self.account.balance = 100
        self.account.save()

        new_balance, transaction = self.service.spend_coins(
            self.user, 50, description="Unlock episode", episode=episode
        )

        self.assertEqual(new_balance, 50)
        self.assertEqual(transaction.episode, episode)
        self.assertEqual(transaction.transaction_type, "spent")
