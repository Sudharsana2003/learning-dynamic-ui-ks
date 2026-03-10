"""
Tests for Cloudflare Stream integration and utilities
"""

import os
from unittest.mock import MagicMock, patch

import pytest

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

from contents.cloudflare_utils import (
    CloudflareStreamClient,
    create_authenticated_stream_url,
    get_episode_metadata,
    get_stream_urls,
)
from contents.models import Episode, EpisodeMetadata, Genre, Show
from language.models import Language

User = get_user_model()


# Test settings for Cloudflare
CLOUDFLARE_TEST_SETTINGS = {
    "CLOUDFLARE_ACCOUNT_ID": "test-account-id",
    "CLOUDFLARE_API_TOKEN": "test-api-token",
    "CLOUDFLARE_STREAM_SIGNING_KEY_ID": "test-key-id",
    "CLOUDFLARE_STREAM_SIGNING_KEY": "test-signing-key",
}


@override_settings(**CLOUDFLARE_TEST_SETTINGS)
class CloudflareStreamClientTest(TestCase):
    """Test CloudflareStreamClient functionality using official SDK"""

    def setUp(self):
        """Create test data"""
        self.language, _ = Language.objects.get_or_create(
            code="hi", defaults={"name": "Hindi"}
        )
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)
        self.episode = Episode.objects.create(
            show=self.show,
            title="Test Episode",
            episode_number=1,
            cloudflare_video_id="test-video-123",
            cloudflare_processing_status="ready",
            is_active=True,
        )

    @patch("contents.cloudflare_utils.Cloudflare")
    def test_client_initialization(self, mock_cloudflare_class):
        """Test that client initializes correctly"""
        client = CloudflareStreamClient()
        self.assertIsNotNone(client)

    @patch("contents.cloudflare_utils.Cloudflare")
    def test_create_direct_upload(self, mock_cloudflare_class):
        """Test creating direct upload URL for video upload using official SDK"""
        # Mock the Cloudflare SDK response
        mock_client = MagicMock()
        mock_cloudflare_class.return_value = mock_client

        mock_result = MagicMock()
        mock_result.uid = "test-video-456"
        mock_result.upload_url = "https://upload.cloudflarestream.com/test-video-456"
        mock_result.scheduled_deletion = None
        mock_result.watermark = None

        mock_client.stream.direct_upload.create.return_value = mock_result

        # Create a new client instance for testing
        client = CloudflareStreamClient()

        result = client.create_direct_upload(max_duration_seconds=3600)

        # Result is now a CloudflareResponse
        self.assertTrue(result.success)
        self.assertIn("uploadURL", result.data)
        self.assertIn("uid", result.data)
        self.assertEqual(result.data["uid"], "test-video-456")
        self.assertEqual(
            result.data["uploadURL"],
            "https://upload.cloudflarestream.com/test-video-456",
        )

        # Verify SDK was called with correct parameters
        mock_client.stream.direct_upload.create.assert_called_once()

    @patch("contents.cloudflare_utils.create_signed_token")
    @patch("contents.cloudflare_utils.Cloudflare")
    def test_create_signed_url(self, mock_cloudflare_class, mock_create_token):
        """Test creating signed URL for video streaming"""
        # Mock the Cloudflare SDK
        mock_client = MagicMock()
        mock_cloudflare_class.return_value = mock_client

        # Mock the create_signed_token function to return a test token
        mock_create_token.return_value = "test-signed-token-123"

        client = CloudflareStreamClient()
        result = client.create_signed_url("test-video-123", expires_in=1800)

        # Result is now a CloudflareResponse
        self.assertTrue(result.success)
        self.assertIn("url", result.data)
        # The signed URL uses the token as the path component
        self.assertIn("test-signed-token-123", result.data["url"])
        self.assertIn("videodelivery.net", result.data["url"])

    @patch("contents.cloudflare_utils.Cloudflare")
    def test_get_video_details(self, mock_cloudflare_class):
        """Test retrieving video details using official SDK"""
        # Mock the Cloudflare SDK response
        mock_client = MagicMock()
        mock_cloudflare_class.return_value = mock_client

        mock_result = MagicMock()
        mock_result.uid = "test-video-123"
        mock_result.duration = 120.5
        mock_result.created = "2024-01-01T00:00:00Z"
        mock_result.modified = "2024-01-01T01:00:00Z"
        mock_result.status = MagicMock()
        mock_result.status.state = "ready"
        mock_result.meta = {"name": "test-video.mp4"}
        mock_result.require_signed_urls = False
        mock_result.playback = MagicMock()
        mock_result.playback.hls = (
            "https://videodelivery.net/test-video-123/manifest/video.m3u8"
        )
        mock_result.playback.dash = (
            "https://videodelivery.net/test-video-123/manifest/video.mpd"
        )
        mock_result.thumbnail = (
            "https://videodelivery.net/test-video-123/thumbnails/thumbnail.jpg"
        )
        mock_result.input = MagicMock()
        mock_result.input.width = 1920
        mock_result.input.height = 1080
        mock_client.stream.get.return_value = mock_result

        client = CloudflareStreamClient()
        result = client.get_video_details("test-video-123")

        # Result is now a CloudflareResponse
        self.assertTrue(result.success)
        self.assertEqual(result.data["uid"], "test-video-123")
        self.assertEqual(result.data["duration"], 120.5)
        mock_client.stream.get.assert_called_once()

    @patch("contents.cloudflare_utils.Cloudflare")
    def test_delete_video(self, mock_cloudflare_class):
        """Test deleting video from Cloudflare Stream using official SDK"""
        # Mock the Cloudflare SDK response
        mock_client = MagicMock()
        mock_cloudflare_class.return_value = mock_client

        # Mock successful deletion (returns None on success)
        mock_client.stream.delete.return_value = None

        client = CloudflareStreamClient()
        result = client.delete_video("test-video-123")

        # Result is now a CloudflareResponse
        self.assertTrue(result.success)
        mock_client.stream.delete.assert_called_once()


@override_settings(**CLOUDFLARE_TEST_SETTINGS)
class CloudflareUtilsTest(TestCase):
    """Test utility functions for Cloudflare integration"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        # Create test data
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="+919876543210"
        )

        self.language, _ = Language.objects.get_or_create(
            code="hi", defaults={"name": "Hindi"}
        )
        self.english, _ = Language.objects.get_or_create(
            code="en", defaults={"name": "English"}
        )
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)

        self.episode = Episode.objects.create(
            show=self.show,
            title="Test Episode",
            episode_number=1,
            cloudflare_video_id="test-video-123",
            cloudflare_processing_status="ready",
            is_active=True,
        )

        # Create metadata
        self.metadata = EpisodeMetadata.objects.create(
            episode=self.episode,
            duration_seconds=1800,
        )

    def test_get_stream_urls_security_enforcement(self):
        """Test that get_stream_urls only returns safe URLs"""
        result = get_stream_urls(self.episode)

        self.assertIsNotNone(result)
        # Ensure no direct streaming URLs are returned
        self.assertIsNone(result["hls"])
        self.assertIsNone(result["mp4"])
        self.assertIsNone(result["embed"])

        # But thumbnails should be available
        self.assertIsNotNone(result["thumbnail"])
        self.assertIsNotNone(result["poster"])

    @patch("contents.cloudflare_utils.Cloudflare")
    def test_get_episode_metadata(self, mock_cloudflare_class):
        """Test getting comprehensive episode metadata"""
        # Mock the Cloudflare SDK
        mock_client = MagicMock()
        mock_cloudflare_class.return_value = mock_client

        mock_result = MagicMock()
        mock_result.uid = "test-video-123"
        mock_result.duration = 1800
        mock_result.created = "2024-01-01T00:00:00Z"
        mock_result.modified = "2024-01-01T01:00:00Z"
        mock_result.status = MagicMock()
        mock_result.status.state = "ready"
        mock_result.meta = {}
        mock_result.require_signed_urls = False
        mock_result.playback = MagicMock()
        mock_result.playback.hls = (
            "https://videodelivery.net/test-video-123/manifest/video.m3u8"
        )
        mock_result.playback.dash = None
        mock_result.thumbnail = None
        mock_result.input = MagicMock()
        mock_result.input.width = 1920
        mock_result.input.height = 1080
        mock_client.stream.get.return_value = mock_result

        result = get_episode_metadata(self.episode)

        self.assertIsNotNone(result)
        self.assertEqual(result["episode_id"], self.episode.id)

    def test_get_episode_metadata_no_cloudflare_id(self):
        """Test metadata retrieval for episode without Cloudflare ID"""
        self.episode.cloudflare_video_id = None
        self.episode.save()

        result = get_episode_metadata(self.episode)

        # API changed - now returns basic metadata even without cloudflare_video_id
        # (to support audio-track-only videos)
        self.assertIsNotNone(result)
        self.assertEqual(result["episode_id"], self.episode.id)
        self.assertIsNone(result["cloudflare_video_id"])
        self.assertFalse(result["is_streamable"])

    @patch("contents.cloudflare_utils.create_signed_token")
    @patch("contents.cloudflare_utils.Cloudflare")
    def test_create_authenticated_stream_url(
        self, mock_cloudflare_class, mock_create_token
    ):
        """Test creating authenticated streaming URL"""
        # Mock the Cloudflare SDK
        mock_client = MagicMock()
        mock_cloudflare_class.return_value = mock_client

        # Mock the create_signed_token function
        mock_create_token.return_value = "test-signed-token-123"

        # API changed - no user/request/language_code params
        result = create_authenticated_stream_url(
            episode=self.episode,
            expires_in=1800,
        )

        self.assertIsNotNone(result)
        # The signed URL uses the token as the path component
        self.assertIn("test-signed-token-123", result)
        self.assertIn("videodelivery.net", result)
        mock_create_token.assert_called_once()

    def test_episode_is_streamable_property(self):
        """Test episode's is_streamable property"""
        # Should be streamable with valid cloudflare_video_id and ready status
        self.assertTrue(self.episode.is_streamable)

        # Should not be streamable without cloudflare_video_id
        self.episode.cloudflare_video_id = None
        self.episode.save()
        self.assertFalse(self.episode.is_streamable)

        # Should not be streamable if not ready
        self.episode.cloudflare_video_id = "test-video-123"
        self.episode.cloudflare_processing_status = "processing"
        self.episode.save()
        self.assertFalse(self.episode.is_streamable)

    def test_episode_metadata(self):
        """Test episode metadata"""
        # Episodes support standard video metadata
        self.assertIsNotNone(self.metadata.episode)
        self.assertEqual(self.metadata.episode.title, "Test Episode")

    def test_episode_metadata_availability(self):
        """Test episode metadata availability"""
        # Episode metadata should be accessible
        self.assertIsNotNone(self.metadata.episode)


@override_settings(**CLOUDFLARE_TEST_SETTINGS)
class VideoStreamingIntegrationTest(TestCase):
    """Integration tests for video streaming workflow"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        # Create complete test scenario
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="+919876543210"
        )

        self.language, _ = Language.objects.get_or_create(
            code="hi", defaults={"name": "Hindi"}
        )
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)

        self.episode = Episode.objects.create(
            show=self.show,
            title="Test Episode",
            episode_number=1,
            cloudflare_video_id="test-video-123",
            cloudflare_processing_status="ready",
            is_active=True,
            coin_cost=50,
        )

    @patch("contents.cloudflare_utils.create_signed_token")
    @patch("contents.cloudflare_utils.Cloudflare")
    def test_full_streaming_workflow(self, mock_cloudflare_class, mock_create_token):
        """Test complete video streaming workflow from metadata to URL generation"""
        # Mock the Cloudflare SDK
        mock_client = MagicMock()
        mock_cloudflare_class.return_value = mock_client

        mock_result = MagicMock()
        mock_result.uid = "test-video-123"
        mock_result.duration = 1800
        mock_result.created = "2024-01-01T00:00:00Z"
        mock_result.modified = "2024-01-01T01:00:00Z"
        mock_result.status = MagicMock()
        mock_result.status.state = "ready"
        mock_result.meta = {}
        mock_result.require_signed_urls = False
        mock_result.playback = MagicMock()
        mock_result.playback.hls = (
            "https://videodelivery.net/test-video-123/manifest/video.m3u8"
        )
        mock_result.playback.dash = None
        mock_result.thumbnail = None
        mock_result.input = MagicMock()
        mock_result.input.width = 1920
        mock_result.input.height = 1080
        mock_client.stream.get.return_value = mock_result

        # Mock the create_signed_token function
        mock_create_token.return_value = "test-token-123"

        # Test metadata retrieval
        metadata = get_episode_metadata(self.episode)
        self.assertIsNotNone(metadata)
        self.assertEqual(metadata["episode_id"], self.episode.id)

        # Test authenticated URL generation (simplified API)
        stream_url = create_authenticated_stream_url(
            episode=self.episode,
            expires_in=1800,
        )

        self.assertIsNotNone(stream_url)
        # The signed URL uses the token as the path component
        self.assertIn("test-token-123", stream_url)
        self.assertIn("videodelivery.net", stream_url)


# --- Integration test for real Cloudflare API (not mocked) ---


@pytest.mark.django_db
@pytest.mark.skipif(
    not os.environ.get("CLOUDFLARE_INTEGRATION"),
    reason="Set CLOUDFLARE_INTEGRATION=1 to run real Cloudflare integration test.",
)
def test_cloudflare_create_direct_upload_real():
    """
    Integration test: Actually call Cloudflare API to create a direct upload URL.
    Requires valid Cloudflare credentials in Django settings or .env.
    """
    from contents.cloudflare_utils import CloudflareStreamClient

    client = CloudflareStreamClient()
    result = client.create_direct_upload(max_duration_seconds=60)
    assert result.success
    assert "uploadURL" in result.data
    assert result.data["uploadURL"].startswith("https://")
    assert result.data.get("uid")
