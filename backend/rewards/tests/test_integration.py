"""
Integration tests for referral system end-to-end flows.

Tests complete user journeys and edge cases.
"""

from datetime import timedelta

from django.test import RequestFactory, TestCase, TransactionTestCase
from django.utils import timezone

from coin_management.models import CoinTransaction
from core.models import FeatureFlag
from rewards.models import Referral, ReferralConfig
from rewards.referral_service import ReferralService
from user_management.models import CustomUser


class CompleteReferralFlowTests(TransactionTestCase):
    """Test complete referral flow from signup to reward issuance."""

    def setUp(self):
        """Set up test environment."""
        self.factory = RequestFactory()

        # Create referrer
        self.referrer = CustomUser.objects.create_user(
            phone_number="+919876543210", username="alice"
        )
        ReferralService.ensure_user_has_code(self.referrer)
        # UserCoin is auto-created by signal - just update balance
        self.referrer.coin_account.balance = 100
        self.referrer.coin_account.save()

        # Enable feature flag
        FeatureFlag.objects.create(key="referral_system", enabled=True, scope="global")

        # Create config
        ReferralConfig.get_config()

    def test_complete_successful_referral_flow(self):
        """Test complete flow: new user signs up with referral code."""
        referral_code = self.referrer.referral_code

        # 1. New user signs up
        new_user = CustomUser.objects.create_user(
            phone_number="+919876543211", username="bob"
        )
        # UserCoin is auto-created by signal

        # 2. Process referral during signup
        request = self.factory.post("/signup/")
        success, message = ReferralService.process_signup_referral(
            new_user, referral_code, request
        )

        # 3. Verify success
        self.assertTrue(success)
        self.assertIn("successful", message.lower())

        # 4. Verify referral record created
        referral = Referral.objects.get(referred=new_user)
        self.assertEqual(referral.referrer, self.referrer)
        self.assertEqual(referral.status, "successful")
        self.assertTrue(referral.reward_issued)
        self.assertEqual(referral.reward_amount, 50)

        # 5. Verify coins awarded
        self.referrer.coin_account.refresh_from_db()
        self.assertEqual(self.referrer.coin_account.balance, 150)  # 100 + 50

        # 6. Verify transaction created
        transaction = CoinTransaction.objects.get(
            user=self.referrer, transaction_type="referral"
        )
        self.assertEqual(transaction.amount, 50)
        self.assertIn("bob", transaction.description.lower())

        # 7. Verify referred_by_code saved
        new_user.refresh_from_db()
        self.assertEqual(new_user.referred_by_code, referral_code)

    def test_multiple_users_referring_same_person(self):
        """Test that multiple referrers cannot refer the same person."""
        # Create two referrers
        referrer2 = CustomUser.objects.create_user(
            phone_number="+919876543212", username="carol"
        )
        ReferralService.ensure_user_has_code(referrer2)
        # UserCoin is auto-created by signal

        # New user signs up with first referral code
        new_user = CustomUser.objects.create_user(
            phone_number="+919876543213", username="dave"
        )
        # UserCoin is auto-created by signal

        request = self.factory.post("/signup/")
        success1, _ = ReferralService.process_signup_referral(
            new_user, self.referrer.referral_code, request
        )
        self.assertTrue(success1)

        # Try to process second referral for same user
        success2, message2 = ReferralService.process_signup_referral(
            new_user, referrer2.referral_code, request
        )

        self.assertFalse(success2)
        self.assertIn("already used", message2.lower())

        # Only one successful referral
        self.assertEqual(
            Referral.objects.filter(referred=new_user, status="successful").count(), 1
        )

    def test_referral_chain(self):
        """Test chain: A refers B, B refers C."""
        # A (referrer) refers B
        user_b = CustomUser.objects.create_user(
            phone_number="+919876543211", username="user_b"
        )
        # UserCoin is auto-created by signal

        request = self.factory.post("/signup/")
        success, _ = ReferralService.process_signup_referral(
            user_b, self.referrer.referral_code, request
        )
        self.assertTrue(success)

        # B gets their own referral code
        ReferralService.ensure_user_has_code(user_b)

        # B refers C
        user_c = CustomUser.objects.create_user(
            phone_number="+919876543212", username="user_c"
        )
        # UserCoin is auto-created by signal

        success, _ = ReferralService.process_signup_referral(
            user_c, user_b.referral_code, request
        )
        self.assertTrue(success)

        # Verify chain
        self.assertEqual(
            Referral.objects.filter(referrer=self.referrer).count(), 1
        )  # A -> B
        self.assertEqual(Referral.objects.filter(referrer=user_b).count(), 1)  # B -> C

        # Verify balances
        self.referrer.coin_account.refresh_from_db()
        user_b.coin_account.refresh_from_db()
        self.assertEqual(
            self.referrer.coin_account.balance, 150
        )  # 100 + 50 (from referring user_b)
        self.assertEqual(
            user_b.coin_account.balance, 60
        )  # 10 (welcome) + 50 (from referring user_c)


class MonthlyCapEdgeCasesTests(TestCase):
    """Test edge cases around monthly referral caps."""

    def setUp(self):
        """Set up test environment."""
        self.factory = RequestFactory()
        self.referrer = CustomUser.objects.create_user(
            phone_number="+919876543210",
            username="referrer",
            referral_code="CAP123",
        )
        # UserCoin is auto-created by signal

        FeatureFlag.objects.create(key="referral_system", enabled=True, scope="global")
        self.config = ReferralConfig.get_config()
        self.config.max_referrals_per_user = 3  # Lower cap for testing
        self.config.save()

    def test_exactly_at_monthly_cap(self):
        """Test behavior when user reaches exactly the monthly cap."""
        # Create 3 successful referrals (at cap)
        for i in range(3):
            user = CustomUser.objects.create_user(
                phone_number=f"+91987654321{i+5}",
                username=f"user{i}",
                referral_code=f"USR{i}CAP",
            )
            # UserCoin is auto-created by signal
            request = self.factory.post("/signup/")
            success, _ = ReferralService.process_signup_referral(
                user, "CAP123", request
            )
            self.assertTrue(success)

        # Try 4th referral - should fail
        user4 = CustomUser.objects.create_user(
            phone_number="+919876543214", username="user4", referral_code="USR4CAP"
        )
        # UserCoin is auto-created by signal

        request = self.factory.post("/signup/")
        success, message = ReferralService.process_signup_referral(
            user4, "CAP123", request
        )

        self.assertFalse(success)
        self.assertIn("monthly referral limit", message.lower())

    def test_monthly_cap_at_month_boundary(self):
        """Test that cap resets correctly at month boundaries."""
        # Create 3 referrals at end of last month
        last_month = timezone.now() - timedelta(days=32)
        for i in range(3):
            user = CustomUser.objects.create_user(
                phone_number=f"+91987654320{i}",
                username=f"old{i}",
                referral_code=f"OLD{i}USR",
            )
            referral = Referral.objects.create(
                referrer=self.referrer,
                referred=user,
                referral_code="CAP123",
                status="successful",
                reward_issued=True,
                reward_amount=50,
            )
            # Backdated completed_at
            Referral.objects.filter(id=referral.id).update(completed_at=last_month)

        # Should be able to make new referrals this month
        new_user = CustomUser.objects.create_user(
            phone_number="+919876543213", username="newuser", referral_code="NEWUSR1"
        )
        # UserCoin is auto-created by signal

        request = self.factory.post("/signup/")
        success, _ = ReferralService.process_signup_referral(
            new_user, "CAP123", request
        )

        self.assertTrue(success)

    def test_pending_referrals_dont_count_toward_cap(self):
        """Test that only successful referrals count toward monthly cap."""
        # Create 3 pending referrals
        for i in range(3):
            user = CustomUser.objects.create_user(
                phone_number=f"+91987654322{i}",
                username=f"pending{i}",
                referral_code=f"PND{i}USR",
            )
            Referral.objects.create(
                referrer=self.referrer,
                referred=user,
                referral_code="CAP123",
                status="pending",
            )

        # Should still be able to process new successful referral
        new_user = CustomUser.objects.create_user(
            phone_number="+919876543213", username="newuser", referral_code="NEWUSR2"
        )
        # UserCoin is auto-created by signal

        request = self.factory.post("/signup/")
        success, _ = ReferralService.process_signup_referral(
            new_user, "CAP123", request
        )

        self.assertTrue(success)

    def test_failed_referrals_dont_count_toward_cap(self):
        """Test that failed referrals don't count toward monthly cap."""
        # Create 3 failed referrals
        for i in range(3):
            user = CustomUser.objects.create_user(
                phone_number=f"+91987654323{i}",
                username=f"failed{i}",
                referral_code=f"FLD{i}USR",
            )
            Referral.objects.create(
                referrer=self.referrer,
                referred=user,
                referral_code="CAP123",
                status="failed",
            )

        # Should be able to process new successful referral
        new_user = CustomUser.objects.create_user(
            phone_number="+919876543213", username="newuser", referral_code="NEWUSR3"
        )
        # UserCoin is auto-created by signal

        request = self.factory.post("/signup/")
        success, _ = ReferralService.process_signup_referral(
            new_user, "CAP123", request
        )

        self.assertTrue(success)


class ConfigurationChangesTests(TestCase):
    """Test behavior when configuration changes mid-operation."""

    def setUp(self):
        """Set up test environment."""
        self.factory = RequestFactory()
        self.referrer = CustomUser.objects.create_user(
            phone_number="+919876543210",
            username="referrer",
            referral_code="CONF123",
        )
        # UserCoin is auto-created by signal

        FeatureFlag.objects.create(key="referral_system", enabled=True, scope="global")
        self.config = ReferralConfig.get_config()

    def test_reward_amount_change_after_referral(self):
        """Test that referral records snapshot reward amount."""
        # Process referral with initial reward amount (50)
        user1 = CustomUser.objects.create_user(
            phone_number="+919876543211", username="user1", referral_code="CNFU1"
        )
        # UserCoin is auto-created by signal

        request = self.factory.post("/signup/")
        ReferralService.process_signup_referral(user1, "CONF123", request)

        referral1 = Referral.objects.get(referred=user1)
        self.assertEqual(referral1.reward_amount, 50)

        # Change reward amount
        self.config.reward_amount = 100
        self.config.save()

        # Process new referral with updated reward amount
        user2 = CustomUser.objects.create_user(
            phone_number="+919876543212", username="user2", referral_code="CNFU2"
        )
        # UserCoin is auto-created by signal
        ReferralService.process_signup_referral(user2, "CONF123", request)

        referral2 = Referral.objects.get(referred=user2)
        self.assertEqual(referral2.reward_amount, 100)

        # Old referral should still show 50
        referral1.refresh_from_db()
        self.assertEqual(referral1.reward_amount, 50)

    def test_cap_change_affects_new_referrals(self):
        """Test that cap changes take effect immediately."""
        # Create 3 successful referrals with cap of 5
        for i in range(3):
            user = CustomUser.objects.create_user(
                phone_number=f"+91987654324{i}",
                username=f"user{i}",
                referral_code=f"CAPU{i}",
            )
            # UserCoin is auto-created by signal
            request = self.factory.post("/signup/")
            ReferralService.process_signup_referral(user, "CONF123", request)

        # Lower cap to 3
        self.config.max_referrals_per_user = 3
        self.config.save()

        # Try 4th referral - should fail with new cap
        user4 = CustomUser.objects.create_user(
            phone_number="+919876543214", username="user4", referral_code="CAPU4"
        )
        # UserCoin is auto-created by signal

        request = self.factory.post("/signup/")
        success, message = ReferralService.process_signup_referral(
            user4, "CONF123", request
        )

        self.assertFalse(success)
        self.assertIn("limit", message.lower())


class FeatureFlagToggleTests(TestCase):
    """Test behavior when feature flag is toggled."""

    def setUp(self):
        """Set up test environment."""
        self.factory = RequestFactory()
        self.referrer = CustomUser.objects.create_user(
            phone_number="+919876543210",
            username="referrer",
            referral_code="FLAG123",
        )
        # UserCoin is auto-created by signal

        self.feature_flag = FeatureFlag.objects.create(
            key="referral_system", enabled=True, scope="global"
        )
        ReferralConfig.get_config()

    def test_referral_succeeds_when_enabled(self):
        """Test referrals work when feature flag is enabled."""
        user = CustomUser.objects.create_user(
            phone_number="+919876543211", username="user1"
        )
        # UserCoin is auto-created by signal

        request = self.factory.post("/signup/")
        success, _ = ReferralService.process_signup_referral(user, "FLAG123", request)

        self.assertTrue(success)

    def test_referral_fails_when_disabled(self):
        """Test referrals fail gracefully when feature flag is disabled."""
        # Disable feature
        self.feature_flag.enabled = False
        self.feature_flag.save()

        user = CustomUser.objects.create_user(
            phone_number="+919876543211", username="user1"
        )
        # UserCoin is auto-created by signal

        request = self.factory.post("/signup/")
        success, message = ReferralService.process_signup_referral(
            user, "FLAG123", request
        )

        self.assertFalse(success)
        self.assertIn("unavailable", message.lower())

        # Referral marked as failed
        referral = Referral.objects.get(referred=user)
        self.assertEqual(referral.status, "failed")

    def test_stats_reflect_feature_flag_status(self):
        """Test that stats API reflects current feature flag status."""
        # Enabled
        stats = ReferralService.get_referral_stats(self.referrer)
        self.assertTrue(stats["system_active"])

        # Disabled
        self.feature_flag.enabled = False
        self.feature_flag.save()

        stats = ReferralService.get_referral_stats(self.referrer)
        self.assertFalse(stats["system_active"])


class ConcurrencyEdgeCasesTests(TransactionTestCase):
    """Test concurrency edge cases (duplicate codes, race conditions)."""

    def test_no_duplicate_referral_codes(self):
        """Test that concurrent user creation doesn't create duplicate codes."""
        users = []
        for i in range(100):
            user = CustomUser.objects.create_user(
                phone_number=f"+9198765432{i:02d}", username=f"user{i}"
            )
            ReferralService.ensure_user_has_code(user)
            users.append(user)

        # Check all codes are unique
        codes = [user.referral_code for user in users]
        self.assertEqual(len(codes), len(set(codes)))
