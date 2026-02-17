"""
Tests for unlock validation (free episodes changed to paid)
"""

import pytest

from django.contrib.auth import get_user_model

from contents.models import Episode, Show
from user_progress.models import UserEpisodeUnlock
from user_progress.services import EpisodeUnlockService

User = get_user_model()


@pytest.mark.django_db
class TestUnlockValidation:
    """Test unlock validation when episode cost changes"""

    @pytest.fixture
    def user(self):
        """Create test user"""
        return User.objects.create_user(
            username="testuser", email="test@example.com", password="testpass123"
        )

    @pytest.fixture
    def show(self):
        """Create test show"""
        return Show.objects.create(
            title="Test Show",
            description="Test description",
            is_active=True,
        )

    @pytest.fixture
    def free_episode(self, show):
        """Create free episode"""
        return Episode.objects.create(
            show=show,
            title="Free Episode",
            episode_number=1,
            coin_cost=0,  # FREE
            is_active=True,
        )

    @pytest.fixture
    def paid_episode(self, show):
        """Create paid episode"""
        return Episode.objects.create(
            show=show,
            title="Paid Episode",
            episode_number=2,
            coin_cost=10,  # PAID
            is_active=True,
        )

    def test_free_unlock_on_free_episode_is_valid(self, user, free_episode):
        """Free unlock should be valid on free episode"""
        unlock = UserEpisodeUnlock.objects.create(
            user=user,
            episode=free_episode,
            unlock_method="free",
            coins_spent=0,
        )
        assert unlock.is_valid_unlock() is True

    def test_free_unlock_on_paid_episode_is_invalid(self, user, free_episode):
        """Free unlock should become invalid when episode becomes paid"""
        # Create unlock when episode is free
        unlock = UserEpisodeUnlock.objects.create(
            user=user,
            episode=free_episode,
            unlock_method="free",
            coins_spent=0,
        )
        assert unlock.is_valid_unlock() is True

        # Change episode to paid
        free_episode.coin_cost = 10
        free_episode.save()
        unlock.refresh_from_db()

        # Unlock should now be invalid
        assert unlock.is_valid_unlock() is False

    def test_coin_unlock_remains_valid_after_price_change(self, user, paid_episode):
        """Coin unlock should remain valid even if episode price changes"""
        # User unlocks with coins
        unlock = UserEpisodeUnlock.objects.create(
            user=user,
            episode=paid_episode,
            unlock_method="coins",
            coins_spent=10,
        )
        assert unlock.is_valid_unlock() is True

        # Change episode price
        paid_episode.coin_cost = 20
        paid_episode.save()
        unlock.refresh_from_db()

        # Unlock should still be valid (user already paid)
        assert unlock.is_valid_unlock() is True

        # Even if episode becomes free
        paid_episode.coin_cost = 0
        paid_episode.save()
        unlock.refresh_from_db()

        # Unlock should still be valid
        assert unlock.is_valid_unlock() is True

    def test_admin_unlock_always_valid(self, user, free_episode, paid_episode):
        """Admin unlocks should always be valid regardless of price"""
        # Admin unlock on free episode
        unlock1 = UserEpisodeUnlock.objects.create(
            user=user,
            episode=free_episode,
            unlock_method="admin",
            coins_spent=0,
        )
        assert unlock1.is_valid_unlock() is True

        # Change to paid
        free_episode.coin_cost = 10
        free_episode.save()
        unlock1.refresh_from_db()
        assert unlock1.is_valid_unlock() is True

        # Admin unlock on paid episode
        unlock2 = UserEpisodeUnlock.objects.create(
            user=user,
            episode=paid_episode,
            unlock_method="admin",
            coins_spent=0,
        )
        assert unlock2.is_valid_unlock() is True

        # Change to free
        paid_episode.coin_cost = 0
        paid_episode.save()
        unlock2.refresh_from_db()
        assert unlock2.is_valid_unlock() is True

    def test_is_episode_unlocked_validates_unlock(self, user, free_episode):
        """is_episode_unlocked should return False for invalid unlocks"""
        # Create free unlock
        UserEpisodeUnlock.objects.create(
            user=user,
            episode=free_episode,
            unlock_method="free",
            coins_spent=0,
        )

        # Should be unlocked when free
        assert EpisodeUnlockService.is_episode_unlocked(user, free_episode) is True

        # Change to paid
        free_episode.coin_cost = 10
        free_episode.save()

        # Should NOT be unlocked anymore
        assert EpisodeUnlockService.is_episode_unlocked(user, free_episode) is False

    def test_check_episode_access_rejects_invalid_unlock(self, user, free_episode):
        """check_episode_access should reject invalid unlocks"""
        # Create free unlock
        UserEpisodeUnlock.objects.create(
            user=user,
            episode=free_episode,
            unlock_method="free",
            coins_spent=0,
        )

        # Access check should pass when free
        result = EpisodeUnlockService.check_episode_access(user, free_episode.id)
        assert result["has_access"] is True
        assert result["already_unlocked"] is True

        # Change to paid
        free_episode.coin_cost = 10
        free_episode.save()

        # Access check should now fail
        result = EpisodeUnlockService.check_episode_access(user, free_episode.id)
        assert result["has_access"] is False
        assert "not Unlocked" in result["access_reason"]

    def test_unlock_episode_deletes_invalid_unlock(self, user, free_episode):
        """unlock_episode should delete invalid unlock and create new one"""
        from coin_management.services import CoinAccountService

        # Create free unlock
        old_unlock = UserEpisodeUnlock.objects.create(
            user=user,
            episode=free_episode,
            unlock_method="free",
            coins_spent=0,
        )

        # Change episode to paid
        free_episode.coin_cost = 10
        free_episode.save()

        # Add coins to user
        CoinAccountService.add_coins(user, 50, "purchased", "Test purchase")

        # Try to unlock with coins
        new_unlock = EpisodeUnlockService.unlock_episode(
            user=user, episode=free_episode, unlock_method="coins"
        )

        # Old unlock should be deleted
        assert not UserEpisodeUnlock.objects.filter(id=old_unlock.id).exists()

        # New unlock should exist with coins method
        assert new_unlock.unlock_method == "coins"
        assert new_unlock.coins_spent == 10

    def test_get_invalid_unlocks(self, user, free_episode, paid_episode):
        """get_invalid_unlocks should find all invalid unlock records"""
        # Create valid unlock
        UserEpisodeUnlock.objects.create(
            user=user,
            episode=paid_episode,
            unlock_method="coins",
            coins_spent=10,
        )

        # Create free unlock that will become invalid
        UserEpisodeUnlock.objects.create(
            user=user,
            episode=free_episode,
            unlock_method="free",
            coins_spent=0,
        )

        # Should have no invalid unlocks yet
        invalid = EpisodeUnlockService.get_invalid_unlocks(user)
        assert len(invalid) == 0

        # Change free episode to paid
        free_episode.coin_cost = 10
        free_episode.save()

        # Should now have 1 invalid unlock
        invalid = EpisodeUnlockService.get_invalid_unlocks(user)
        assert len(invalid) == 1
        assert invalid[0].episode == free_episode
        assert invalid[0].unlock_method == "free"

    def test_cleanup_invalid_unlocks_dry_run(self, user, free_episode):
        """cleanup_invalid_unlocks should report count without deleting in dry run"""
        # Create free unlock
        UserEpisodeUnlock.objects.create(
            user=user,
            episode=free_episode,
            unlock_method="free",
            coins_spent=0,
        )

        # Change to paid
        free_episode.coin_cost = 10
        free_episode.save()

        # Dry run should report but not delete
        result = EpisodeUnlockService.cleanup_invalid_unlocks(user, dry_run=True)
        assert result["invalid_count"] == 1
        assert result["deleted"] == 0
        assert result["dry_run"] is True

        # Unlock should still exist
        assert UserEpisodeUnlock.objects.filter(user=user).count() == 1

    def test_cleanup_invalid_unlocks_actual(self, user, free_episode):
        """cleanup_invalid_unlocks should delete invalid unlocks when not dry run"""
        # Create free unlock
        UserEpisodeUnlock.objects.create(
            user=user,
            episode=free_episode,
            unlock_method="free",
            coins_spent=0,
        )

        # Change to paid
        free_episode.coin_cost = 10
        free_episode.save()

        # Actual cleanup should delete
        result = EpisodeUnlockService.cleanup_invalid_unlocks(user, dry_run=False)
        assert result["invalid_count"] == 1
        assert result["deleted"] == 1

        # Unlock should be deleted
        assert UserEpisodeUnlock.objects.filter(user=user).count() == 0
