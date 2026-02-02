"""
Test script to verify the streaming flow and metadata sync optimization
"""

from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase

from contents.models import Episode, Genre, Show

User = get_user_model()


class StreamingFlowTestCase(TestCase):
    """Test streaming flow optimization and metadata sync"""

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

        # Create test genre and show
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="A test show for streaming flow tests",
            genre=self.genre,
        )

        # Create test episode with Cloudflare video
        self.episode = Episode.objects.create(
            show=self.show,
            title="Test Episode",
            episode_number=1,
            cloudflare_video_id="test-cloudflare-video-id",
            cloudflare_processing_status="ready",
            video_duration=120,
            metadata_synced=False,
            is_active=True,
        )

    def test_episode_is_streamable(self):
        """Test that episode with ready video is streamable"""
        self.assertTrue(self.episode.is_streamable)
        self.assertEqual(self.episode.primary_provider, "cloudflare")
        self.assertEqual(self.episode.current_video_id, "test-cloudflare-video-id")

    def test_episode_not_streamable_without_video(self):
        """Test that episode without video is not streamable"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode No Video",
            episode_number=2,
            is_active=True,
        )
        self.assertFalse(episode.is_streamable)

    def test_episode_not_streamable_when_processing(self):
        """Test that episode with processing video is not streamable"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode Processing",
            episode_number=3,
            cloudflare_video_id="processing-video-id",
            cloudflare_processing_status="processing",
            is_active=True,
        )
        self.assertFalse(episode.is_streamable)

    def test_metadata_invalidation(self):
        """Test the metadata invalidation method"""
        # First sync metadata
        self.episode.metadata_synced = True
        self.episode.save()
        self.assertTrue(self.episode.metadata_synced)

        # Invalidate metadata
        self.episode.invalidate_metadata()
        self.episode.refresh_from_db()

        # Should be False after invalidation
        self.assertFalse(self.episode.metadata_synced)

    def test_streaming_logic_cached_metadata(self):
        """Test the streaming logic with cached metadata"""
        # Set up cached metadata
        self.episode.metadata_synced = True
        self.episode.video_duration = 120
        self.episode.save()

        # Simulate the streaming flow logic
        if not self.episode.metadata_synced:
            # Would sync metadata - but shouldn't happen
            self.fail("Should use cached metadata, not sync")

        video_duration = self.episode.video_duration or 0
        self.assertEqual(video_duration, 120)

        # Calculate safe duration (from the view logic)
        if video_duration > 0:
            safe_duration = min(
                int(video_duration + 600),  # Video length + 10 minutes buffer
                3600,  # Maximum 1 hour regardless
            )
        else:
            safe_duration = 1800  # 30 minutes default

        self.assertEqual(safe_duration, 720)  # 120 + 600 = 720

    def test_safe_duration_calculation_no_duration(self):
        """Test safe duration calculation when duration is unknown"""
        self.episode.video_duration = None
        self.episode.save()

        video_duration = self.episode.video_duration or 0

        if video_duration > 0:
            safe_duration = min(
                int(video_duration + 600),
                3600,
            )
        else:
            safe_duration = 1800  # 30 minutes default

        self.assertEqual(safe_duration, 1800)

    def test_safe_duration_calculation_long_video(self):
        """Test safe duration calculation for long video (capped at 1 hour)"""
        self.episode.video_duration = 3500  # Almost 1 hour
        self.episode.save()

        video_duration = self.episode.video_duration or 0

        if video_duration > 0:
            safe_duration = min(
                int(video_duration + 600),  # 3500 + 600 = 4100
                3600,  # Maximum 1 hour
            )
        else:
            safe_duration = 1800

        self.assertEqual(safe_duration, 3600)  # Capped at 1 hour

    def test_bunny_video_streamable(self):
        """Test that episode with ready Bunny video is streamable"""
        episode = Episode.objects.create(
            show=self.show,
            title="Bunny Episode",
            episode_number=4,
            bunny_video_id="test-bunny-video-id",
            bunny_processing_status="ready",
            is_active=True,
        )
        self.assertTrue(episode.is_streamable)
        self.assertEqual(episode.primary_provider, "bunny")

    def test_primary_provider_cloudflare_priority(self):
        """Test that Cloudflare takes priority when both providers are ready"""
        episode = Episode.objects.create(
            show=self.show,
            title="Dual Provider Episode",
            episode_number=5,
            cloudflare_video_id="cf-video-id",
            cloudflare_processing_status="ready",
            bunny_video_id="bunny-video-id",
            bunny_processing_status="ready",
            is_active=True,
        )
        self.assertTrue(episode.is_streamable)
        self.assertEqual(episode.primary_provider, "cloudflare")

    def test_bunny_only_episode(self):
        """Test episode with only Bunny video"""
        episode = Episode.objects.create(
            show=self.show,
            title="Bunny Only Episode",
            episode_number=6,
            # No cloudflare_video_id
            bunny_video_id="bunny-video-id",
            bunny_processing_status="ready",
            is_active=True,
        )
        self.assertTrue(episode.is_streamable)
        self.assertEqual(episode.primary_provider, "bunny")

    def test_preferred_provider_bunny(self):
        """Test preferred_provider setting to force Bunny"""
        episode = Episode.objects.create(
            show=self.show,
            title="Preferred Bunny Episode",
            episode_number=7,
            cloudflare_video_id="cf-video-id",
            cloudflare_processing_status="ready",
            bunny_video_id="bunny-video-id",
            bunny_processing_status="ready",
            preferred_provider="bunny",
            is_active=True,
        )
        self.assertTrue(episode.is_streamable)
        self.assertEqual(episode.primary_provider, "bunny")
