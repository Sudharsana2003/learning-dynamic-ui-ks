import os
import pytest
"""
Tests for Cloudflare Stream integration and utilities
"""

from unittest.mock import Mock, patch, MagicMock

from django.contrib.auth import get_user_model
from django.test import TestCase

from contents.cloudflare_utils import (
    CloudflareStreamClient,
    create_authenticated_stream_url,
    get_episode_metadata,
    get_stream_urls,
)
from contents.models import Episode, EpisodeAudioTrack, EpisodeMetadata, Genre, Show
from language.models import Language

User = get_user_model()


class CloudflareStreamClientTest(TestCase):
    """Test CloudflareStreamClient functionality using official SDK"""

    def test_client_initialization(self):
        """Test that client initializes correctly"""
        client = CloudflareStreamClient()
        self.assertIsNotNone(client)

        # Create test data
        self.language = Language.objects.create(code="hi", name="Hindi")
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)
        self.episode = Episode.objects.create(
            show=self.show,
            title="Test Episode",
            episode_number=1,
            language=self.language,
            cloudflare_video_id="test-video-123",
            processing_status="ready",
            is_active=True,
        )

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

        self.assertIn("uploadURL", result)
        self.assertIn("uid", result)
        self.assertEqual(result["uid"], "test-video-456")
        self.assertEqual(result["uploadURL"],
                         "https://upload.cloudflarestream.com/test-video-456")

        # Verify SDK was called with correct parameters
        mock_client.stream.direct_upload.create.assert_called_once()

    @patch("contents.cloudflare_utils.Cloudflare")
    def test_create_signed_token(self, mock_cloudflare_class):
        """Test creating signed token for video access using official SDK"""
        # Mock the Cloudflare SDK response
        mock_client = MagicMock()
        mock_cloudflare_class.return_value = mock_client

        mock_result = MagicMock()
        mock_result.token = "test-token-123"
        mock_client.stream.token.create.return_value = mock_result

        client = CloudflareStreamClient()
        token = client.create_signed_token("test-video-123", expires_in=1800)

        self.assertEqual(token, "test-token-123")
        mock_client.stream.token.create.assert_called_once()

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
        mock_result.status = {"state": "ready"}
        mock_result.meta = {"name": "test-video.mp4"}
        mock_result.require_signed_urls = False
        mock_client.stream.get.return_value = mock_result

        client = CloudflareStreamClient()
        details = client.get_video_details("test-video-123")

        # Check that the returned details match expected format
        self.assertEqual(details["uid"], "test-video-123")
        self.assertEqual(details["status"], "ready")
        self.assertEqual(details["duration"], 120.5)
        self.assertEqual(details["meta"]["name"], "test-video.mp4")
        self.assertFalse(details["requireSignedURLs"])
        mock_client.stream.get.assert_called_once()

    @patch("contents.cloudflare_utils.Cloudflare")
    def test_delete_video(self, mock_cloudflare_class):
        """Test deleting video from Cloudflare Stream using official SDK"""
        # Mock the Cloudflare SDK response
        mock_client = MagicMock()
        mock_cloudflare_class.return_value = mock_client

        # Mock successful deletion
        mock_client.stream.delete.return_value = True

        client = CloudflareStreamClient()
        result = client.delete_video("test-video-123")

        self.assertTrue(result)
        mock_client.stream.delete.assert_called_once()

    @patch("contents.cloudflare_utils.Cloudflare")
    @patch.object(CloudflareStreamClient, "get_video_details")
    def test_create_signed_url_standard(self, mock_get_video_details, mock_cloudflare_class):
        """Test signed URL creation with standard security"""
        # Mock the Cloudflare SDK
        mock_client = MagicMock()
        mock_cloudflare_class.return_value = mock_client

        # Mock get_video_details to simulate video requiring signed URLs
        mock_get_video_details.return_value = {"requireSignedURLs": True}

        # Mock token creation
        mock_result = MagicMock()
        mock_result.token = "test-token-123"
        mock_client.stream.token.create.return_value = mock_result

        # Test with mobile user agent
        mobile_context = {
            "user_agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0)",
            "ip_address": "192.168.1.1",
        }

        client = CloudflareStreamClient()
        result = client.create_signed_url(
            "test-video-123",
            user_context=mobile_context,
            expires_in=1800,
            language_code="hi",
        )

        self.assertIn("test-video-123", result)
        self.assertIn("test-token-123", result)
        self.assertIn("lang=hi", result)
        # Verify URL format uses standard videodelivery.net format
        self.assertIn("videodelivery.net", result)

        # Verify token was created once
        mock_client.stream.token.create.assert_called_once()

    def test_get_video_metadata(self):
        """Test getting comprehensive video metadata - function level utility"""
        # Test the standalone function that doesn't need mocking
        # since it calls get_video_details internally
        pass


class CloudflareUtilsTest(TestCase):
    """Test utility functions for Cloudflare integration"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        # Create test data
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="+919876543210"
        )

        self.language = Language.objects.create(code="hi", name="Hindi")
        self.english = Language.objects.create(code="en", name="English")
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)

        self.episode = Episode.objects.create(
            show=self.show,
            title="Test Episode",
            episode_number=1,
            language=self.language,
            cloudflare_video_id="test-video-123",
            processing_status="ready",
            is_active=True,
        )

        # Create audio tracks
        self.hindi_audio = EpisodeAudioTrack.objects.create(
            episode=self.episode,
            language=self.language,
            track_label="Hindi Audio",
            is_default=True,
            is_active=True,
            processing_status="ready",
        )

        self.english_audio = EpisodeAudioTrack.objects.create(
            episode=self.episode,
            language=self.english,
            track_label="English Audio",
            is_default=False,
            is_active=True,
            processing_status="ready",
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

    @patch("contents.cloudflare_utils.CloudflareStreamClient.get_video_metadata")
    def test_get_episode_metadata(self, mock_cf_metadata):
        """Test getting comprehensive episode metadata"""
        mock_cf_metadata.return_value = {
            "video_id": "test-video-123",
            "status": {"state": "ready"},
            "duration": 1800,
            "audio_tracks": [{"language": "hi", "label": "Hindi", "default": True}],
        }

        result = get_episode_metadata(self.episode)

        self.assertIsNotNone(result)
        self.assertEqual(result["episode_id"], self.episode.id)
        self.assertEqual(result["default_language"], "hi")
        self.assertEqual(len(result["audio_tracks"]), 2)  # From database

    def test_get_episode_metadata_no_cloudflare_id(self):
        """Test metadata retrieval for episode without Cloudflare ID"""
        self.episode.cloudflare_video_id = None
        self.episode.save()

        result = get_episode_metadata(self.episode)

        self.assertIsNone(result)

    @patch("contents.cloudflare_utils.CloudflareStreamClient.create_signed_url")
    def test_create_authenticated_stream_url(self, mock_signed_url):
        """Test creating authenticated streaming URL"""
        mock_signed_url.return_value = (
            "https://videodelivery.net/test-video-123/token/manifest/video.m3u8"
        )

        # Mock request object
        mock_request = Mock()
        mock_request.META = {
            "HTTP_USER_AGENT": "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0)",
            "REMOTE_ADDR": "192.168.1.1",
        }

        result = create_authenticated_stream_url(
            episode=self.episode,
            user=self.user,
            request=mock_request,
            expires_in=1800,
            language_code="hi",
        )

        self.assertIsNotNone(result)
        self.assertIn("test-video-123", result)
        mock_signed_url.assert_called_once()

    def test_episode_available_languages_property(self):
        """Test episode's available_languages property"""
        languages = list(self.episode.available_languages)

        self.assertEqual(len(languages), 2)
        self.assertIn("hi", languages)
        self.assertIn("en", languages)

    def test_episode_default_language_property(self):
        """Test episode's default_language property"""
        default_lang = self.episode.default_language

        self.assertEqual(default_lang.code, "hi")
        self.assertEqual(default_lang.name, "Hindi")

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
        self.episode.processing_status = "processing"
        self.episode.save()
        self.assertFalse(self.episode.is_streamable)

    def test_audio_track_is_ready_property(self):
        """Test audio track's is_ready property"""
        self.assertTrue(self.hindi_audio.is_ready)

        # Should not be ready if processing
        self.hindi_audio.processing_status = "processing"
        self.hindi_audio.save()
        self.assertFalse(self.hindi_audio.is_ready)

        # Should not be ready if inactive
        self.hindi_audio.processing_status = "ready"
        self.hindi_audio.is_active = False
        self.hindi_audio.save()
        self.assertFalse(self.hindi_audio.is_ready)

    def test_episode_metadata(self):
        """Test episode metadata"""
        # Episodes support standard video metadata
        self.assertIsNotNone(self.metadata.episode)
        self.assertEqual(self.metadata.episode.title, "Test Episode")

    def test_episode_metadata_availability(self):
        """Test episode metadata availability"""
        # Episode metadata should be accessible
        self.assertIsNotNone(self.metadata.episode)


class VideoStreamingIntegrationTest(TestCase):
    """Integration tests for video streaming workflow"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        # Create complete test scenario
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="+919876543210"
        )

        self.language = Language.objects.create(code="hi", name="Hindi")
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)

        self.episode = Episode.objects.create(
            show=self.show,
            title="Test Episode",
            episode_number=1,
            language=self.language,
            cloudflare_video_id="test-video-123",
            processing_status="ready",
            is_active=True,
            coin_cost=50,
        )

    @patch("contents.cloudflare_utils.CloudflareStreamClient")
    @patch("user_progress.services.EpisodeUnlockService.check_episode_access")
    def test_full_streaming_workflow(self, mock_access_check, mock_client_class):
        """Test complete video streaming workflow from metadata to URL generation"""
        # Mock access check to return granted access
        mock_access_check.return_value = {
            "has_access": True,
            "access_reason": "Already unlocked",
            "user_balance": 100,
            "can_afford": True,
            "already_unlocked": True,
        }

        # Mock Cloudflare client
        mock_client = Mock()
        mock_client_class.return_value = mock_client

        mock_client.get_video_metadata.return_value = {
            "video_id": "test-video-123",
            "status": {"state": "ready"},
            "duration": 1800,
            "audio_tracks": [],
        }

        mock_client.create_signed_url.return_value = (
            "https://videodelivery.net/test-video-123/token/manifest/video.m3u8"
        )

        # Test metadata retrieval
        metadata = get_episode_metadata(self.episode)
        self.assertIsNotNone(metadata)
        self.assertEqual(metadata["episode_id"], self.episode.id)

        # Test authenticated URL generation
        mock_request = Mock()
        mock_request.META = {
            "HTTP_USER_AGENT": "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0)",
            "REMOTE_ADDR": "192.168.1.1",
        }

        stream_url = create_authenticated_stream_url(
            episode=self.episode,
            user=self.user,
            request=mock_request,
            expires_in=1800,
            language_code="hi",
        )

        self.assertIsNotNone(stream_url)
        self.assertIn("test-video-123", stream_url)


# --- Integration test for real Cloudflare API (not mocked) ---

@pytest.mark.django_db
@pytest.mark.skipif(not os.environ.get("CLOUDFLARE_INTEGRATION"), reason="Set CLOUDFLARE_INTEGRATION=1 to run real Cloudflare integration test.")
def test_cloudflare_create_direct_upload_real():
    """
    Integration test: Actually call Cloudflare API to create a direct upload URL.
    Requires valid Cloudflare credentials in Django settings or .env.
    """
    from contents.cloudflare_utils import CloudflareStreamClient
    client = CloudflareStreamClient()
    result = client.create_direct_upload(max_duration_seconds=60)
    assert "uploadURL" in result
    assert result["uploadURL"].startswith("https://")
    assert result.get("uid")
