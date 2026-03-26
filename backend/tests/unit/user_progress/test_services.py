"""
Pytest unit tests for user_progress/services.py.

Tests cover:
- Episode unlock logic with coin transactions
- Episode access verification
- Continue watching functionality
- Watch progress calculation and state transitions
- Edge cases (zero progress, 100% completion, insufficient coins)
- Invalid input handling

Database queries are mocked where appropriate.
"""

from unittest.mock import MagicMock, Mock, patch

import pytest

from django.core.exceptions import ValidationError
from django.utils import timezone

from user_progress.services import ContinueWatchingService, EpisodeUnlockService


@pytest.mark.django_db
class TestEpisodeUnlockService:
    """Test EpisodeUnlockService methods"""

    def test_unlock_episode_with_coins_success(self):
        """Test successful episode unlock with coin payment"""
        mock_user = Mock()
        mock_user.id = 1

        mock_episode = Mock()
        mock_episode.id = 100
        mock_episode.title = "Test Episode"
        mock_episode.coin_cost = 50
        mock_episode.show = Mock(title="Test Show")
        mock_episode.episode_number = 1
        mock_episode.duration = 600

        with (
            patch("user_progress.services.UserEpisodeUnlock.objects") as mock_unlock_qs,
            patch("user_progress.services.CoinAccountService") as mock_coin_service,
            patch("coin_management.models.CoinTransaction.objects") as mock_tx_qs,
            patch("coin_management.models.UserCoin.objects") as mock_usercoin_qs,
            patch("user_progress.services.capture_event"),
        ):

            # Mock no existing unlock
            mock_unlock_qs.filter.return_value.first.return_value = None

            # Mock coin service
            mock_service_instance = MagicMock()
            mock_service_instance.has_sufficient_coins.return_value = True
            mock_coin_service.return_value = mock_service_instance

            # Mock unlock creation
            mock_unlock = Mock()
            mock_unlock.unlock_method = "coins"
            mock_unlock.unlocked_at = timezone.now()
            mock_unlock_qs.create.return_value = mock_unlock

            # Mock transaction queries
            mock_tx_qs.filter.return_value.count.return_value = 3
            mock_unlock_qs.filter.return_value.count.return_value = 5

            # Mock coin account
            mock_coin_account = Mock()
            mock_coin_account.lifetime_spent = 250
            mock_usercoin_qs.get.return_value = mock_coin_account

            result = EpisodeUnlockService.unlock_episode(
                user=mock_user, episode=mock_episode, unlock_method="coins"
            )

            assert result == mock_unlock

            # Verify coin service was called
            mock_service_instance.has_sufficient_coins.assert_called_once_with(
                mock_user, 50
            )
            mock_service_instance.spend_coins.assert_called_once()

            # Verify unlock was created
            mock_unlock_qs.create.assert_called_once()
            create_kwargs = mock_unlock_qs.create.call_args[1]
            assert create_kwargs["user"] == mock_user
            assert create_kwargs["episode"] == mock_episode
            assert create_kwargs["coins_spent"] == 50
            assert create_kwargs["unlock_method"] == "coins"

    def test_unlock_episode_already_unlocked(self):
        """Test unlocking episode that's already unlocked returns existing unlock"""
        mock_user = Mock()
        mock_episode = Mock()

        existing_unlock = Mock()

        with patch("user_progress.services.UserEpisodeUnlock.objects") as mock_qs:
            mock_qs.filter.return_value.first.return_value = existing_unlock

            result = EpisodeUnlockService.unlock_episode(
                user=mock_user, episode=mock_episode
            )

            assert result == existing_unlock
            # Should not attempt to create new unlock
            mock_qs.create.assert_not_called()

    def test_unlock_episode_insufficient_coins(self):
        """Test unlock fails when user has insufficient coins"""
        mock_user = Mock()
        mock_episode = Mock()
        mock_episode.coin_cost = 100

        with (
            patch("user_progress.services.UserEpisodeUnlock.objects") as mock_unlock_qs,
            patch("user_progress.services.CoinAccountService") as mock_coin_service,
        ):

            mock_unlock_qs.filter.return_value.first.return_value = None

            mock_service_instance = MagicMock()
            mock_service_instance.has_sufficient_coins.return_value = False
            mock_coin_service.return_value = mock_service_instance

            with pytest.raises(ValidationError) as exc_info:
                EpisodeUnlockService.unlock_episode(
                    user=mock_user, episode=mock_episode, unlock_method="coins"
                )

            assert "Insufficient coins" in str(exc_info.value)

    def test_unlock_episode_admin_method(self):
        """Test admin unlock requires staff user"""
        mock_user = Mock()
        mock_episode = Mock()
        mock_episode.coin_cost = 50

        mock_admin = Mock()
        mock_admin.is_staff = False

        with patch("user_progress.services.UserEpisodeUnlock.objects") as mock_qs:
            mock_qs.filter.return_value.first.return_value = None

            with pytest.raises(ValidationError) as exc_info:
                EpisodeUnlockService.unlock_episode(
                    user=mock_user,
                    episode=mock_episode,
                    unlock_method="admin",
                    admin_user=mock_admin,
                )

            assert "Admin unlock requires staff user" in str(exc_info.value)

    def test_unlock_episode_admin_success(self):
        """Test successful admin unlock with staff user"""
        mock_user = Mock()
        mock_user.id = 1

        mock_episode = Mock()
        mock_episode.id = 100
        mock_episode.title = "Test Episode"
        mock_episode.coin_cost = 50
        mock_episode.show = Mock(title="Test Show")

        mock_admin = Mock()
        mock_admin.is_staff = True

        with (
            patch("user_progress.services.UserEpisodeUnlock.objects") as mock_unlock_qs,
            patch("coin_management.models.CoinTransaction.objects") as mock_tx_qs,
            patch("coin_management.models.UserCoin.objects"),
            patch("user_progress.services.capture_event"),
        ):

            mock_unlock_qs.filter.return_value.first.return_value = None
            mock_unlock_qs.filter.return_value.count.return_value = 0

            # Mock CoinTransaction queries that calculate stats
            mock_tx_filter = MagicMock()
            mock_tx_filter.count.return_value = 5  # total_purchases
            mock_tx_qs.filter.return_value = mock_tx_filter

            mock_unlock = Mock()
            mock_unlock_qs.create.return_value = mock_unlock

            result = EpisodeUnlockService.unlock_episode(
                user=mock_user,
                episode=mock_episode,
                unlock_method="admin",
                admin_user=mock_admin,
            )

            assert result == mock_unlock

    def test_is_episode_unlocked_true(self):
        """Test checking if episode is unlocked returns True"""
        mock_user = Mock()
        mock_episode = Mock()

        mock_unlock = Mock()
        mock_unlock.is_valid_unlock.return_value = True

        with patch("user_progress.services.UserEpisodeUnlock.objects") as mock_qs:
            mock_qs.filter.return_value.first.return_value = mock_unlock

            result = EpisodeUnlockService.is_episode_unlocked(mock_user, mock_episode)

            assert result is True

    def test_is_episode_unlocked_false(self):
        """Test checking if episode is unlocked returns False"""
        mock_user = Mock()
        mock_episode = Mock()

        with patch("user_progress.services.UserEpisodeUnlock.objects") as mock_qs:
            mock_qs.filter.return_value.first.return_value = None

            result = EpisodeUnlockService.is_episode_unlocked(mock_user, mock_episode)

            assert result is False

    def test_is_episode_unlocked_invalid_unlock(self):
        """Test checking if episode with invalid unlock returns False"""
        mock_user = Mock()
        mock_episode = Mock()

        mock_unlock = Mock()
        mock_unlock.is_valid_unlock.return_value = False

        with patch("user_progress.services.UserEpisodeUnlock.objects") as mock_qs:
            mock_qs.filter.return_value.first.return_value = mock_unlock

            result = EpisodeUnlockService.is_episode_unlocked(mock_user, mock_episode)

            assert result is False

    def test_get_unlock_stats(self):
        """Test getting unlock statistics"""
        mock_user = Mock()

        with patch("user_progress.services.UserEpisodeUnlock.objects") as mock_qs:
            mock_queryset = MagicMock()
            mock_qs.all.return_value = mock_queryset
            mock_queryset.filter.return_value = mock_queryset
            mock_queryset.count.return_value = 10
            mock_queryset.aggregate.return_value = {"total": 500}
            mock_queryset.values.return_value.annotate.return_value = [
                {"unlock_method": "coins", "count": 8},
                {"unlock_method": "free", "count": 2},
            ]

            result = EpisodeUnlockService.get_unlock_stats(user=mock_user)

            assert result["total_unlocks"] == 10
            assert result["coins_spent"] == 500
            assert len(result["unlock_methods"]) == 2

    def test_check_episode_access_already_unlocked(self):
        """Test access check for already unlocked episode"""
        mock_user = Mock()
        episode_id = 100

        mock_episode = Mock()
        mock_episode.id = episode_id
        mock_episode.is_active = True

        mock_unlock = Mock()
        mock_unlock.unlock_method = "coins"
        mock_unlock.unlocked_at = timezone.now()

        with (
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
            patch("user_progress.services.UserEpisodeUnlock.objects") as mock_unlock_qs,
            patch(
                "payment_integration.services.UnifiedPurchaseService"
            ) as mock_sub_service,
        ):
            # Mock no active subscription
            mock_sub_instance = MagicMock()
            mock_sub_instance.get_active_subscription.return_value = None
            mock_sub_service.return_value = mock_sub_instance

            mock_episode_qs.get.return_value = mock_episode
            mock_unlock_qs.filter.return_value.first.return_value = mock_unlock

            result = EpisodeUnlockService.check_episode_access(mock_user, episode_id)

            assert result["has_access"] is True
            assert result["already_unlocked"] is True
            assert result["access_reason"] == "Already unlocked"

    def test_check_episode_access_free_episode(self):
        """Test access check for free episode"""
        mock_user = Mock()
        episode_id = 100

        mock_episode = Mock()
        mock_episode.id = episode_id
        mock_episode.is_active = True
        mock_episode.coin_cost = 0

        with (
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
            patch("user_progress.services.UserEpisodeUnlock.objects") as mock_unlock_qs,
            patch(
                "payment_integration.services.UnifiedPurchaseService"
            ) as mock_sub_service,
        ):
            # Mock no active subscription
            mock_sub_instance = MagicMock()
            mock_sub_instance.get_active_subscription.return_value = None
            mock_sub_service.return_value = mock_sub_instance

            mock_episode_qs.get.return_value = mock_episode
            mock_unlock_qs.filter.return_value.first.return_value = None

            result = EpisodeUnlockService.check_episode_access(mock_user, episode_id)

            assert result["has_access"] is True
            assert result["access_reason"] == "Free episode"
            assert result["already_unlocked"] is False

    def test_check_episode_access_insufficient_coins(self):
        """Test access check when user cannot afford episode"""
        mock_user = Mock()
        episode_id = 100

        mock_episode = Mock()
        mock_episode.id = episode_id
        mock_episode.is_active = True
        mock_episode.coin_cost = 50

        mock_account = Mock()
        mock_account.balance = 20

        with (
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
            patch("user_progress.services.UserEpisodeUnlock.objects") as mock_unlock_qs,
            patch("user_progress.services.CoinAccountService") as mock_coin_service,
            patch(
                "payment_integration.services.UnifiedPurchaseService"
            ) as mock_sub_service,
        ):
            # Mock no active subscription
            mock_sub_instance = MagicMock()
            mock_sub_instance.get_active_subscription.return_value = None
            mock_sub_service.return_value = mock_sub_instance

            mock_episode_qs.get.return_value = mock_episode
            mock_unlock_qs.filter.return_value.first.return_value = None

            mock_service_instance = MagicMock()
            mock_service_instance.get_or_create_account.return_value = (
                mock_account,
                False,
            )
            mock_coin_service.return_value = mock_service_instance

            result = EpisodeUnlockService.check_episode_access(mock_user, episode_id)

            assert result["has_access"] is False
            assert result["can_afford"] is False
            assert "Insufficient coins" in result["access_reason"]

    def test_check_episode_access_episode_not_found(self):
        """Test access check for non-existent episode"""
        mock_user = Mock()
        episode_id = 999

        with (
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
            patch("user_progress.services.Episode.DoesNotExist", Exception),
        ):

            mock_episode_qs.get.side_effect = Exception("DoesNotExist")

            result = EpisodeUnlockService.check_episode_access(mock_user, episode_id)

            assert result["has_access"] is False
            assert "not found" in result["access_reason"].lower()


@pytest.mark.django_db
class TestContinueWatchingService:
    """Test ContinueWatchingService methods"""

    def test_get_continue_watching_episodes(self):
        """Test retrieving continue watching episodes"""
        mock_user = Mock()

        mock_resume1 = Mock()
        mock_resume1.watch_percentage = 30.0
        mock_resume2 = Mock()
        mock_resume2.watch_percentage = 60.0

        with patch("user_progress.services.EpisodeResumeState.objects") as mock_qs:
            mock_filter = MagicMock()
            mock_qs.filter.return_value = mock_filter
            mock_filter.select_related.return_value.order_by.return_value.__getitem__ = lambda self, key: [
                mock_resume1,
                mock_resume2,
            ]

            ContinueWatchingService.get_continue_watching_episodes(mock_user, limit=10)

            # Verify filter was called with correct parameters
            mock_qs.filter.assert_called_once()
            call_kwargs = mock_qs.filter.call_args[1]
            assert call_kwargs["user"] == mock_user
            assert call_kwargs["watch_percentage__gte"] == 5.0
            assert call_kwargs["watch_percentage__lt"] == 95.0

    def test_start_watch_session_success(self):
        """Test starting a new watch session"""
        mock_user = Mock()
        episode_id = 100

        mock_episode = Mock()
        mock_episode.id = episode_id

        mock_session = Mock()
        mock_session.id = 1
        mock_session.session_id = "session_123"

        with (
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
            patch(
                "user_progress.services.VideoWatchHistory.objects"
            ) as mock_history_qs,
        ):

            mock_episode_qs.get.return_value = mock_episode
            mock_history_qs.create.return_value = mock_session

            result = ContinueWatchingService.start_watch_session(
                user=mock_user, episode_id=episode_id, device_type="mobile"
            )

            assert result["success"] is True
            assert result["session_id"] == "session_123"
            assert result["watch_session_id"] == 1

    def test_start_watch_session_episode_not_found(self):
        """Test starting watch session with non-existent episode"""
        mock_user = Mock()

        with (
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
            patch("user_progress.services.Episode.DoesNotExist", Exception),
        ):

            mock_episode_qs.get.side_effect = Exception("DoesNotExist")

            result = ContinueWatchingService.start_watch_session(
                user=mock_user, episode_id=999
            )

            assert result["success"] is False
            assert "not found" in result["error"].lower()

    def test_update_watch_progress_new_episode(self):
        """Test updating progress for newly watched episode"""
        mock_user = Mock()
        episode_id = 100

        mock_episode = Mock()
        mock_episode.id = episode_id

        mock_resume = Mock()
        mock_resume.resume_position_seconds = 0
        mock_resume.watch_percentage = 0
        mock_resume.is_completed = False
        mock_resume.is_resumable = True

        with (
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
            patch(
                "user_progress.services.EpisodeResumeState.objects"
            ) as mock_resume_qs,
        ):

            mock_episode_qs.get.return_value = mock_episode
            mock_resume_qs.get_or_create.return_value = (mock_resume, True)

            result = ContinueWatchingService.update_watch_progress(
                user=mock_user,
                episode_id=episode_id,
                position_seconds=120,
                duration_seconds=600,
            )

            assert result["success"] is True
            assert mock_resume.resume_position_seconds == 120
            assert mock_resume.watch_percentage == 20.0

    def test_update_watch_progress_completion(self):
        """Test marking episode as completed at 95%+ progress"""
        mock_user = Mock()
        episode_id = 100

        mock_episode = Mock()
        mock_episode.id = episode_id

        mock_resume = Mock()
        mock_resume.resume_position_seconds = 0
        mock_resume.watch_percentage = 0
        mock_resume.is_completed = False

        with (
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
            patch(
                "user_progress.services.EpisodeResumeState.objects"
            ) as mock_resume_qs,
        ):

            mock_episode_qs.get.return_value = mock_episode
            mock_resume_qs.get_or_create.return_value = (mock_resume, True)

            # Watch 95% of video
            result = ContinueWatchingService.update_watch_progress(
                user=mock_user,
                episode_id=episode_id,
                position_seconds=570,
                duration_seconds=600,
            )

            assert result["success"] is True
            assert mock_resume.is_completed is True
            assert result["is_completed"] is True

    def test_update_watch_progress_not_completed_below_threshold(self):
        """Test episode not marked completed below 95% threshold"""
        mock_user = Mock()
        episode_id = 100

        mock_episode = Mock()
        mock_episode.id = episode_id

        mock_resume = Mock()
        mock_resume.resume_position_seconds = 0
        mock_resume.watch_percentage = 0
        mock_resume.is_completed = False

        with (
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
            patch(
                "user_progress.services.EpisodeResumeState.objects"
            ) as mock_resume_qs,
        ):

            mock_episode_qs.get.return_value = mock_episode
            mock_resume_qs.get_or_create.return_value = (mock_resume, True)

            # Watch 90% of video (below 95% threshold)
            result = ContinueWatchingService.update_watch_progress(
                user=mock_user,
                episode_id=episode_id,
                position_seconds=540,
                duration_seconds=600,
            )

            assert result["success"] is True
            assert mock_resume.is_completed is False

    def test_update_watch_progress_furthest_position(self):
        """Test that resume position only increases to furthest point"""
        mock_user = Mock()
        episode_id = 100

        mock_episode = Mock()
        mock_episode.id = episode_id

        mock_resume = Mock()
        mock_resume.resume_position_seconds = 300
        mock_resume.watch_percentage = 50.0
        mock_resume.is_completed = False

        with (
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
            patch(
                "user_progress.services.EpisodeResumeState.objects"
            ) as mock_resume_qs,
        ):

            mock_episode_qs.get.return_value = mock_episode
            mock_resume_qs.get_or_create.return_value = (mock_resume, False)

            # Try to update with lower position (should not decrease)
            ContinueWatchingService.update_watch_progress(
                user=mock_user,
                episode_id=episode_id,
                position_seconds=200,
                duration_seconds=600,
            )

            # Resume position should remain at 300 (not decrease to 200)
            assert mock_resume.resume_position_seconds == 300

    def test_end_watch_session_success(self):
        """Test ending watch session"""
        mock_user = Mock()
        episode_id = 100
        session_id = "session_123"

        mock_session = Mock()
        mock_session.total_video_duration = 600
        mock_session.position_reached = 0

        mock_resume = Mock()

        with (
            patch(
                "user_progress.services.VideoWatchHistory.objects"
            ) as mock_history_qs,
            patch(
                "user_progress.services.EpisodeResumeState.objects"
            ) as mock_resume_qs,
        ):

            mock_history_qs.filter.return_value.first.return_value = mock_session
            mock_resume_qs.filter.return_value.first.return_value = mock_resume

            result = ContinueWatchingService.end_watch_session(
                user=mock_user,
                episode_id=episode_id,
                session_id=session_id,
                final_position=450,
                total_watch_duration=450,
            )

            assert result["success"] is True
            assert mock_session.watch_duration_seconds == 450
            assert mock_session.position_reached == 450

    def test_end_watch_session_not_found(self):
        """Test ending non-existent watch session"""
        mock_user = Mock()

        with patch(
            "user_progress.services.VideoWatchHistory.objects"
        ) as mock_history_qs:
            mock_history_qs.filter.return_value.first.return_value = None

            result = ContinueWatchingService.end_watch_session(
                user=mock_user,
                episode_id=100,
                session_id="nonexistent",
                final_position=100,
                total_watch_duration=100,
            )

            assert result["success"] is False
            assert "not found" in result["error"].lower()

    def test_get_next_episode_to_watch_incomplete(self):
        """Test getting next episode returns incomplete episode"""
        mock_user = Mock()
        show_id = 1

        mock_incomplete_episode = Mock()
        mock_incomplete_episode.episode_number = 3

        mock_resume = Mock()
        mock_resume.episode = mock_incomplete_episode
        mock_resume.watch_percentage = 50.0

        with patch(
            "user_progress.services.EpisodeResumeState.objects"
        ) as mock_resume_qs:
            mock_filter = MagicMock()
            mock_resume_qs.filter.return_value = mock_filter
            mock_filter.order_by.return_value.first.return_value = mock_resume

            result = ContinueWatchingService.get_next_episode_to_watch(
                mock_user, show_id
            )

            assert result == mock_incomplete_episode

    def test_get_next_episode_to_watch_next_after_completed(self):
        """Test getting next episode after completed episodes"""
        mock_user = Mock()
        show_id = 1

        mock_next_episode = Mock()
        mock_next_episode.episode_number = 4

        with (
            patch(
                "user_progress.services.EpisodeResumeState.objects"
            ) as mock_resume_qs,
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
        ):

            # No incomplete episodes
            mock_filter = MagicMock()
            mock_resume_qs.filter.return_value = mock_filter
            mock_filter.order_by.return_value.first.return_value = None

            # Mock completed episodes
            mock_filter.values_list.return_value = [1, 2, 3]

            # Mock next episode
            mock_episode_qs.filter.return_value.first.return_value = mock_next_episode

            result = ContinueWatchingService.get_next_episode_to_watch(
                mock_user, show_id
            )

            assert result == mock_next_episode

    def test_get_next_episode_to_watch_first_episode(self):
        """Test getting first episode when never watched"""
        mock_user = Mock()
        show_id = 1

        mock_first_episode = Mock()
        mock_first_episode.episode_number = 1

        with (
            patch(
                "user_progress.services.EpisodeResumeState.objects"
            ) as mock_resume_qs,
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
        ):

            mock_filter = MagicMock()
            mock_resume_qs.filter.return_value = mock_filter
            mock_filter.order_by.return_value.first.return_value = None
            mock_filter.values_list.return_value = []

            # Mock first episode
            mock_episode_filter = MagicMock()
            mock_episode_qs.filter.return_value = mock_episode_filter
            mock_episode_filter.order_by.return_value.first.return_value = (
                mock_first_episode
            )

            result = ContinueWatchingService.get_next_episode_to_watch(
                mock_user, show_id
            )

            assert result == mock_first_episode

    def test_get_viewing_analytics(self):
        """Test getting viewing analytics"""
        mock_user = Mock()

        session1 = Mock()
        session1.session_start = timezone.now()
        session1.watch_duration_seconds = 600
        session1.episode_id = 1
        session1.episode = Mock()
        session1.episode.show_id = 1

        session2 = Mock()
        session2.session_start = timezone.now()
        session2.watch_duration_seconds = 300
        session2.episode_id = 2
        session2.episode = Mock()
        session2.episode.show_id = 1

        with patch(
            "user_progress.services.VideoWatchHistory.objects"
        ) as mock_history_qs:
            mock_queryset = MagicMock()
            mock_history_qs.filter.return_value = mock_queryset

            # Make select_related return a queryset that behaves like list for iteration
            mock_sessions = MagicMock()
            mock_sessions.__iter__ = lambda self: iter([session1, session2])
            mock_sessions.count.return_value = 2
            mock_queryset.select_related.return_value = mock_sessions

            # Mock for values().distinct().count() chain
            mock_sessions.values.return_value.distinct.return_value.count.return_value = (
                2
            )

            result = ContinueWatchingService.get_viewing_analytics(mock_user, days=30)

            assert result["total_sessions"] == 2
            assert result["unique_episodes_watched"] == 2
            assert result["unique_shows_watched"] == 2


class TestEdgeCases:
    """Test edge cases and boundary conditions"""

    @pytest.mark.django_db
    def test_unlock_episode_zero_coin_cost(self):
        """Test unlocking episode with exactly 0 coin cost"""
        mock_user = Mock()
        mock_user.id = 1

        mock_episode = Mock()
        mock_episode.id = 100
        mock_episode.title = "Zero Cost Episode"
        mock_episode.coin_cost = 0
        mock_episode.show = Mock(title="Test Show")

        with (
            patch("user_progress.services.UserEpisodeUnlock.objects") as mock_unlock_qs,
            patch("coin_management.models.CoinTransaction.objects") as mock_tx_qs,
            patch("coin_management.models.UserCoin.objects"),
            patch("user_progress.services.capture_event"),
        ):

            mock_unlock_qs.filter.return_value.first.return_value = None
            mock_unlock_qs.filter.return_value.count.return_value = 0

            # Mock CoinTransaction queries
            mock_tx_filter = MagicMock()
            mock_tx_filter.count.return_value = 0
            mock_tx_qs.filter.return_value = mock_tx_filter

            mock_unlock = Mock()
            mock_unlock_qs.create.return_value = mock_unlock

            result = EpisodeUnlockService.unlock_episode(
                user=mock_user, episode=mock_episode, unlock_method="coins"
            )

            # Should succeed without checking coin balance
            assert result == mock_unlock

            create_kwargs = mock_unlock_qs.create.call_args[1]
            assert create_kwargs["coins_spent"] == 0

    def test_update_watch_progress_zero_duration(self):
        """Test updating progress with zero duration"""
        mock_user = Mock()
        episode_id = 100

        mock_episode = Mock()
        mock_episode.id = episode_id

        mock_resume = Mock()
        mock_resume.resume_position_seconds = 0

        with (
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
            patch(
                "user_progress.services.EpisodeResumeState.objects"
            ) as mock_resume_qs,
        ):

            mock_episode_qs.get.return_value = mock_episode
            mock_resume_qs.get_or_create.return_value = (mock_resume, True)

            result = ContinueWatchingService.update_watch_progress(
                user=mock_user,
                episode_id=episode_id,
                position_seconds=60,
                duration_seconds=None,  # No duration provided
            )

            assert result["success"] is True
            assert mock_resume.resume_position_seconds == 60

    def test_update_watch_progress_100_percent(self):
        """Test updating progress to exactly 100%"""
        mock_user = Mock()
        episode_id = 100

        mock_episode = Mock()
        mock_episode.id = episode_id

        mock_resume = Mock()
        mock_resume.resume_position_seconds = 0
        mock_resume.is_completed = False

        with (
            patch("user_progress.services.Episode.objects") as mock_episode_qs,
            patch(
                "user_progress.services.EpisodeResumeState.objects"
            ) as mock_resume_qs,
        ):

            mock_episode_qs.get.return_value = mock_episode
            mock_resume_qs.get_or_create.return_value = (mock_resume, True)

            # Watch entire video (100%)
            result = ContinueWatchingService.update_watch_progress(
                user=mock_user,
                episode_id=episode_id,
                position_seconds=600,
                duration_seconds=600,
            )

            assert result["success"] is True
            assert mock_resume.watch_percentage == 100.0
            assert mock_resume.is_completed is True
