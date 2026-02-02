"""
User progress API endpoint tests

Tests cover:
- POST /api/user_progress/following/actions/add/ - Save/bookmark a show
- DELETE /api/user_progress/following/actions/remove/<show_id>/ - Remove saved show
- GET /api/user_progress/following/shows/ - List saved shows
- POST /api/user_progress/unlocks/unlock/ - Unlock an episode
- GET /api/user_progress/unlocks/check-access/<episode_id>/ - Check episode access
- GET /api/user_progress/video/history/ - Watch history
"""

from unittest.mock import patch

from rest_framework import status
from rest_framework.test import APITestCase

from coin_management.models import UserCoin
from contents.models import Episode, Genre, Show
from user_management.models import CustomUser
from user_progress.models import (
    EpisodeResumeState,
    SavedShow,
    UserEpisodeUnlock,
    VideoWatchHistory,
)


class SavedShowAPITestCase(APITestCase):
    """Test saved shows / following API endpoints"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user = CustomUser.objects.create_user(
            username="testuser",
            email="test@example.com",
            password="testpass123",
        )
        self.genre = Genre.objects.create(name="Action", is_active=True)
        self.show1 = Show.objects.create(
            title="Show 1",
            genre=self.genre,
            is_active=True,
        )
        self.show2 = Show.objects.create(
            title="Show 2",
            genre=self.genre,
            is_active=True,
        )

    def test_save_show_success(self):
        """Test successfully saving/bookmarking a show"""
        self.client.force_authenticate(user=self.user)

        url = "/api/user_progress/following/actions/add/"
        data = {"show_id": self.show1.id}
        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data["bookmarked"])
        self.assertTrue(response.data["created"])

        # Verify show was saved
        self.assertTrue(
            SavedShow.objects.filter(user=self.user, show=self.show1).exists()
        )

    def test_unsave_show_success(self):
        """Test successfully removing a saved show"""
        self.client.force_authenticate(user=self.user)

        # First save the show
        SavedShow.objects.create(user=self.user, show=self.show1)

        url = f"/api/user_progress/following/actions/remove/{self.show1.id}/"
        response = self.client.delete(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["bookmarked"])

        # Verify show was removed
        self.assertFalse(
            SavedShow.objects.filter(user=self.user, show=self.show1).exists()
        )

    def test_get_saved_shows(self):
        """Test retrieving list of saved shows"""
        self.client.force_authenticate(user=self.user)

        # Save both shows
        SavedShow.objects.create(user=self.user, show=self.show1)
        SavedShow.objects.create(user=self.user, show=self.show2)

        url = "/api/user_progress/following/shows/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("following", response.data)
        self.assertEqual(len(response.data["following"]), 2)

    def test_save_show_requires_auth(self):
        """Test that saving shows requires authentication"""
        url = "/api/user_progress/following/actions/add/"
        data = {"show_id": self.show1.id}
        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_save_already_saved_show(self):
        """Test saving a show that's already saved returns 200"""
        self.client.force_authenticate(user=self.user)

        # First save
        SavedShow.objects.create(user=self.user, show=self.show1)

        # Try to save again
        url = "/api/user_progress/following/actions/add/"
        data = {"show_id": self.show1.id}
        response = self.client.post(url, data, format="json")

        # Should return 200 since it already exists (created=False)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["bookmarked"])
        self.assertFalse(response.data["created"])

    def test_save_invalid_show(self):
        """Test saving a non-existent show"""
        self.client.force_authenticate(user=self.user)

        url = "/api/user_progress/following/actions/add/"
        data = {"show_id": 99999}
        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_remove_non_saved_show(self):
        """Test removing a show that wasn't saved"""
        self.client.force_authenticate(user=self.user)

        url = f"/api/user_progress/following/actions/remove/{self.show1.id}/"
        response = self.client.delete(url)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class EpisodeUnlockAPITestCase(APITestCase):
    """Test episode unlock API endpoints"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user = CustomUser.objects.create_user(
            username="testuser",
            email="test@example.com",
            password="testpass123",
        )
        self.genre = Genre.objects.create(name="Action", is_active=True)
        self.show = Show.objects.create(
            title="Test Show",
            genre=self.genre,
            is_active=True,
        )
        self.free_episode = Episode.objects.create(
            show=self.show,
            title="Free Episode",
            episode_number=1,
            coin_cost=0,
            is_active=True,
        )
        self.paid_episode = Episode.objects.create(
            show=self.show,
            title="Paid Episode",
            episode_number=2,
            coin_cost=50,
            is_active=True,
        )

        # Get coin account (auto-created by signal) and set balance
        self.coin_account, _ = UserCoin.objects.get_or_create(user=self.user)
        self.coin_account.balance = 100
        self.coin_account.save()

    def test_unlock_free_episode(self):
        """Test unlocking a free episode"""
        self.client.force_authenticate(user=self.user)

        url = "/api/user_progress/unlocks/unlock/"
        data = {"episode_id": self.free_episode.id}
        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        # Verify unlock was created
        self.assertTrue(
            UserEpisodeUnlock.objects.filter(
                user=self.user, episode=self.free_episode
            ).exists()
        )

    def test_unlock_paid_episode_with_sufficient_coins(self):
        """Test unlocking a paid episode with enough coins"""
        self.client.force_authenticate(user=self.user)

        url = "/api/user_progress/unlocks/unlock/"
        data = {"episode_id": self.paid_episode.id}
        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        # Verify unlock was created
        unlock = UserEpisodeUnlock.objects.filter(
            user=self.user, episode=self.paid_episode
        ).first()
        self.assertIsNotNone(unlock)
        self.assertEqual(unlock.coins_spent, 50)

        # Verify coins were deducted
        self.coin_account.refresh_from_db()
        self.assertEqual(self.coin_account.balance, 50)

    def test_unlock_episode_insufficient_coins(self):
        """Test unlocking episode with insufficient coins"""
        self.client.force_authenticate(user=self.user)

        # Set balance to less than episode cost
        self.coin_account.balance = 10
        self.coin_account.save()

        url = "/api/user_progress/unlocks/unlock/"
        data = {"episode_id": self.paid_episode.id}
        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        # Verify no unlock was created
        self.assertFalse(
            UserEpisodeUnlock.objects.filter(
                user=self.user, episode=self.paid_episode
            ).exists()
        )

    def test_check_access_unlocked_episode(self):
        """Test checking access to an unlocked episode"""
        self.client.force_authenticate(user=self.user)

        # Unlock the episode first
        UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.paid_episode,
            coins_spent=50,
            unlock_method="coins",
        )

        url = f"/api/user_progress/unlocks/check-access/{self.paid_episode.id}/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["has_access"])
        self.assertTrue(response.data["already_unlocked"])

    def test_check_access_locked_episode(self):
        """Test checking access to a locked episode (not yet unlocked)"""
        self.client.force_authenticate(user=self.user)

        url = f"/api/user_progress/unlocks/check-access/{self.paid_episode.id}/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # has_access is True if user can afford the episode
        # already_unlocked is False since it hasn't been unlocked yet
        self.assertFalse(response.data["already_unlocked"])
        self.assertEqual(response.data["coin_cost"], 50)
        # User has 100 coins and episode costs 50, so they can afford it
        self.assertTrue(response.data["has_access"])
        self.assertTrue(response.data["can_afford"])

    def test_check_access_free_episode(self):
        """Test checking access to a free episode"""
        self.client.force_authenticate(user=self.user)

        url = f"/api/user_progress/unlocks/check-access/{self.free_episode.id}/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["has_access"])
        self.assertEqual(response.data["coin_cost"], 0)

    def test_unlock_requires_auth(self):
        """Test that unlock requires authentication"""
        url = "/api/user_progress/unlocks/unlock/"
        data = {"episode_id": self.paid_episode.id}
        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class WatchHistoryAPITestCase(APITestCase):
    """Test watch history API endpoints"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user = CustomUser.objects.create_user(
            username="testuser",
            email="test@example.com",
            password="testpass123",
        )
        self.genre = Genre.objects.create(name="Drama", is_active=True)
        self.show = Show.objects.create(
            title="Test Show",
            genre=self.genre,
            is_active=True,
        )
        self.episode1 = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            is_active=True,
        )
        self.episode2 = Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
            is_active=True,
        )

    def test_get_watch_history(self):
        """Test retrieving user's watch history"""
        self.client.force_authenticate(user=self.user)

        # Create watch history entries
        VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode1,
            watch_duration_seconds=600,
            completion_percentage=50.0,
        )
        VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode2,
            watch_duration_seconds=1200,
            completion_percentage=100.0,
        )

        url = "/api/user_progress/video/history/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("history", response.data)

    def test_watch_history_pagination(self):
        """Test watch history includes pagination info"""
        self.client.force_authenticate(user=self.user)

        # Create watch history entry
        VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode1,
            watch_duration_seconds=600,
            completion_percentage=50.0,
        )

        url = "/api/user_progress/video/history/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("pagination", response.data)

    def test_watch_history_requires_auth(self):
        """Test that watch history requires authentication"""
        url = "/api/user_progress/video/history/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_update_watch_progress(self):
        """Test updating video watch progress"""
        self.client.force_authenticate(user=self.user)

        # Unlock episode first
        UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.episode1,
            unlock_method="free",
        )

        url = f"/api/user_progress/video/progress/batch/{self.episode1.id}/"
        data = {
            "session_id": "test-session-789",
            "progress_data": [
                {
                    "current_time": 300,
                    "total_duration": 600,
                    "percentage_watched": 50.0,
                    "completed": False,
                    "timestamp": 1706543210000,
                }
            ],
        }
        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)


class ContinueWatchingAPITestCase(APITestCase):
    """Test continue watching endpoints"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user = CustomUser.objects.create_user(
            username="testuser",
            email="test@example.com",
            password="testpass123",
        )
        self.genre = Genre.objects.create(name="Drama", is_active=True)
        self.show = Show.objects.create(
            title="Test Show",
            genre=self.genre,
            is_active=True,
        )
        self.episode1 = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            is_active=True,
        )
        self.episode2 = Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
            is_active=True,
        )

    def test_get_continue_watching_episodes(self):
        """Test retrieving episodes to continue watching"""
        self.client.force_authenticate(user=self.user)

        # Create resume state (partially watched)
        EpisodeResumeState.objects.create(
            user=self.user,
            episode=self.episode1,
            resume_position_seconds=300,
            total_duration_seconds=600,
            watch_percentage=50.0,
            is_completed=False,
        )

        url = "/api/user_progress/continue-watching/episodes/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_get_continue_watching_series(self):
        """Test retrieving series with in-progress episodes"""
        self.client.force_authenticate(user=self.user)

        # Create resume state for first episode (partially watched)
        EpisodeResumeState.objects.create(
            user=self.user,
            episode=self.episode1,
            resume_position_seconds=300,
            total_duration_seconds=600,
            watch_percentage=50.0,
            is_completed=False,
        )

        url = "/api/user_progress/continue-watching/series/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)


class ReservationAPITestCase(APITestCase):
    """Test show reservation endpoints"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user = CustomUser.objects.create_user(
            username="testuser",
            email="test@example.com",
            password="testpass123",
        )
        self.genre = Genre.objects.create(name="Action", is_active=True)
        self.coming_soon_show = Show.objects.create(
            title="Coming Soon Show",
            genre=self.genre,
            is_active=True,
            is_coming_soon=True,
        )
        self.regular_show = Show.objects.create(
            title="Regular Show",
            genre=self.genre,
            is_active=True,
            is_coming_soon=False,
        )

    def test_reserve_coming_soon_show(self):
        """Test reserving a coming soon show"""
        self.client.force_authenticate(user=self.user)

        url = "/api/user_progress/reserve/"
        data = {"show_id": self.coming_soon_show.id}
        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_reserve_regular_show_fails(self):
        """Test that reserving a non-coming-soon show fails"""
        self.client.force_authenticate(user=self.user)

        url = "/api/user_progress/reserve/"
        data = {"show_id": self.regular_show.id}
        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_reserve_invalid_show(self):
        """Test reserving a non-existent show"""
        self.client.force_authenticate(user=self.user)

        url = "/api/user_progress/reserve/"
        data = {"show_id": 99999}
        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_reserve_requires_auth(self):
        """Test that reservation requires authentication"""
        url = "/api/user_progress/reserve/"
        data = {"show_id": self.coming_soon_show.id}
        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
