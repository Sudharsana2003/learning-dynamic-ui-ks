"""
Unit tests for Episode, Show, and Genre models
"""

from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase

from contents.models import Episode, Genre, Show
from user_progress.models import UserEpisodeUnlock

User = get_user_model()


class EpisodeModelTestCase(TestCase):
    """Test Episode model methods"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        """Set up test data"""
        mock_create_user.return_value = True
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="Test description",
            genre=self.genre,
            is_active=True,
        )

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
        # Format is "Show - Episode N: Title"
        self.assertEqual(str(episode), "Test Show - Episode 1: Episode 1")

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

    def test_has_cloudflare_video(self):
        """Test has_cloudflare_video property"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            cloudflare_video_id="test_id",
        )
        self.assertTrue(episode.has_cloudflare_video)

        episode2 = Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
        )
        self.assertFalse(episode2.has_cloudflare_video)

    def test_has_bunny_video(self):
        """Test has_bunny_video property"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            bunny_video_id="test_id",
        )
        self.assertTrue(episode.has_bunny_video)

        episode2 = Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
        )
        self.assertFalse(episode2.has_bunny_video)

    def test_has_any_video(self):
        """Test has_any_video property"""
        # No video
        episode1 = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
        )
        self.assertFalse(episode1.has_any_video)

        # Cloudflare only
        episode2 = Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
            cloudflare_video_id="cf_id",
        )
        self.assertTrue(episode2.has_any_video)

        # Bunny only
        episode3 = Episode.objects.create(
            show=self.show,
            title="Episode 3",
            episode_number=3,
            bunny_video_id="bunny_id",
        )
        self.assertTrue(episode3.has_any_video)

    def test_primary_provider(self):
        """Test primary_provider property"""
        # Cloudflare only
        episode1 = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            cloudflare_video_id="cf_id",
            cloudflare_processing_status="ready",
        )
        self.assertEqual(episode1.primary_provider, "cloudflare")

        # Bunny only
        episode2 = Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
            bunny_video_id="bunny_id",
            bunny_processing_status="ready",
        )
        self.assertEqual(episode2.primary_provider, "bunny")

        # Both - cloudflare takes priority when both ready
        episode3 = Episode.objects.create(
            show=self.show,
            title="Episode 3",
            episode_number=3,
            cloudflare_video_id="cf_id",
            cloudflare_processing_status="ready",
            bunny_video_id="bunny_id",
            bunny_processing_status="ready",
        )
        self.assertEqual(episode3.primary_provider, "cloudflare")

    def test_current_video_id(self):
        """Test current_video_id property"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            cloudflare_video_id="cf_id",
            cloudflare_processing_status="ready",
        )
        self.assertEqual(episode.current_video_id, "cf_id")

    def test_current_processing_status(self):
        """Test current_processing_status property"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            cloudflare_video_id="cf_id",
            cloudflare_processing_status="processing",
        )
        self.assertEqual(episode.current_processing_status, "processing")

    def test_episode_unlock_check(self):
        """Test checking if episode is unlocked by user via UserEpisodeUnlock"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
            coin_cost=50,
        )

        # Not unlocked initially
        is_unlocked = UserEpisodeUnlock.objects.filter(
            user=self.user,
            episode=episode,
        ).exists()
        self.assertFalse(is_unlocked)

        # Unlock the episode
        UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=episode,
            unlock_method="coins",
            coins_spent=50,
        )

        # Now unlocked
        is_unlocked = UserEpisodeUnlock.objects.filter(
            user=self.user,
            episode=episode,
        ).exists()
        self.assertTrue(is_unlocked)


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

    def test_show_genre(self):
        """Test show genre foreign key relationship"""
        show = Show.objects.create(
            title="Test Show",
            description="Test description",
            genre=self.genre1,
            is_active=True,
        )

        self.assertEqual(show.genre, self.genre1)
        self.assertEqual(show.genre.name, "Drama")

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
