"""
User progress API endpoint tests to improve coverage
"""

from rest_framework import status
from rest_framework.test import APIClient

from django.contrib.auth import get_user_model
from django.test import TestCase

from coin_management.models import UserCoin
from contents.models import Episode, Genre, Show
from user_progress.models import SavedEpisode, UserEpisodeUnlock, VideoWatchHistory

User = get_user_model()


class VideoWatchHistoryAPITestCase(TestCase):
    """Test video watch history API endpoints"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.client.force_authenticate(user=self.user)

        # Create test show and episode
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="Test description",
            is_active=True,
        )
        self.show.genres.add(self.genre)

        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
            cloudflare_video_id="test_video_id",
            cloudflare_processing_status="ready",
        )

    def test_get_watch_history_success(self):
        """Test getting watch history"""
        VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration=60,
            total_duration=120,
            watch_percentage=50.0,
        )

        response = self.client.get("/user_progress/watch-history/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertGreater(len(response.data), 0)

    def test_get_watch_history_empty(self):
        """Test getting watch history when empty"""
        response = self.client.get("/user_progress/watch-history/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 0)

    def test_update_watch_progress_success(self):
        """Test updating watch progress"""
        data = {
            "episode_id": self.episode.id,
            "watch_duration": 60,
            "total_duration": 120,
        }
        response = self.client.post("/user_progress/update-progress/", data)
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        # Verify history was created
        history = VideoWatchHistory.objects.filter(
            user=self.user, episode=self.episode
        ).first()
        self.assertIsNotNone(history)
        self.assertEqual(history.watch_duration, 60)

    def test_update_watch_progress_missing_data(self):
        """Test updating progress with missing data"""
        response = self.client.post("/user_progress/update-progress/", {})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class SavedEpisodeAPITestCase(TestCase):
    """Test saved episode API endpoints"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.client.force_authenticate(user=self.user)

        # Create test episode
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="Test description",
            is_active=True,
        )
        self.show.genres.add(self.genre)

        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
        )

    def test_get_saved_episodes_success(self):
        """Test getting saved episodes"""
        SavedEpisode.objects.create(user=self.user, episode=self.episode)

        response = self.client.get("/user_progress/saved-episodes/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertGreater(len(response.data), 0)

    def test_save_episode_success(self):
        """Test saving an episode"""
        data = {"episode_id": self.episode.id}
        response = self.client.post("/user_progress/save-episode/", data)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        # Verify episode was saved
        saved = SavedEpisode.objects.filter(
            user=self.user, episode=self.episode
        ).exists()
        self.assertTrue(saved)

    def test_save_episode_already_saved(self):
        """Test saving an already saved episode"""
        SavedEpisode.objects.create(user=self.user, episode=self.episode)

        data = {"episode_id": self.episode.id}
        response = self.client.post("/user_progress/save-episode/", data)
        # Should handle gracefully
        self.assertIn(
            response.status_code, [status.HTTP_200_OK, status.HTTP_201_CREATED]
        )

    def test_unsave_episode_success(self):
        """Test unsaving an episode"""
        SavedEpisode.objects.create(user=self.user, episode=self.episode)

        response = self.client.delete(
            f"/user_progress/unsave-episode/{self.episode.id}/"
        )
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)

        # Verify episode was unsaved
        saved = SavedEpisode.objects.filter(
            user=self.user, episode=self.episode
        ).exists()
        self.assertFalse(saved)


class EpisodeUnlockAPITestCase(TestCase):
    """Test episode unlock API endpoints"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.coin_account = UserCoin.objects.create(user=self.user, balance=100)
        self.client.force_authenticate(user=self.user)

        # Create test episode
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="Test description",
            is_active=True,
        )
        self.show.genres.add(self.genre)

        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
            coin_price=50,
        )

    def test_unlock_episode_success(self):
        """Test unlocking an episode with coins"""
        data = {"episode_id": self.episode.id}
        response = self.client.post("/user_progress/unlock-episode/", data)
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        # Verify episode was unlocked
        unlocked = UserEpisodeUnlock.objects.filter(
            user=self.user, episode=self.episode
        ).exists()
        self.assertTrue(unlocked)

        # Verify coins were deducted
        self.coin_account.refresh_from_db()
        self.assertEqual(self.coin_account.balance, 50)

    def test_unlock_episode_insufficient_coins(self):
        """Test unlocking with insufficient coins"""
        self.coin_account.balance = 10
        self.coin_account.save()

        data = {"episode_id": self.episode.id}
        response = self.client.post("/user_progress/unlock-episode/", data)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unlock_episode_already_unlocked(self):
        """Test unlocking an already unlocked episode"""
        UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.episode,
            unlock_method="coins",
            coins_spent=50,
        )

        data = {"episode_id": self.episode.id}
        response = self.client.post("/user_progress/unlock-episode/", data)
        # Should handle gracefully
        self.assertIn(
            response.status_code, [status.HTTP_200_OK, status.HTTP_400_BAD_REQUEST]
        )

    def test_check_episode_access_unlocked(self):
        """Test checking access for unlocked episode"""
        UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.episode,
            unlock_method="coins",
            coins_spent=50,
        )

        response = self.client.get(f"/user_progress/check-access/{self.episode.id}/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data.get("has_access", False))

    def test_check_episode_access_locked(self):
        """Test checking access for locked episode"""
        response = self.client.get(f"/user_progress/check-access/{self.episode.id}/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data.get("has_access", True))
