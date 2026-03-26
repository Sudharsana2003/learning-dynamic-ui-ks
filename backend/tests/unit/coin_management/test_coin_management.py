from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import transaction as db_transaction
from django.test import TestCase, TransactionTestCase

from coin_management.models import CoinTransaction, UserCoin
from contents.models import Episode, Genre, Show
from payment_integration.models import CoinProductConfig, StoreProduct
from user_progress.models import UserEpisodeUnlock

User = get_user_model()


def _create_coin_product(
    name="Test Package",
    coins=100,
    bonus_coins=20,
    price=Decimal("199.00"),
    revenuecat_product_id="com.test.coins.package",
    product_id=None,
):
    """Helper to create a StoreProduct coin package with CoinProductConfig."""
    product = StoreProduct.objects.create(
        product_id=product_id or revenuecat_product_id,
        product_type="coin_package",
        name=name,
        price=price,
        currency="INR",
        revenuecat_product_id=revenuecat_product_id,
        platform_store_id=revenuecat_product_id,
        is_active=True,
    )
    config = CoinProductConfig.objects.create(
        store_product=product,
        coins=coins,
        bonus_coins=bonus_coins,
    )
    return product, config


class UserCoinModelTest(TestCase):
    """Test UserCoin model functionality"""

    def setUp(self):
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="+919876543210"
        )
        self.coin_account, created = UserCoin.objects.get_or_create(user=self.user)
        self.package, self.coin_config = _create_coin_product()

    def test_add_coins(self):
        """Test adding coins to user account"""
        # Reset to clean state
        self.coin_account.balance = 0
        self.coin_account.lifetime_earned = 0
        self.coin_account.lifetime_spent = 0
        self.coin_account.save()

        initial_balance = self.coin_account.balance

        self.coin_account.add_coins(
            amount=50, transaction_type="bonus", description="Test bonus"
        )

        self.coin_account.refresh_from_db()
        self.assertEqual(self.coin_account.balance, initial_balance + 50)
        self.assertEqual(self.coin_account.lifetime_earned, 50)

        # Check transaction was created
        transaction = CoinTransaction.objects.filter(user=self.user).first()
        self.assertIsNotNone(transaction)
        self.assertEqual(transaction.amount, 50)
        self.assertEqual(transaction.transaction_type, "bonus")

    def test_spend_coins_success(self):
        """Test spending coins successfully"""
        # Add coins first
        self.coin_account.add_coins(100, "bonus", "Initial coins")

        initial_balance = self.coin_account.balance
        self.coin_account.spend_coins(30, "Test spending")

        self.coin_account.refresh_from_db()
        self.assertEqual(self.coin_account.balance, initial_balance - 30)
        self.assertEqual(self.coin_account.lifetime_spent, 30)

        # Check transaction was created
        spend_transaction = CoinTransaction.objects.filter(
            user=self.user, transaction_type="spent"
        ).first()
        self.assertIsNotNone(spend_transaction)
        self.assertEqual(spend_transaction.amount, -30)

    def test_spend_coins_insufficient_balance(self):
        """Test spending more coins than available"""
        with self.assertRaises(ValueError) as context:
            self.coin_account.spend_coins(100, "Overspending")

        self.assertIn("Insufficient coin balance", str(context.exception))

    def test_purchase_coins_from_package(self):
        """Test purchasing coins from a package"""
        # Reset to clean state
        self.coin_account.balance = 0
        self.coin_account.lifetime_earned = 0
        self.coin_account.lifetime_spent = 0
        self.coin_account.save()

        self.coin_account.add_coins(
            amount=self.coin_config.total_coins,
            transaction_type="purchased",
            description=f"Purchased {self.package.name}",
            package=self.package,
        )

        self.coin_account.refresh_from_db()
        self.assertEqual(self.coin_account.balance, 120)  # 100 + 20 bonus

        # Check transaction includes package reference
        transaction = CoinTransaction.objects.filter(user=self.user).first()
        self.assertEqual(transaction.package, self.package)


class CoinTransactionModelTest(TestCase):
    """Test CoinTransaction model functionality"""

    def setUp(self):
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="+919876543210"
        )

    def test_transaction_ordering(self):
        """Test transactions are ordered by creation date (newest first)"""
        # Clear any existing transactions for this user
        CoinTransaction.objects.filter(user=self.user).delete()

        # Create multiple transactions
        for i in range(3):
            CoinTransaction.objects.create(
                user=self.user,
                amount=10 + i,
                transaction_type="bonus",
                description=f"Transaction {i}",
            )

        transactions = CoinTransaction.objects.filter(user=self.user)
        # Should be ordered by -created_at (newest first)
        amounts = [tx.amount for tx in transactions]
        self.assertEqual(amounts, [12, 11, 10])  # Newest to oldest


class EpisodeUnlockWithCoinsTest(TransactionTestCase):
    """Test episode unlocking with coins (requires transaction handling)"""

    def setUp(self):
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="+919876543210"
        )
        self.coin_account, created = UserCoin.objects.get_or_create(user=self.user)

        # Create test content
        self.genre = Genre.objects.create(name="Test Genre")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)
        self.episode = Episode.objects.create(
            show=self.show, title="Test Episode", episode_number=1, coin_cost=10
        )

        # Reset and set initial coins
        self.coin_account.balance = 0
        self.coin_account.lifetime_earned = 0
        self.coin_account.lifetime_spent = 0
        self.coin_account.save()
        self.coin_account.add_coins(50, "bonus", "Initial coins")

    def test_unlock_episode_with_coins(self):
        """Test unlocking an episode with coins"""
        with db_transaction.atomic():
            # Spend coins for episode
            self.coin_account.spend_coins(
                amount=self.episode.coin_cost,
                description=f"Unlocked episode: {self.episode.title}",
                episode=self.episode,
            )

            # Create unlock record
            UserEpisodeUnlock.objects.create(user=self.user, episode=self.episode)

        # Verify coin deduction
        self.coin_account.refresh_from_db()
        self.assertEqual(self.coin_account.balance, 40)  # 50 - 10

        # Verify episode is unlocked
        unlock = UserEpisodeUnlock.objects.filter(
            user=self.user, episode=self.episode
        ).first()
        self.assertIsNotNone(unlock)

        # Verify transaction was created
        transaction = CoinTransaction.objects.filter(
            user=self.user, episode=self.episode, transaction_type="spent"
        ).first()
        self.assertIsNotNone(transaction)
        self.assertEqual(transaction.amount, -10)


class CoinManagementIntegrationTest(TestCase):
    """Integration tests for complete coin management flows"""

    def setUp(self):
        self.user = User.objects.create_user(
            username="integrationuser",  # Different username for test isolation
            email="integration@example.com",
            phone_number="+919876543211",
        )
        # Ensure no coin account exists for this test
        UserCoin.objects.filter(user=self.user).delete()

        self.package, self.coin_config = _create_coin_product(
            name="Starter Pack",
            coins=55,
            bonus_coins=10,
            price=Decimal("99.00"),
            revenuecat_product_id="com.kadhaishorts.coins.starter",
            product_id="com.kadhaishorts.coins.starter",
        )

    def test_complete_purchase_flow(self):
        """Test complete flow: purchase -> receive coins -> spend coins"""
        # 1. User doesn't have coin account initially
        self.assertFalse(UserCoin.objects.filter(user=self.user).exists())

        # Clear any existing transactions for this user from other tests
        CoinTransaction.objects.filter(user=self.user).delete()

        # 2. Create coin account (simulates signal)
        coin_account = UserCoin.objects.create(user=self.user)

        # 3. Purchase coins
        coin_account.add_coins(
            amount=self.coin_config.total_coins,
            transaction_type="purchased",
            description=f"Purchased {self.package.name}",
            package=self.package,
        )

        # 4. Verify purchase
        coin_account.refresh_from_db()
        self.assertEqual(coin_account.balance, 65)  # 55 + 10 bonus
        self.assertEqual(coin_account.lifetime_earned, 65)

        # 5. Spend some coins
        coin_account.spend_coins(25, "Unlocked premium episode")

        # 6. Verify final state
        coin_account.refresh_from_db()
        self.assertEqual(coin_account.balance, 40)
        self.assertEqual(coin_account.lifetime_spent, 25)
        self.assertEqual(coin_account.lifetime_earned, 65)

        # 7. Verify transaction history
        transactions = CoinTransaction.objects.filter(user=self.user).order_by(
            "-created_at"
        )
        self.assertEqual(transactions.count(), 2)

        # Most recent should be spend transaction
        spend_tx = transactions[0]
        self.assertEqual(spend_tx.amount, -25)
        self.assertEqual(spend_tx.transaction_type, "spent")

        # Earlier should be purchase transaction
        purchase_tx = transactions[1]
        self.assertEqual(purchase_tx.amount, 65)
        self.assertEqual(purchase_tx.transaction_type, "purchased")
        self.assertEqual(purchase_tx.package, self.package)


class CoinManagementAPITest(TestCase):
    """Test API endpoints (if needed)"""

    def setUp(self):
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="+919876543210"
        )

    def test_coin_packages_creation(self):
        """Test coin packages can be created"""
        # Create test package (StoreProduct + CoinProductConfig)
        package, config = _create_coin_product(
            name="Test Package",
            coins=100,
            bonus_coins=20,
            price=Decimal("199.00"),
            revenuecat_product_id="com.test.coins.package.api",
            product_id="com.test.coins.package.api",
        )

        self.assertEqual(package.name, "Test Package")
        self.assertEqual(config.total_coins, 120)
        # Note: This test validates model creation
        # API endpoint tests require proper URL configuration
