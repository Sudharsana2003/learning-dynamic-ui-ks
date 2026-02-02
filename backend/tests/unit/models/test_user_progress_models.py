"""
Unit tests for user progress models
"""

from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase

from contents.models import Episode, Genre, Show
from user_progress.models import (
    EpisodeResumeState,
    SavedShow,
    UserEpisodeUnlock,
    VideoWatchHistory,
)

User = get_user_model()


class VideoWatchHistoryModelTestCase(TestCase):
    """Test VideoWatchHistory model methods"""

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

        # Create test content
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="Test description",
            genre=self.genre,
            is_active=True,
        )

        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
        )

    def test_create_watch_history(self):
        """Test creating watch history"""
        history = VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration_seconds=60,
            total_video_duration=120,
            completion_percentage=50.0,
        )
        self.assertEqual(history.user, self.user)
        self.assertEqual(history.episode, self.episode)
        self.assertEqual(history.completion_percentage, 50.0)

    def test_watch_history_str(self):
        """Test watch history string representation"""
        history = VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration_seconds=60,
            total_video_duration=120,
            completion_percentage=50.0,
        )
        self.assertIn("testuser", str(history))
        self.assertIn("Episode 1", str(history))

    def test_update_watch_progress(self):
        """Test updating watch progress"""
        history = VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration_seconds=30,
            total_video_duration=120,
            completion_percentage=25.0,
        )

        # Update progress
        history.watch_duration_seconds = 90
        history.completion_percentage = 75.0
        history.save()

        history.refresh_from_db()
        self.assertEqual(history.watch_duration_seconds, 90)
        self.assertEqual(history.completion_percentage, 75.0)

    def test_complete_video(self):
        """Test completing video watch"""
        history = VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration_seconds=120,
            total_video_duration=120,
            completion_percentage=100.0,
        )
        self.assertEqual(history.completion_percentage, 100.0)
        self.assertTrue(history.completed)

    def test_get_user_watch_history(self):
        """Test getting user watch history"""
        # Create multiple history entries
        for i in range(5):
            VideoWatchHistory.objects.create(
                user=self.user,
                episode=self.episode,
                watch_duration_seconds=60,
                total_video_duration=120,
                completion_percentage=50.0,
            )

        history = VideoWatchHistory.objects.filter(user=self.user)
        self.assertEqual(history.count(), 5)

    def test_get_episode_watch_history(self):
        """Test getting episode watch history"""
        VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration_seconds=60,
            total_video_duration=120,
            completion_percentage=50.0,
        )

        history = VideoWatchHistory.objects.filter(episode=self.episode)
        self.assertEqual(history.count(), 1)

    def test_completed_property(self):
        """Test completed property threshold"""
        # Under threshold
        history1 = VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration_seconds=100,
            total_video_duration=120,
            completion_percentage=89.0,
        )
        self.assertFalse(history1.completed)

        # At threshold
        history2 = VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration_seconds=108,
            total_video_duration=120,
            completion_percentage=90.0,
        )
        self.assertTrue(history2.completed)


class SavedShowModelTestCase(TestCase):
    """Test SavedShow model methods"""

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

        # Create test content
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="Test description",
            genre=self.genre,
            is_active=True,
        )

    def test_save_show(self):
        """Test saving a show"""
        saved = SavedShow.objects.create(
            user=self.user,
            show=self.show,
        )
        self.assertEqual(saved.user, self.user)
        self.assertEqual(saved.show, self.show)

    def test_saved_show_str(self):
        """Test saved show string representation"""
        saved = SavedShow.objects.create(
            user=self.user,
            show=self.show,
        )
        # Check string representation contains user_id and show_id
        self.assertIn(str(self.user.id), str(saved))

    def test_unsave_show(self):
        """Test unsaving a show"""
        saved = SavedShow.objects.create(
            user=self.user,
            show=self.show,
        )
        saved_id = saved.id

        saved.delete()

        with self.assertRaises(SavedShow.DoesNotExist):
            SavedShow.objects.get(id=saved_id)

    def test_get_user_saved_shows(self):
        """Test getting user saved shows"""
        # Create multiple shows
        for i in range(3):
            show = Show.objects.create(
                title=f"Show {i+1}",
                description="Test",
                genre=self.genre,
                is_active=True,
            )
            SavedShow.objects.create(
                user=self.user,
                show=show,
            )

        saved = SavedShow.objects.filter(user=self.user)
        self.assertEqual(saved.count(), 3)

    def test_check_show_is_saved(self):
        """Test checking if show is saved"""
        SavedShow.objects.create(
            user=self.user,
            show=self.show,
        )

        is_saved = SavedShow.objects.filter(
            user=self.user,
            show=self.show,
        ).exists()
        self.assertTrue(is_saved)


class UserEpisodeUnlockModelTestCase(TestCase):
    """Test UserEpisodeUnlock model methods"""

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

        # Create test content
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="Test description",
            genre=self.genre,
            is_active=True,
        )

        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
            coin_cost=50,
        )

    def test_unlock_episode_with_coins(self):
        """Test unlocking episode with coins"""
        unlock = UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.episode,
            unlock_method="coins",
            coins_spent=50,
        )
        self.assertEqual(unlock.user, self.user)
        self.assertEqual(unlock.episode, self.episode)
        self.assertEqual(unlock.unlock_method, "coins")
        self.assertEqual(unlock.coins_spent, 50)

    def test_unlock_episode_str(self):
        """Test unlock episode string representation"""
        unlock = UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.episode,
            unlock_method="coins",
            coins_spent=50,
        )
        self.assertIn("testuser", str(unlock))
        self.assertIn("Episode 1", str(unlock))

    def test_check_episode_unlocked(self):
        """Test checking if episode is unlocked"""
        UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.episode,
            unlock_method="coins",
            coins_spent=50,
        )

        is_unlocked = UserEpisodeUnlock.objects.filter(
            user=self.user,
            episode=self.episode,
        ).exists()
        self.assertTrue(is_unlocked)

    def test_unlock_methods(self):
        """Test different unlock methods"""
        # Test coins unlock
        unlock1 = UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.episode,
            unlock_method="coins",
            coins_spent=50,
        )
        self.assertEqual(unlock1.unlock_method, "coins")

        # Create another episode for free unlock
        episode2 = Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
            video_duration=120,
        )
        unlock2 = UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=episode2,
            unlock_method="free",
        )
        self.assertEqual(unlock2.unlock_method, "free")

        # Test admin unlock
        episode3 = Episode.objects.create(
            show=self.show,
            title="Episode 3",
            episode_number=3,
            video_duration=120,
        )
        unlock3 = UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=episode3,
            unlock_method="admin",
        )
        self.assertEqual(unlock3.unlock_method, "admin")

    def test_get_user_unlocked_episodes(self):
        """Test getting user unlocked episodes"""
        # Create and unlock multiple episodes
        for i in range(3):
            episode = Episode.objects.create(
                show=self.show,
                title=f"Episode {i+2}",
                episode_number=i + 2,
                video_duration=120,
                coin_cost=50,
            )
            UserEpisodeUnlock.objects.create(
                user=self.user,
                episode=episode,
                unlock_method="coins",
                coins_spent=50,
            )

        unlocked = UserEpisodeUnlock.objects.filter(user=self.user)
        self.assertEqual(unlocked.count(), 3)


class EpisodeResumeStateModelTestCase(TestCase):
    """Test EpisodeResumeState model methods"""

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

        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="Test description",
            genre=self.genre,
            is_active=True,
        )

        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
        )

    def test_create_resume_state(self):
        """Test creating resume state"""
        state = EpisodeResumeState.objects.create(
            user=self.user,
            episode=self.episode,
            resume_position_seconds=60.0,
            total_duration_seconds=120.0,
            watch_percentage=50.0,
        )
        self.assertEqual(state.user, self.user)
        self.assertEqual(state.episode, self.episode)
        self.assertEqual(state.resume_position_seconds, 60.0)

    def test_is_resumable_property(self):
        """Test is_resumable property"""
        # Too early (under 5%)
        state1 = EpisodeResumeState.objects.create(
            user=self.user,
            episode=self.episode,
            resume_position_seconds=5.0,
            total_duration_seconds=120.0,
            watch_percentage=4.0,
        )
        self.assertFalse(state1.is_resumable)

        # Resumable (between 5-95%)
        episode2 = Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
            video_duration=120,
        )
        state2 = EpisodeResumeState.objects.create(
            user=self.user,
            episode=episode2,
            resume_position_seconds=60.0,
            total_duration_seconds=120.0,
            watch_percentage=50.0,
        )
        self.assertTrue(state2.is_resumable)

        # Completed (over 95%)
        episode3 = Episode.objects.create(
            show=self.show,
            title="Episode 3",
            episode_number=3,
            video_duration=120,
        )
        state3 = EpisodeResumeState.objects.create(
            user=self.user,
            episode=episode3,
            resume_position_seconds=118.0,
            total_duration_seconds=120.0,
            watch_percentage=98.0,
        )
        self.assertFalse(state3.is_resumable)

    def test_resume_time_formatted(self):
        """Test resume_time_formatted property"""
        state = EpisodeResumeState.objects.create(
            user=self.user,
            episode=self.episode,
            resume_position_seconds=154.0,  # 2:34
            total_duration_seconds=300.0,
            watch_percentage=51.0,
        )
        self.assertEqual(state.resume_time_formatted, "2:34")

    def test_show_property(self):
        """Test show property returns episode's show"""
        state = EpisodeResumeState.objects.create(
            user=self.user,
            episode=self.episode,
            resume_position_seconds=60.0,
            total_duration_seconds=120.0,
        )
        self.assertEqual(state.show, self.show)

    def test_str_representation(self):
        """Test string representation"""
        state = EpisodeResumeState.objects.create(
            user=self.user,
            episode=self.episode,
            resume_position_seconds=60.0,
            total_duration_seconds=120.0,
            watch_percentage=50.0,
        )
        self.assertIn("testuser", str(state))
        self.assertIn("Episode 1", str(state))
