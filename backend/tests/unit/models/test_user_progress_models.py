"""
Unit tests for user progress models to improve coverage
"""

from django.contrib.auth import get_user_model
from django.test import TestCase

from contents.models import Episode, Genre, Show
from user_progress.models import SavedEpisode, UserEpisodeUnlock, VideoWatchHistory

User = get_user_model()


class VideoWatchHistoryModelTestCase(TestCase):
    """Test VideoWatchHistory model methods"""

    def setUp(self):
        """Set up test data"""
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
            is_active=True,
        )
        self.show.genres.add(self.genre)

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
            watch_duration=60,
            total_duration=120,
            watch_percentage=50.0,
        )
        self.assertEqual(history.user, self.user)
        self.assertEqual(history.episode, self.episode)
        self.assertEqual(history.watch_percentage, 50.0)

    def test_watch_history_str(self):
        """Test watch history string representation"""
        history = VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration=60,
            total_duration=120,
            watch_percentage=50.0,
        )
        self.assertIn("testuser", str(history))
        self.assertIn("Episode 1", str(history))

    def test_update_watch_progress(self):
        """Test updating watch progress"""
        history = VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration=30,
            total_duration=120,
            watch_percentage=25.0,
        )

        # Update progress
        history.watch_duration = 90
        history.watch_percentage = 75.0
        history.save()

        history.refresh_from_db()
        self.assertEqual(history.watch_duration, 90)
        self.assertEqual(history.watch_percentage, 75.0)

    def test_complete_video(self):
        """Test completing video watch"""
        history = VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration=120,
            total_duration=120,
            watch_percentage=100.0,
        )
        self.assertEqual(history.watch_percentage, 100.0)

    def test_get_user_watch_history(self):
        """Test getting user watch history"""
        # Create multiple history entries
        for i in range(5):
            VideoWatchHistory.objects.create(
                user=self.user,
                episode=self.episode,
                watch_duration=60,
                total_duration=120,
                watch_percentage=50.0,
            )

        history = VideoWatchHistory.objects.filter(user=self.user)
        self.assertEqual(history.count(), 5)

    def test_get_episode_watch_history(self):
        """Test getting episode watch history"""
        VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration=60,
            total_duration=120,
            watch_percentage=50.0,
        )

        history = VideoWatchHistory.objects.filter(episode=self.episode)
        self.assertEqual(history.count(), 1)


class SavedEpisodeModelTestCase(TestCase):
    """Test SavedEpisode model methods"""

    def setUp(self):
        """Set up test data"""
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
            is_active=True,
        )
        self.show.genres.add(self.genre)

        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
        )

    def test_save_episode(self):
        """Test saving an episode"""
        saved = SavedEpisode.objects.create(
            user=self.user,
            episode=self.episode,
        )
        self.assertEqual(saved.user, self.user)
        self.assertEqual(saved.episode, self.episode)

    def test_saved_episode_str(self):
        """Test saved episode string representation"""
        saved = SavedEpisode.objects.create(
            user=self.user,
            episode=self.episode,
        )
        self.assertIn("testuser", str(saved))
        self.assertIn("Episode 1", str(saved))

    def test_unsave_episode(self):
        """Test unsaving an episode"""
        saved = SavedEpisode.objects.create(
            user=self.user,
            episode=self.episode,
        )
        saved_id = saved.id

        saved.delete()

        with self.assertRaises(SavedEpisode.DoesNotExist):
            SavedEpisode.objects.get(id=saved_id)

    def test_get_user_saved_episodes(self):
        """Test getting user saved episodes"""
        # Create multiple saved episodes
        for i in range(3):
            episode = Episode.objects.create(
                show=self.show,
                title=f"Episode {i+1}",
                episode_number=i + 1,
                video_duration=120,
            )
            SavedEpisode.objects.create(
                user=self.user,
                episode=episode,
            )

        saved = SavedEpisode.objects.filter(user=self.user)
        self.assertEqual(saved.count(), 3)

    def test_check_episode_is_saved(self):
        """Test checking if episode is saved"""
        SavedEpisode.objects.create(
            user=self.user,
            episode=self.episode,
        )

        is_saved = SavedEpisode.objects.filter(
            user=self.user,
            episode=self.episode,
        ).exists()
        self.assertTrue(is_saved)


class UserEpisodeUnlockModelTestCase(TestCase):
    """Test UserEpisodeUnlock model methods"""

    def setUp(self):
        """Set up test data"""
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

        # Create another episode for subscription unlock
        episode2 = Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
            video_duration=120,
        )
        unlock2 = UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=episode2,
            unlock_method="subscription",
        )
        self.assertEqual(unlock2.unlock_method, "subscription")

    def test_get_user_unlocked_episodes(self):
        """Test getting user unlocked episodes"""
        # Create and unlock multiple episodes
        for i in range(3):
            episode = Episode.objects.create(
                show=self.show,
                title=f"Episode {i+1}",
                episode_number=i + 1,
                video_duration=120,
                coin_price=50,
            )
            UserEpisodeUnlock.objects.create(
                user=self.user,
                episode=episode,
                unlock_method="coins",
                coins_spent=50,
            )

        unlocked = UserEpisodeUnlock.objects.filter(user=self.user)
        self.assertEqual(unlocked.count(), 3)
