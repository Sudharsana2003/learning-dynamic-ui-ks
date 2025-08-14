"""
Tests for Cloudflare Stream integration and utilities
"""

from unittest.mock import Mock, patch

import requests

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
    """Test CloudflareStreamClient functionality"""

    def setUp(self):
        self.client = CloudflareStreamClient()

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

    @patch("requests.post")
    def test_create_upload_url(self, mock_post):
        """Test creating upload URL for video upload"""
        mock_response = Mock()
        mock_response.raise_for_status = Mock()
        mock_response.json.return_value = {
            "result": {
                "uploadURL": "https://upload.example.com/123",
                "uid": "test-video-123",
            }
        }
        mock_post.return_value = mock_response

        result = self.client.create_upload_url(max_duration_seconds=3600)

        self.assertIn("uploadURL", result)
        self.assertIn("uid", result)
        mock_post.assert_called_once()

    @patch("requests.get")
    def test_get_video_details(self, mock_get):
        """Test getting video details from Cloudflare"""
        mock_response = Mock()
        mock_response.raise_for_status = Mock()
        mock_response.json.return_value = {
            "result": {
                "uid": "test-video-123",
                "status": {"state": "ready"},
                "duration": 1800,
                "size": 1024000,
            }
        }
        mock_get.return_value = mock_response

        result = self.client.get_video_details("test-video-123")

        self.assertEqual(result["uid"], "test-video-123")
        self.assertEqual(result["status"]["state"], "ready")
        mock_get.assert_called_once()

    @patch("requests.delete")
    def test_delete_video(self, mock_delete):
        """Test deleting video from Cloudflare Stream"""
        mock_delete.return_value.status_code = 200

        result = self.client.delete_video("test-video-123")

        self.assertTrue(result)
        mock_delete.assert_called_once()

    @patch("requests.post")
    def test_create_signed_url_mobile_only(self, mock_post):
        """Test signed URL creation with mobile-only restrictions"""
        mock_response = Mock()
        mock_response.raise_for_status = Mock()
        mock_response.json.return_value = {"result": {"token": "test-token-123"}}
        mock_post.return_value = mock_response

        user_context = {
            "user_agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0)",
            "ip_address": "192.168.1.1",
        }

        result = self.client.create_signed_url(
            "test-video-123",
            user_context=user_context,
            expires_in=1800,
            language_code="hi",
        )

        self.assertIn("test-video-123", result)
        self.assertIn("test-token-123", result)
        self.assertIn("lang=hi", result)
        mock_post.assert_called_once()

    def test_create_signed_url_blocks_desktop(self):
        """Test that signed URL creation blocks desktop user agents"""
        user_context = {
            "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            "ip_address": "192.168.1.1",
        }

        with self.assertRaises(ValueError) as context:
            self.client.create_signed_url("test-video-123", user_context=user_context)

        self.assertIn("mobile devices only", str(context.exception))

    @patch("requests.get")
    def test_get_video_metadata(self, mock_get):
        """Test getting comprehensive video metadata"""
        mock_response = Mock()
        mock_response.raise_for_status = Mock()
        mock_response.json.return_value = {
            "result": {
                "uid": "test-video-123",
                "status": {"state": "ready"},
                "duration": 1800,
                "size": 1024000,
                "audio": [
                    {
                        "language": "hi",
                        "label": "Hindi Audio",
                        "default": True,
                        "codec": "aac",
                    }
                ],
            }
        }
        mock_get.return_value = mock_response

        result = self.client.get_video_metadata("test-video-123")

        self.assertEqual(result["video_id"], "test-video-123")
        self.assertEqual(len(result["audio_tracks"]), 1)
        self.assertEqual(result["audio_tracks"][0]["language"], "hi")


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
            allowed_platforms=["android", "ios"],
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
        self.assertTrue(result["is_mobile_only"])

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

    def test_episode_metadata_is_mobile_only(self):
        """Test episode metadata's is_mobile_only property"""
        self.assertTrue(self.metadata.is_mobile_only)

        # Should not be mobile-only if web is allowed
        self.metadata.allowed_platforms = ["android", "ios", "web"]
        self.metadata.save()
        self.assertFalse(self.metadata.is_mobile_only)

    def test_episode_metadata_supports_platform(self):
        """Test episode metadata's supports_platform method"""
        self.assertTrue(self.metadata.supports_platform("android"))
        # Case insensitive
        self.assertTrue(self.metadata.supports_platform("iOS"))
        self.assertFalse(self.metadata.supports_platform("web"))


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
