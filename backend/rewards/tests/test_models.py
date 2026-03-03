"""
Unit tests for Rewards models.

Tests ReferralConfig singleton behavior and Referral model constraints.
"""

from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.test import TestCase
from django.utils import timezone

from coin_management.models import CoinTransaction
from rewards.models import Referral, ReferralConfig
from user_management.models import CustomUser


class ReferralConfigModelTests(TestCase):
    """Tests for ReferralConfig singleton model."""

    def test_get_config_creates_instance_if_not_exists(self):
        """Test that get_config creates a config instance if none exists."""
        # Ensure no config exists
        ReferralConfig.objects.all().delete()

        config = ReferralConfig.get_config()

        self.assertIsNotNone(config)
        self.assertEqual(config.max_referrals_per_user, 5)
        self.assertEqual(config.reward_amount, 50)

    def test_get_config_returns_existing_instance(self):
        """Test that get_config returns existing instance instead of creating new."""
        # Create a config with custom values
        existing_config = ReferralConfig.objects.create(
            max_referrals_per_user=10, reward_amount=100
        )

        config = ReferralConfig.get_config()

        self.assertEqual(config.id, existing_config.id)
        self.assertEqual(config.max_referrals_per_user, 10)
        self.assertEqual(config.reward_amount, 100)

    def test_save_creates_only_one_instance(self):
        """Test that save method ensures only one config instance exists."""
        ReferralConfig.objects.create(max_referrals_per_user=5, reward_amount=50)
        config2 = ReferralConfig(max_referrals_per_user=10, reward_amount=100)
        config2.save()

        # Should only have one config
        self.assertEqual(ReferralConfig.objects.count(), 1)

        # Latest config should have the new values
        config = ReferralConfig.get_config()
        self.assertEqual(config.max_referrals_per_user, 10)
        self.assertEqual(config.reward_amount, 100)

    def test_max_referrals_validation(self):
        """Test that max_referrals_per_user must be at least 1."""
        config = ReferralConfig(max_referrals_per_user=0, reward_amount=50)

        with self.assertRaises(ValidationError):
            config.full_clean()

    def test_reward_amount_validation(self):
        """Test that reward_amount must be at least 1."""
        config = ReferralConfig(max_referrals_per_user=5, reward_amount=0)

        with self.assertRaises(ValidationError):
            config.full_clean()

    def test_updated_by_tracking(self):
        """Test that updated_by tracks the admin who made changes."""
        admin_user = CustomUser.objects.create_user(
            phone_number="+919876543210", username="admin"
        )

        config = ReferralConfig.get_config()
        config.max_referrals_per_user = 10
        config.updated_by = admin_user
        config.save()

        config.refresh_from_db()
        self.assertEqual(config.updated_by, admin_user)


class ReferralModelTests(TestCase):
    """Tests for Referral model."""

    def setUp(self):
        """Create test users."""
        self.referrer = CustomUser.objects.create_user(
            phone_number="+919876543210", username="referrer", referral_code="ABC123"
        )
        self.referred = CustomUser.objects.create_user(
            phone_number="+919876543211", username="referred", referral_code="DEF456"
        )

    def test_create_referral(self):
        """Test creating a referral record."""
        referral = Referral.objects.create(
            referrer=self.referrer,
            referred=self.referred,
            referral_code="ABC123",
            status="pending",
        )

        self.assertEqual(referral.referrer, self.referrer)
        self.assertEqual(referral.referred, self.referred)
        self.assertEqual(referral.referral_code, "ABC123")
        self.assertEqual(referral.status, "pending")
        self.assertFalse(referral.reward_issued)
        self.assertEqual(referral.reward_amount, 0)

    def test_referral_status_choices(self):
        """Test that status field accepts valid choices."""
        valid_statuses = ["pending", "successful", "failed"]

        for status in valid_statuses:
            referral = Referral.objects.create(
                referrer=self.referrer,
                referred=self.referred,
                referral_code="ABC123",
                status=status,
            )
            self.assertEqual(referral.status, status)
            referral.delete()

    def test_unique_active_referral_constraint(self):
        """Test that a user can only have one active referral (pending or successful)."""
        # Create a pending referral
        Referral.objects.create(
            referrer=self.referrer,
            referred=self.referred,
            referral_code="ABC123",
            status="pending",
        )

        # Try to create another pending referral for same referred user
        with self.assertRaises(IntegrityError):
            Referral.objects.create(
                referrer=self.referrer,
                referred=self.referred,
                referral_code="ABC123",
                status="pending",
            )

    def test_multiple_failed_referrals_allowed(self):
        """Test that multiple failed referrals are allowed for same user."""
        Referral.objects.create(
            referrer=self.referrer,
            referred=self.referred,
            referral_code="ABC123",
            status="failed",
        )

        # Should be able to create another failed referral
        referral2 = Referral.objects.create(
            referrer=self.referrer,
            referred=self.referred,
            referral_code="ABC123",
            status="failed",
        )

        self.assertIsNotNone(referral2.id)
        self.assertEqual(Referral.objects.filter(referred=self.referred).count(), 2)

    def test_referral_ordering(self):
        """Test that referrals are ordered by created_at descending."""
        ref1 = Referral.objects.create(
            referrer=self.referrer,
            referred=self.referred,
            referral_code="ABC123",
            status="pending",
        )

        # Create second user and referral
        referred2 = CustomUser.objects.create_user(
            phone_number="+919876543212", username="referred2", referral_code="GHI789"
        )
        ref2 = Referral.objects.create(
            referrer=self.referrer,
            referred=referred2,
            referral_code="ABC123",
            status="pending",
        )

        referrals = list(Referral.objects.all())
        self.assertEqual(referrals[0], ref2)  # Most recent first
        self.assertEqual(referrals[1], ref1)

    def test_reward_tracking(self):
        """Test reward tracking fields."""
        coin_transaction = CoinTransaction.objects.create(
            user=self.referrer,
            amount=50,
            transaction_type="referral",
            description="Test reward",
        )

        referral = Referral.objects.create(
            referrer=self.referrer,
            referred=self.referred,
            referral_code="ABC123",
            status="successful",
            reward_issued=True,
            reward_amount=50,
            coin_transaction=coin_transaction,
            completed_at=timezone.now(),
        )

        self.assertTrue(referral.reward_issued)
        self.assertEqual(referral.reward_amount, 50)
        self.assertEqual(referral.coin_transaction, coin_transaction)
        self.assertIsNotNone(referral.completed_at)

    def test_str_representation(self):
        """Test string representation of referral."""
        referral = Referral.objects.create(
            referrer=self.referrer,
            referred=self.referred,
            referral_code="ABC123",
            status="pending",
        )

        str_repr = str(referral)
        self.assertIn(self.referrer.username, str_repr)
        self.assertIn(self.referred.username, str_repr)
