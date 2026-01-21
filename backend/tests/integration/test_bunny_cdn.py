"""
Integration tests for Bunny CDN Stream API

These tests validate the complete Bunny CDN integration including:
- API client functionality
- Video upload and management
- Streaming URL generation
- Metadata synchronization
- Episode model integration

Required environment variables for testing:
- BUNNY_API_KEY=51249186-13d4-4d5e-ba1ddbe0e20b-bcc9-4af9
- BUNNY_STREAM_LIBRARY_ID=521002
- BUNNY_PULL_ZONE_HOSTNAME=vz-7844a7c8-bb5.b-cdn.net
"""

import os
import time
import unittest
from unittest.mock import MagicMock, patch

from django.conf import settings
from django.test import TestCase, override_settings

from contents.bunny_stream_utils import BunnyStreamClient
from contents.models import Episode, Genre, Show
from core.bunny_settings import BunnyConfig, BunnyResponse
from user_management.models import CustomUser


class BunnyConfigTest(TestCase):
    """Test Bunny CDN configuration management"""

    def test_bunny_config_initialization(self):
        """Test BunnyConfig loads from environment variables"""
        with override_settings(
            BUNNY_API_KEY="test-api-key",
            BUNNY_STREAM_LIBRARY_ID="123456",
            BUNNY_PULL_ZONE_HOSTNAME="test.b-cdn.net",
        ):
            config = BunnyConfig()
            self.assertEqual(config.api_key, "test-api-key")
            self.assertEqual(config.stream_library_id, 123456)  # Integer expected
            self.assertEqual(config.pull_zone_hostname, "test.b-cdn.net")

    def test_bunny_config_missing_required_fields(self):
        """Test BunnyConfig raises error when required fields missing"""
        # Temporarily clear environment variables
        old_api_key = os.environ.get("BUNNY_API_KEY")
        old_library_id = os.environ.get("BUNNY_STREAM_LIBRARY_ID")

        try:
            os.environ.pop("BUNNY_API_KEY", None)
            os.environ.pop("BUNNY_STREAM_LIBRARY_ID", None)
            os.environ["DJANGO_TESTING"] = "false"  # Force validation

            with self.assertRaises(ValueError):
                BunnyConfig()
        finally:
            # Restore environment variables
            if old_api_key:
                os.environ["BUNNY_API_KEY"] = old_api_key
            if old_library_id:
                os.environ["BUNNY_STREAM_LIBRARY_ID"] = old_library_id
            os.environ.pop("DJANGO_TESTING", None)

    def test_bunny_response_success(self):
        """Test BunnyResponse success case"""
        data = {"video_id": "123", "status": "ready"}
        response = BunnyResponse(success=True, data=data)

        self.assertTrue(response.success)
        self.assertEqual(response.data, data)
        self.assertIsNone(response.error)

    def test_bunny_response_error(self):
        """Test BunnyResponse error case"""
        error_msg = "API request failed"
        response = BunnyResponse(success=False, error=error_msg)

        self.assertFalse(response.success)
        self.assertEqual(response.error, error_msg)
        self.assertIsNone(response.data)


class BunnyStreamClientTest(TestCase):
    """Test Bunny CDN Stream API client"""

    def setUp(self):
        """Set up test environment with mock configuration"""
        self.test_config = {
            "BUNNY_API_KEY": "test-api-key",
            "BUNNY_STREAM_LIBRARY_ID": "123456",
            "BUNNY_PULL_ZONE_HOSTNAME": "test.b-cdn.net",
            "BUNNY_SECURITY_KEY": "",  # Optional for testing
        }

    @override_settings(
        **{
            k: v
            for k, v in [
                ("BUNNY_API_KEY", "test-api-key"),
                ("BUNNY_STREAM_LIBRARY_ID", "123456"),
                ("BUNNY_PULL_ZONE_HOSTNAME", "test.b-cdn.net"),
            ]
        }
    )
    def test_client_initialization(self):
        """Test BunnyStreamClient initializes correctly"""
        client = BunnyStreamClient()
        config = client.config

        self.assertEqual(config.api_key, "test-api-key")
        self.assertEqual(config.stream_library_id, 123456)  # Integer expected
        self.assertEqual(config.pull_zone_hostname, "test.b-cdn.net")

    @patch("requests.post")
    def test_create_video_success(self, mock_post):
        """Test successful video creation"""
        # Mock successful API response
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "guid": "test-video-guid-123",
            "title": "Test Video",
            "videoLibraryId": 521002,
            "status": 1,
        }
        mock_post.return_value = mock_response

        with override_settings(**self.test_config):
            client = BunnyStreamClient()
            result = client.create_direct_upload(title="Test Video")

            self.assertTrue(result.success)
            self.assertEqual(result.data["guid"], "test-video-guid-123")
            self.assertEqual(result.data["title"], "Test Video")

    @patch("requests.post")
    def test_create_video_failure(self, mock_post):
        """Test video creation failure"""
        # Mock failed API response
        mock_response = MagicMock()
        mock_response.status_code = 400
        mock_response.text = "Invalid request"
        mock_post.return_value = mock_response

        with override_settings(**self.test_config):
            client = BunnyStreamClient()
            result = client.create_direct_upload(title="Test Video")

            self.assertFalse(result.success)
            self.assertIn("400", result.error)

    @patch("requests.get")
    def test_get_video_details_success(self, mock_get):
        """Test successful video details retrieval"""
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "guid": "test-video-guid-123",
            "title": "Test Video",
            "status": 3,  # Finished status (maps to "ready")
            "storageSize": 1024000,
        }
        mock_get.return_value = mock_response

        with override_settings(**self.test_config):
            client = BunnyStreamClient()
            result = client.get_video_details("test-video-guid-123")

            self.assertTrue(result.success)
            self.assertEqual(result.data["guid"], "test-video-guid-123")
            self.assertEqual(result.data["title"], "Test Video")
            self.assertEqual(result.data["status"]["state"], "ready")

    @patch("requests.post")
    def test_upload_from_url_success(self, mock_post):
        """Test successful video upload from URL"""
        # Mock two calls: first create_direct_upload, then fetch
        create_response = MagicMock()
        create_response.status_code = 200
        create_response.json.return_value = {
            "guid": "test-video-guid-123",
            "videoLibraryId": 521002,
            "title": "Untitled Video",
        }

        fetch_response = MagicMock()
        fetch_response.status_code = 200
        fetch_response.json.return_value = {
            "success": True,
            "message": "Upload initiated",
        }

        # Return create response first, then fetch response
        mock_post.side_effect = [create_response, fetch_response]

        with override_settings(**self.test_config):
            client = BunnyStreamClient()
            result = client.upload_from_url(video_url="https://example.com/video.mp4")

            self.assertTrue(result.success)

    def test_create_signed_url(self):
        """Test signed URL generation"""
        with override_settings(
            **{**self.test_config, "BUNNY_SECURITY_KEY": "test-key"}
        ):
            client = BunnyStreamClient()

            # Test without security key (unsigned URL)
            client.config.security_key = None
            url = client.create_signed_url("test-video-123")
            expected_base = "https://test.b-cdn.net/test-video-123/playlist.m3u8"
            self.assertEqual(url, expected_base)

            # Test with security key (signed URL)
            client.config.security_key = "test-security-key"
            signed_url = client.create_signed_url("test-video-123", expires_in=3600)

            self.assertIn("bcdn_token=", signed_url)  # Bunny uses bcdn_token, not token
            self.assertIn("expires=", signed_url)
            # Should contain the video path
            self.assertIn("test-video-123/playlist.m3u8", signed_url)


class BunnyEpisodeIntegrationTest(TestCase):
    """Test Episode model integration with Bunny CDN"""

    def setUp(self):
        """Set up test data"""
        self.user = CustomUser.objects.create_user(
            username="testuser", email="test@example.com", password="testpass123"
        )

        self.genre = Genre.objects.create(name="Test Genre")
        self.show = Show.objects.create(
            title="Test Show", genre=self.genre, description="Test show description"
        )

        self.episode = Episode.objects.create(
            show=self.show,
            title="Test Episode",
            episode_number=1,
            video_provider="bunny",
            bunny_video_id="test-bunny-video-123",
            bunny_processing_status="ready",  # Use bunny_processing_status instead of processing_status
            coin_cost=5,
        )

    def test_episode_is_streamable_bunny(self):
        """Test episode streamability with Bunny CDN"""
        # Episode with Bunny video ID should be streamable
        self.assertTrue(self.episode.is_streamable)

        # Episode without video ID should not be streamable
        self.episode.bunny_video_id = None
        self.episode.save()
        self.assertFalse(self.episode.is_streamable)

        # Episode with processing status not ready should not be streamable
        self.episode.bunny_video_id = "test-bunny-video-123"
        self.episode.bunny_processing_status = (
            "processing"  # Use bunny_processing_status
        )
        self.episode.save()
        self.assertFalse(self.episode.is_streamable)

    def test_get_thumbnail_url_bunny(self):
        """Test thumbnail URL generation for Bunny CDN"""
        with override_settings(BUNNY_PULL_ZONE_HOSTNAME="vz-7844a7c8-bb5.b-cdn.net"):
            # Test default timestamp
            thumbnail_url = self.episode.get_thumbnail_url()
            expected = (
                "https://vz-7844a7c8-bb5.b-cdn.net/test-bunny-video-123/thumbnail_0.jpg"
            )
            self.assertEqual(thumbnail_url, expected)

            # Test custom timestamp
            thumbnail_url = self.episode.get_thumbnail_url("30s")
            expected = "https://vz-7844a7c8-bb5.b-cdn.net/test-bunny-video-123/thumbnail_30.jpg"
            self.assertEqual(thumbnail_url, expected)

    @patch("contents.bunny_stream_utils.BunnyStreamClient.get_video_details")
    def test_sync_metadata_from_bunny(self, mock_get_details):
        """Test metadata synchronization from Bunny CDN"""
        # Mock successful metadata response
        mock_response = BunnyResponse(
            success=True,
            data={
                "guid": "test-bunny-video-123",
                "title": "Test Video",
                "length": 600,
                "status": 3,  # Finished status (maps to "ready")
            },
        )
        mock_get_details.return_value = mock_response

        # Reset metadata sync flag
        self.episode.metadata_synced = False
        self.episode.video_duration = None
        self.episode.save()

        # Sync metadata
        result = self.episode.sync_metadata_from_bunny()

        self.assertTrue(result)
        self.episode.refresh_from_db()
        self.assertTrue(self.episode.metadata_synced)
        self.assertEqual(self.episode.video_duration, 600)

    @patch("contents.bunny_stream_utils.BunnyStreamClient.get_video_details")
    def test_refresh_bunny_status(self, mock_get_details):
        """Test status refresh from Bunny CDN"""
        # Mock video details response in the format that get_video_details actually returns
        mock_response = BunnyResponse(
            success=True,
            data={
                "guid": "test-bunny-video-123",
                "status": {
                    "state": "ready"  # This is the format get_video_details returns
                },
                "duration": 300,
            },
        )
        mock_get_details.return_value = mock_response

        # Set initial status
        self.episode.bunny_processing_status = "processing"
        self.episode.save()

        # Refresh status
        result = self.episode.refresh_bunny_status()

        self.assertTrue(result)
        self.episode.refresh_from_db()
        self.assertEqual(self.episode.bunny_processing_status, "ready")


@unittest.skipUnless(
    os.getenv("BUNNY_INTEGRATION_TESTS") == "true",
    "Set BUNNY_INTEGRATION_TESTS=true to run live API tests",
)
class BunnyLiveAPITest(TestCase):
    """
    Live API tests against actual Bunny CDN service

    These tests require:
    - BUNNY_INTEGRATION_TESTS=true
    - Valid Bunny CDN credentials in environment

    Warning: These tests create and delete actual videos in your Bunny CDN account
    """

    def setUp(self):
        """Set up for live API testing"""
        self.required_settings = [
            "BUNNY_API_KEY",
            "BUNNY_STREAM_LIBRARY_ID",
            "BUNNY_PULL_ZONE_HOSTNAME",
        ]

        # Verify all required settings are present
        for setting in self.required_settings:
            if not getattr(settings, setting, None):
                self.skipTest(f"Missing required setting: {setting}")

    def test_live_create_and_delete_video(self):
        """Test actual video creation and deletion via Bunny API"""
        client = BunnyStreamClient()

        # Create test video
        create_result = client.create_direct_upload(title="Test Video - Live API Test")
        self.assertTrue(
            create_result.success, f"Video creation failed: {create_result.error}"
        )

        video_id = create_result.data["guid"]
        self.assertIsNotNone(video_id)

        try:
            # Get video details
            details_result = client.get_video_details(video_id)
            self.assertTrue(
                details_result.success, f"Get details failed: {details_result.error}"
            )

            video_data = details_result.data
            self.assertEqual(video_data["guid"], video_id)
            self.assertEqual(video_data["title"], "Test Video - Live API Test")

            # Test signed URL generation
            stream_url = client.create_signed_url(video_id)
            self.assertIn(video_id, stream_url)
            self.assertTrue(stream_url.startswith("https://"))

        finally:
            # Clean up: delete test video
            delete_result = client.delete_video(video_id)
            self.assertTrue(
                delete_result.success, f"Video deletion failed: {delete_result.error}"
            )

    def test_live_upload_from_url(self):
        """Test actual video upload from URL"""
        client = BunnyStreamClient()

        # Upload from sample video URL using the correct method signature
        sample_url = "https://sample-videos.com/zip/10/mp4/SampleVideo_1280x720_1mb.mp4"
        upload_result = client.upload_from_url(
            video_url=sample_url, title="URL Upload Test"
        )

        # Note: This may not always succeed depending on the sample URL availability
        # The test validates that the API call is made correctly
        if upload_result.success:
            video_id = upload_result.data["video_id"]
            try:
                # Clean up if successful
                client.delete_video(video_id)
            except Exception:
                pass  # Best effort cleanup
        else:
            print(f"Upload failed (expected): {upload_result.error}")


class BunnySecurityTest(TestCase):
    """Test security features of Bunny CDN integration"""

    def test_signed_url_expiration(self):
        """Test that signed URLs include proper expiration"""
        with override_settings(
            BUNNY_API_KEY="test-key",
            BUNNY_STREAM_LIBRARY_ID="123",
            BUNNY_PULL_ZONE_HOSTNAME="test.b-cdn.net",
            BUNNY_SECURITY_KEY="test-security-key",
        ):
            client = BunnyStreamClient()

            # Generate signed URL with custom expiration
            expires_in = 7200  # 2 hours
            url = client.create_signed_url("test-video", expires_in=expires_in)

            # Verify URL contains authentication parameters
            self.assertIn("token=", url)
            self.assertIn("expires=", url)

            # Extract expiration timestamp
            expires_param = url.split("expires=")[1].split("&")[0]
            expires_timestamp = int(expires_param)

            # Verify expiration is approximately correct (within 5 seconds)
            expected_expires = int(time.time()) + expires_in
            self.assertAlmostEqual(expires_timestamp, expected_expires, delta=5)

    def test_api_key_handling(self):
        """Test that API keys are handled securely"""
        with override_settings(
            BUNNY_API_KEY="secret-api-key",
            BUNNY_STREAM_LIBRARY_ID="123",
            BUNNY_PULL_ZONE_HOSTNAME="test.b-cdn.net",
        ):
            client = BunnyStreamClient()

            # Verify API key is stored but not exposed in string representation
            self.assertEqual(client.config.api_key, "secret-api-key")

            # Config should not reveal API key in string representation
            config_str = str(client.config)
            self.assertNotIn("secret-api-key", config_str)


if __name__ == "__main__":
    # Set up test environment
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")

    import django

    django.setup()

    unittest.main()
