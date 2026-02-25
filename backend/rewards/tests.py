"""
Tests for rewards app models, services, and API endpoints.

Covers reward claiming logic, eligibility validation, and coin disbursement.
"""

from datetime import timedelta

from rest_framework import status
from rest_framework.test import APIClient

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from coin_management.models import CoinAccount
from coin_management.services import CoinAccountService
from user_management.models import CustomUser

from .models import RewardTask, UserRewardClaim
from .services import RewardService


class RewardTaskModelTest(TestCase):
    """Tests for RewardTask model."""

    def setUp(self):
        self.task = RewardTask.objects.create(
            task_type="test_task",
            title="Test Task",
            coin_reward=100,
            frequency="once",
        )

    def test_task_creation(self):
        """Test reward task is created correctly."""
        self.assertEqual(self.task.title, "Test Task")
        self.assertEqual(self.task.coin_reward, 100)
        self.assertTrue(self.task.is_active)

    def test_task_string_representation(self):
        """Test __str__ method."""
        expected = "Test Task (+100 coins)"
        self.assertEqual(str(self.task), expected)


class RewardServiceTest(TestCase):
    """Tests for RewardService business logic."""

    def setUp(self):
        self.user = CustomUser.objects.create_user(
            email="test@example.com", password="testpass123"
        )

        # Initialize coin account
        CoinAccount.objects.create(user=self.user, balance=0)

        self.one_time_task = RewardTask.objects.create(
            task_type="one_time_test",
            title="One Time Task",
            coin_reward=50,
            frequency="once",
            is_active=True,
        )

        self.daily_task = RewardTask.objects.create(
            task_type="daily_test",
            title="Daily Task",
            coin_reward=10,
            frequency="daily",
            is_active=True,
        )

    def test_can_claim_new_task(self):
        """Test user can claim a task they haven't claimed before."""
        can_claim, reason = RewardService._can_claim_task(self.user, self.one_time_task)
        self.assertTrue(can_claim)
        self.assertEqual(reason, "Available to claim")

    def test_cannot_claim_one_time_task_twice(self):
        """Test one-time task can only be claimed once."""
        # Claim once
        UserRewardClaim.objects.create(
            user=self.user,
            task=self.one_time_task,
            coins_earned=self.one_time_task.coin_reward,
        )

        # Try to claim again
        can_claim, reason = RewardService._can_claim_task(self.user, self.one_time_task)
        self.assertFalse(can_claim)
        self.assertEqual(reason, "Already claimed")

    def test_can_reclaim_daily_task_after_cooldown(self):
        """Test daily task can be claimed again after 24 hours."""
        # Claim yesterday
        yesterday = timezone.now() - timedelta(days=1, hours=1)
        UserRewardClaim.objects.create(
            user=self.user,
            task=self.daily_task,
            coins_earned=self.daily_task.coin_reward,
            claimed_at=yesterday,
        )

        # Should be able to claim again
        can_claim, reason = RewardService._can_claim_task(self.user, self.daily_task)
        self.assertTrue(can_claim)

    def test_claim_reward_success(self):
        """Test successful reward claim disburses coins."""
        initial_balance = CoinAccountService().get_balance(self.user)

        success, message, claim = RewardService.claim_reward(self.user, "one_time_test")

        self.assertTrue(success)
        self.assertIsNotNone(claim)
        self.assertEqual(claim.coins_earned, 50)

        # Check coin balance increased
        new_balance = CoinAccountService().get_balance(self.user)
        self.assertEqual(new_balance, initial_balance + 50)

    def test_claim_nonexistent_task_fails(self):
        """Test claiming non-existent task returns error."""
        success, message, claim = RewardService.claim_reward(
            self.user, "nonexistent_task"
        )

        self.assertFalse(success)
        self.assertIsNone(claim)

    def test_get_available_tasks(self):
        """Test retrieving available tasks with claim status."""
        tasks = RewardService.get_available_tasks(self.user)

        self.assertEqual(len(tasks), 2)
        self.assertTrue(tasks[0]["can_claim"])
        self.assertTrue(tasks[1]["can_claim"])

    def test_get_total_coins_earned(self):
        """Test calculating total coins earned from rewards."""
        # Claim two tasks
        UserRewardClaim.objects.create(
            user=self.user, task=self.one_time_task, coins_earned=50
        )
        UserRewardClaim.objects.create(
            user=self.user, task=self.daily_task, coins_earned=10
        )

        total = RewardService.get_total_coins_earned(self.user)
        self.assertEqual(total, 60)


class RewardAPITest(TestCase):
    """Tests for reward API endpoints."""

    def setUp(self):
        self.client = APIClient()
        self.user = CustomUser.objects.create_user(
            email="api@example.com", password="testpass123"
        )

        # Initialize coin account
        CoinAccount.objects.create(user=self.user, balance=100)

        self.task = RewardTask.objects.create(
            task_type="api_test_task",
            title="API Test Task",
            coin_reward=25,
            frequency="once",
            is_active=True,
        )

        # Authenticate
        self.client.force_authenticate(user=self.user)

    def test_get_available_rewards_authenticated(self):
        """Test authenticated user can fetch available rewards."""
        url = reverse("rewards:available-rewards")
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("rewards", response.data)
        self.assertIn("current_balance", response.data)
        self.assertEqual(response.data["current_balance"], 100)

    def test_get_available_rewards_unauthenticated(self):
        """Test unauthenticated user cannot access rewards."""
        self.client.force_authenticate(user=None)
        url = reverse("rewards:available-rewards")
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_claim_reward_success(self):
        """Test successful reward claim via API."""
        url = reverse("rewards:claim-reward")
        data = {"task_type": "api_test_task"}

        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["coins_earned"], 25)
        self.assertEqual(response.data["new_balance"], 125)

    def test_claim_reward_invalid_task(self):
        """Test claiming invalid task returns error."""
        url = reverse("rewards:claim-reward")
        data = {"task_type": "invalid_task"}

        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data["success"])

    def test_claim_reward_already_claimed(self):
        """Test claiming same task twice fails."""
        url = reverse("rewards:claim-reward")
        data = {"task_type": "api_test_task"}

        # First claim
        response1 = self.client.post(url, data, format="json")
        self.assertTrue(response1.data["success"])

        # Second claim should fail
        response2 = self.client.post(url, data, format="json")
        self.assertEqual(response2.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response2.data["success"])

    def test_get_reward_history(self):
        """Test fetching reward claim history."""
        # Create a claim
        UserRewardClaim.objects.create(user=self.user, task=self.task, coins_earned=25)

        url = reverse("rewards:reward-history")
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("history", response.data)
        self.assertEqual(len(response.data["history"]), 1)
        self.assertEqual(response.data["total_earned"], 25)


class UserRewardClaimModelTest(TestCase):
    """Tests for UserRewardClaim model."""

    def setUp(self):
        self.user = CustomUser.objects.create_user(
            email="claim@example.com", password="testpass123"
        )

        self.task = RewardTask.objects.create(
            task_type="claim_test",
            title="Claim Test",
            coin_reward=15,
            frequency="once",
        )

    def test_claim_creation(self):
        """Test reward claim is created correctly."""
        claim = UserRewardClaim.objects.create(
            user=self.user, task=self.task, coins_earned=15
        )

        self.assertEqual(claim.user, self.user)
        self.assertEqual(claim.task, self.task)
        self.assertEqual(claim.coins_earned, 15)

    def test_unique_constraint_one_time_task(self):
        """Test unique constraint prevents duplicate one-time claims."""
        # First claim
        UserRewardClaim.objects.create(user=self.user, task=self.task, coins_earned=15)

        # Attempting second claim should raise IntegrityError
        from django.db import IntegrityError

        with self.assertRaises(IntegrityError):
            UserRewardClaim.objects.create(
                user=self.user, task=self.task, coins_earned=15
            )

    def test_daily_task_allows_multiple_claims(self):
        """Test daily tasks allow multiple claims."""
        daily_task = RewardTask.objects.create(
            task_type="daily_claim_test",
            title="Daily Claim Test",
            coin_reward=5,
            frequency="daily",
        )

        # First claim
        claim1 = UserRewardClaim.objects.create(
            user=self.user, task=daily_task, coins_earned=5
        )

        # Second claim (should succeed for daily tasks)
        claim2 = UserRewardClaim.objects.create(
            user=self.user, task=daily_task, coins_earned=5
        )

        self.assertIsNotNone(claim1)
        self.assertIsNotNone(claim2)
        self.assertNotEqual(claim1.id, claim2.id)
