import os
from unittest import skipIf
from django.test import TestCase
from django.conf import settings
from contents.models import Episode, EpisodeAudioTrack, Show, Genre
from language.models import Language


@skipIf(
    not all([
        os.environ.get("CLOUDFLARE_API_TOKEN"),
        os.environ.get("CLOUDFLARE_ACCOUNT_ID")
    ]),
    "Cloudflare API credentials not set"
)
class TestEpisodeAudioTrackCloudflareIntegration(TestCase):
    """
    Integration tests that actually call the Cloudflare API.
    These require real API credentials and will make actual HTTP requests.

    To run these tests, set environment variables:
    export CLOUDFLARE_API_TOKEN="your_token"
    export CLOUDFLARE_ACCOUNT_ID="your_account_id"

    WARNING: These tests will create and delete actual audio tracks in Cloudflare.
    Use a test environment only!
    """

    def setUp(self):
        # Create necessary related objects
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            genre=self.genre
        )
        self.language = Language.objects.create(
            name="English",
            code="en"
        )
        # You need a real Cloudflare video ID for this to work
        self.episode = Episode.objects.create(
            title="Test Episode",
            show=self.show,
            episode_number=1,
            cloudflare_video_id=os.environ.get(
                "TEST_CLOUDFLARE_VIDEO_ID", "your_test_video_id")
        )
        self.audio_track = EpisodeAudioTrack.objects.create(
            episode=self.episode,
            language=self.language,
            track_label="Test Audio Track",
            # This must be a publicly accessible audio file URL
            audio_file_url="https://www.soundjay.com/misc/sounds/bell-ringing-05.wav"
        )

    def test_real_upload_to_cloudflare(self):
        """Test actual upload to Cloudflare Stream"""
        try:
            result = self.audio_track.upload_to_cloudflare()

            # Verify the upload was successful
            self.assertIsNotNone(result)
            self.assertTrue(hasattr(result, 'uid'))
            self.assertTrue(hasattr(result, 'status'))
            self.assertTrue(hasattr(result, 'label'))

            # Verify the track was created and model updated
            self.audio_track.refresh_from_db()
            self.assertIsNotNone(self.audio_track.cloudflare_track_id)
            self.assertEqual(self.audio_track.cloudflare_track_id, result.uid)
            self.assertIn(self.audio_track.processing_status,
                          ["queued", "processing", "ready"])

            print(
                f"✅ Upload successful! Audio ID: {result.uid}, Status: {result.status}")

        except Exception as e:
            self.fail(f"Failed to upload to Cloudflare: {e}")
        finally:
            # Clean up - delete the uploaded audio track
            if hasattr(self, 'audio_track') and self.audio_track.cloudflare_track_id:
                try:
                    from cloudflare import Cloudflare
                    client = Cloudflare(
                        api_token=os.environ.get("CLOUDFLARE_API_TOKEN"))
                    client.stream.audio_tracks.delete(
                        audio_identifier=self.audio_track.cloudflare_track_id,
                        account_id=os.environ.get("CLOUDFLARE_ACCOUNT_ID"),
                        identifier=self.audio_track.episode.cloudflare_video_id,
                    )
                    print(
                        f"🧹 Cleaned up audio track: {self.audio_track.cloudflare_track_id}")
                except Exception as cleanup_error:
                    print(f"⚠️ Failed to clean up audio track: {cleanup_error}")

    def test_real_delete_from_cloudflare(self):
        """Test actual deletion from Cloudflare Stream"""
        # First upload a track
        try:
            self.audio_track.upload_to_cloudflare()
            original_track_id = self.audio_track.cloudflare_track_id

            # Then delete it
            self.audio_track.delete_from_cloudflare()

            # Verify local state
            self.assertIsNone(self.audio_track.cloudflare_track_id)
            self.assertEqual(self.audio_track.processing_status, "deleted")

        except Exception as e:
            self.fail(f"Failed to delete from Cloudflare: {e}")

    def test_real_edit_cloudflare_track(self):
        """Test actual editing of Cloudflare track"""
        try:
            # First upload a track
            self.audio_track.upload_to_cloudflare()

            # Edit the track
            result = self.audio_track.edit_cloudflare_track(
                label="Updated Test Audio",
                default=True
            )

            # Verify result
            self.assertIn("result", result)

        except Exception as e:
            self.fail(f"Failed to edit Cloudflare track: {e}")

    def tearDown(self):
        """Clean up any tracks created during testing"""
        if hasattr(self.audio_track, 'cloudflare_track_id') and self.audio_track.cloudflare_track_id:
            try:
                self.audio_track.delete_from_cloudflare()
            except Exception:
                pass  # Ignore cleanup errors
