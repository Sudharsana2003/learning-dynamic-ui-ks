"""
Unit tests for Episode model methods
"""

from django.contrib.auth import get_user_model
from django.test import TestCase

from contents.models import Episode, Genre, Show
from user_progress.models import UserEpisodeUnlock

User = get_user_model()


class EpisodeModelTestCase(TestCase):
    """Test Episode model methods"""

    def setUp(self):
        """Set up test data"""
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="Test description",
            is_active=True,
        )
        self.show.genres.add(self.genre)

        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )

    def test_episode_str_representation(self):
        """Test episode string representation"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
        )
        self.assertEqual(str(episode), "Test Show - Episode 1")

    def test_is_locked_free_episode(self):
        """Test is_locked for free episode"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
            coin_price=0,  # Free episode
        )
        self.assertFalse(episode.is_locked)

    def test_is_locked_paid_episode(self):
        """Test is_locked for paid episode"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
            coin_price=50,  # Paid episode
        )
        self.assertTrue(episode.is_locked)

    def test_is_unlocked_by_user_true(self):
        """Test is_unlocked_by for unlocked episode"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
            coin_price=50,
        )

        # Unlock the episode
        UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=episode,
            unlock_method="coins",
            coins_spent=50,
        )

        self.assertTrue(episode.is_unlocked_by(self.user))

    def test_is_unlocked_by_user_false(self):
        """Test is_unlocked_by for locked episode"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
            coin_price=50,
        )

        self.assertFalse(episode.is_unlocked_by(self.user))

    def test_is_unlocked_by_free_episode(self):
        """Test is_unlocked_by for free episode (always unlocked)"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
            coin_price=0,  # Free
        )

        # Free episodes are always unlocked
        self.assertTrue(episode.is_unlocked_by(self.user))

    def test_is_streamable_with_cloudflare(self):
        """Test is_streamable with Cloudflare video"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
            cloudflare_video_id="test_video_id",
            cloudflare_processing_status="ready",
        )
        self.assertTrue(episode.is_streamable)

    def test_is_streamable_with_bunny(self):
        """Test is_streamable with Bunny video"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
            bunny_video_id="test_bunny_id",
            bunny_processing_status="ready",
        )
        self.assertTrue(episode.is_streamable)

    def test_is_streamable_processing(self):
        """Test is_streamable with processing video"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
            cloudflare_video_id="test_video_id",
            cloudflare_processing_status="processing",
        )
        self.assertFalse(episode.is_streamable)

    def test_is_streamable_no_video(self):
        """Test is_streamable with no video"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
        )
        self.assertFalse(episode.is_streamable)

    def test_duration_minutes(self):
        """Test duration_minutes property"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=150,  # 150 seconds = 2.5 minutes
        )
        self.assertEqual(episode.duration_minutes, 2.5)

    def test_duration_minutes_none(self):
        """Test duration_minutes when duration is None"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=None,
        )
        self.assertIsNone(episode.duration_minutes)


class ShowModelTestCase(TestCase):
    """Test Show model methods"""

    def setUp(self):
        """Set up test data"""
        self.genre1 = Genre.objects.create(name="Drama")
        self.genre2 = Genre.objects.create(name="Action")

    def test_show_str_representation(self):
        """Test show string representation"""
        show = Show.objects.create(
            title="Test Show",
            description="Test description",
            is_active=True,
        )
        self.assertEqual(str(show), "Test Show")

    def test_show_episode_count(self):
        """Test episode count for show"""
        show = Show.objects.create(
            title="Test Show",
            description="Test description",
            is_active=True,
        )

        # Create episodes
        Episode.objects.create(
            show=show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
        )
        Episode.objects.create(
            show=show,
            title="Episode 2",
            episode_number=2,
            video_duration=150,
        )

        self.assertEqual(show.episodes.count(), 2)

    def test_show_genres(self):
        """Test show genres many-to-many relationship"""
        show = Show.objects.create(
            title="Test Show",
            description="Test description",
            is_active=True,
        )
        show.genres.add(self.genre1, self.genre2)

        self.assertEqual(show.genres.count(), 2)
        self.assertIn(self.genre1, show.genres.all())
        self.assertIn(self.genre2, show.genres.all())

    def test_active_shows_queryset(self):
        """Test filtering active shows"""
        Show.objects.create(
            title="Active Show",
            description="Active",
            is_active=True,
        )
        Show.objects.create(
            title="Inactive Show",
            description="Inactive",
            is_active=False,
        )

        active_shows = Show.objects.filter(is_active=True)
        self.assertEqual(active_shows.count(), 1)
        self.assertEqual(active_shows.first().title, "Active Show")


class GenreModelTestCase(TestCase):
    """Test Genre model methods"""

    def test_genre_str_representation(self):
        """Test genre string representation"""
        genre = Genre.objects.create(name="Drama")
        self.assertEqual(str(genre), "Drama")

    def test_genre_unique_name(self):
        """Test genre name uniqueness"""
        Genre.objects.create(name="Drama")

        # Attempting to create duplicate should work but be case-sensitive
        genre2 = Genre.objects.create(name="DRAMA")
        self.assertIsNotNone(genre2)
