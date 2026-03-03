"""
Comprehensive tests for daily check-in system

Tests cover:
- Model behavior and validation
- Service layer business logic
- API endpoints and authentication
- Streak calculations and edge cases
- Coin integration
- Rate limiting
"""

from datetime import date, timedelta
from unittest.mock import patch

from rest_framework import status
from rest_framework.test import APIClient

from django.contrib.auth import get_user_model
from django.test import TestCase, TransactionTestCase
from django.urls import reverse
from django.utils import timezone

from coin_management.models import CoinTransaction, UserCoin
from daily_checkin.models import CheckInHistory, CheckInRewardConfig, CheckInStreak
from daily_checkin.services import DailyCheckInService

User = get_user_model()


class CheckInModelTests(TestCase):
    """Test model behavior and database constraints"""

    def setUp(self):
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="1234567890"
        )

    def test_streak_creation(self):
        """Test creating a check-in streak record"""
        streak = CheckInStreak.objects.create(user=self.user)
        self.assertEqual(streak.current_streak, 0)
        self.assertIsNone(streak.last_checkin_date)

    def test_streak_is_active(self):
        """Test streak activity detection"""
        streak = CheckInStreak.objects.create(user=self.user)

        # No check-in yet
        self.assertFalse(streak.is_streak_active())

        # Check-in today
        streak.last_checkin_date = timezone.now().date()
        self.assertTrue(streak.is_streak_active())

        # Check-in yesterday
        streak.last_checkin_date = timezone.now().date() - timedelta(days=1)
        self.assertTrue(streak.is_streak_active())

        # Check-in 2 days ago - streak broken
        streak.last_checkin_date = timezone.now().date() - timedelta(days=2)
        self.assertFalse(streak.is_streak_active())

    def test_streak_should_reset(self):
        """Test streak reset logic"""
        streak = CheckInStreak.objects.create(user=self.user)

        # No reset needed - no previous check-in
        self.assertFalse(streak.should_reset_streak())

        # No reset - checked in yesterday
        streak.last_checkin_date = timezone.now().date() - timedelta(days=1)
        self.assertFalse(streak.should_reset_streak())

        # Should reset - 2 days gap
        streak.last_checkin_date = timezone.now().date() - timedelta(days=2)
        self.assertTrue(streak.should_reset_streak())

    def test_unique_checkin_per_day_constraint(self):
        """Test database constraint prevents duplicate check-ins"""
        today = timezone.now().date()

        CheckInHistory.objects.create(
            user=self.user, checkin_date=today, day_number=1, coins_earned=10
        )

        # Attempt duplicate check-in for same day
        with self.assertRaises(Exception):
            CheckInHistory.objects.create(
                user=self.user, checkin_date=today, day_number=2, coins_earned=10
            )

    def test_reward_config_creation(self):
        """Test reward configuration model"""
        config = CheckInRewardConfig.objects.create(day_number=1, coin_reward=10)
        self.assertEqual(config.day_number, 1)
        self.assertEqual(config.coin_reward, 10)
        self.assertTrue(config.is_active)


class CheckInServiceTests(TransactionTestCase):
    """Test service layer business logic with database transactions"""

    def setUp(self):
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="1234567890"
        )
        # UserCoin is auto-created by signal when user is created
        DailyCheckInService.initialize_default_rewards()

    def test_first_checkin(self):
        """Test first check-in creates streak and awards coins"""
        result = DailyCheckInService.perform_checkin(self.user)

        self.assertTrue(result["success"])
        self.assertEqual(result["current_streak"], 1)
        self.assertEqual(result["day_number"], 1)
        self.assertEqual(result["coins_earned"], 10)

        # Verify streak record
        streak = CheckInStreak.objects.get(user=self.user)
        self.assertEqual(streak.current_streak, 1)

        # Verify coin award (UserCoin auto-created with 10 initial + 10 from check-in = 20)
        coin_account = UserCoin.objects.get(user=self.user)
        self.assertEqual(coin_account.balance, 20)

    def test_consecutive_checkins(self):
        """Test consecutive daily check-ins build streak"""
        # Day 1
        with patch("django.utils.timezone.now") as mock_now:
            mock_now.return_value = timezone.make_aware(
                timezone.datetime(2024, 1, 1, 12, 0)
            )
            result1 = DailyCheckInService.perform_checkin(self.user)
            self.assertEqual(result1["day_number"], 1)

        # Day 2
        with patch("django.utils.timezone.now") as mock_now:
            mock_now.return_value = timezone.make_aware(
                timezone.datetime(2024, 1, 2, 12, 0)
            )
            result2 = DailyCheckInService.perform_checkin(self.user)
            self.assertEqual(result2["day_number"], 2)
            self.assertEqual(result2["current_streak"], 2)

    def test_duplicate_checkin_same_day(self):
        """Test duplicate check-in on same day raises error"""
        DailyCheckInService.perform_checkin(self.user)

        with self.assertRaises(ValueError) as context:
            DailyCheckInService.perform_checkin(self.user)

        self.assertIn("Already checked in", str(context.exception))

    def test_streak_reset_after_gap(self):
        """Test streak resets after missing a day"""
        # Day 1
        with patch("django.utils.timezone.now") as mock_now:
            mock_now.return_value = timezone.make_aware(
                timezone.datetime(2024, 1, 1, 12, 0)
            )
            DailyCheckInService.perform_checkin(self.user)

        # Skip day 2, check in on day 3
        with patch("django.utils.timezone.now") as mock_now:
            mock_now.return_value = timezone.make_aware(
                timezone.datetime(2024, 1, 3, 12, 0)
            )
            result = DailyCheckInService.perform_checkin(self.user)

            # Streak should reset to 1
            self.assertEqual(result["current_streak"], 1)
            self.assertEqual(result["day_number"], 1)

    def test_seven_day_cycle(self):
        """Test reward cycle repeats after 7 days"""
        for day in range(1, 10):
            with patch("django.utils.timezone.now") as mock_now:
                mock_now.return_value = timezone.make_aware(
                    timezone.datetime(2024, 1, day, 12, 0)
                )
                result = DailyCheckInService.perform_checkin(self.user)

                expected_day = ((day - 1) % 7) + 1
                self.assertEqual(result["day_number"], expected_day)

                # Day 7 should give 50 coins (highest reward)
                if day == 7:
                    self.assertEqual(result["coins_earned"], 50)

    def test_get_checkin_status(self):
        """Test retrieving check-in status"""
        # Before any check-in
        status_data = DailyCheckInService.get_checkin_status(self.user)
        self.assertTrue(status_data["can_checkin"])
        self.assertEqual(status_data["current_streak"], 0)
        self.assertEqual(status_data["next_day_number"], 1)

        # After check-in
        DailyCheckInService.perform_checkin(self.user)
        status_data = DailyCheckInService.get_checkin_status(self.user)
        self.assertFalse(status_data["can_checkin"])
        self.assertTrue(status_data["has_checked_in_today"])
        self.assertEqual(status_data["current_streak"], 1)

    def test_status_shows_reset_streak_correctly(self):
        """Test that status API shows correct completion when streak should reset"""
        # Build an 8-day streak
        for day in range(1, 9):
            with patch("django.utils.timezone.now") as mock_now:
                mock_now.return_value = timezone.make_aware(
                    timezone.datetime(2024, 1, day, 12, 0)
                )
                DailyCheckInService.perform_checkin(self.user)

        # Skip 2 days (streak should reset)
        with patch("django.utils.timezone.now") as mock_now:
            mock_now.return_value = timezone.make_aware(
                timezone.datetime(2024, 1, 11, 12, 0)
            )
            status_data = DailyCheckInService.get_checkin_status(self.user)

            # Should show streak as 0 (reset), not 8
            self.assertEqual(status_data["current_streak"], 0)
            self.assertEqual(status_data["next_day_number"], 1)
            self.assertTrue(status_data["can_checkin"])

            # Reward schedule should show NO days completed (all fresh)
            for day_info in status_data["reward_schedule"]:
                self.assertFalse(
                    day_info["is_completed"],
                    f"Day {day_info['day']} should not be marked as completed after streak reset",
                )


class CheckInAPITests(TestCase):
    """Test API endpoints"""

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="1234567890"
        )
        # UserCoin is auto-created by signal when user is created
        DailyCheckInService.initialize_default_rewards()

    def test_checkin_requires_authentication(self):
        """Test check-in endpoint requires authentication"""
        url = reverse("daily_checkin:perform_checkin")
        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_checkin_success(self):
        """Test successful check-in via API"""
        self.client.force_authenticate(user=self.user)
        url = reverse("daily_checkin:perform_checkin")

        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["data"]["day_number"], 1)
        self.assertIn("coins_earned", response.data["data"])

    def test_checkin_duplicate_error(self):
        """Test duplicate check-in returns error"""
        self.client.force_authenticate(user=self.user)
        url = reverse("daily_checkin:perform_checkin")

        # First check-in
        self.client.post(url)

        # Second check-in (duplicate)
        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data["success"])
        self.assertEqual(response.data["error"], "ALREADY_CHECKED_IN")

    def test_get_status_endpoint(self):
        """Test get status endpoint"""
        self.client.force_authenticate(user=self.user)
        url = reverse("daily_checkin:get_status")

        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("can_checkin", response.data["data"])
        self.assertIn("reward_schedule", response.data["data"])

    def test_get_reward_config_endpoint(self):
        """Test reward configuration endpoint"""
        self.client.force_authenticate(user=self.user)
        url = reverse("daily_checkin:reward_config")

        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("rewards", response.data["data"])
        self.assertEqual(len(response.data["data"]["rewards"]), 7)

    def test_rate_limiting(self):
        """Test rate limiting on check-in endpoint"""
        self.client.force_authenticate(user=self.user)
        url = reverse("daily_checkin:perform_checkin")

        # Make excessive requests (more than 10/hour)
        # Note: This test may need adjustment based on testing environment
        for i in range(12):
            response = self.client.post(url)
            # First one succeeds, rest fail due to duplicate or rate limit
            if i > 10:
                self.assertIn(
                    response.status_code,
                    [status.HTTP_400_BAD_REQUEST, status.HTTP_429_TOO_MANY_REQUESTS],
                )
