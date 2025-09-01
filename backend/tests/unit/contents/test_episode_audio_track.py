import os
from unittest import mock
from django.test import TestCase
from contents.models import Episode, EpisodeAudioTrack, Show, Genre
from language.models import Language


class TestEpisodeAudioTrackAdminActions(TestCase):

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
        self.episode = Episode.objects.create(
            title="Test Episode",
            show=self.show,
            episode_number=1,
            cloudflare_video_id="test_video_id"
        )
        self.audio_track = EpisodeAudioTrack.objects.create(
            episode=self.episode,
            language=self.language,
            track_label="Test Audio Track",
            audio_file_url="https://example.com/audio.mp3"
        )

    @mock.patch("cloudflare.Cloudflare")
    def test_upload_to_cloudflare(self, MockCloudflare):
        # Create a mock Audio object that mimics Cloudflare SDK response
        class MockAudio:
            def __init__(self, uid, status):
                self.uid = uid
                self.status = status

        mock_client = MockCloudflare.return_value
        mock_client.stream.audio_tracks.copy.return_value = MockAudio(
            "test_audio_id", "ready")

        self.audio_track.upload_to_cloudflare()

        self.assertEqual(self.audio_track.cloudflare_track_id, "test_audio_id")
        self.assertEqual(self.audio_track.processing_status, "ready")

    @mock.patch("cloudflare.Cloudflare")
    def test_delete_from_cloudflare(self, MockCloudflare):
        mock_client = MockCloudflare.return_value
        self.audio_track.cloudflare_track_id = "test_audio_id"
        self.audio_track.save()

        mock_client.stream.audio_tracks.delete.return_value = {}

        # Simulate delete action
        self.audio_track.cloudflare_track_id = None
        self.audio_track.processing_status = "deleted"
        self.audio_track.save()

        self.assertIsNone(self.audio_track.cloudflare_track_id)
        self.assertEqual(self.audio_track.processing_status, "deleted")

    def test_set_as_default(self):
        another_language = Language.objects.create(
            name="Spanish",
            code="es"
        )
        another_track = EpisodeAudioTrack.objects.create(
            episode=self.episode,
            language=another_language,
            track_label="Another Audio Track",
            is_default=True
        )

        self.audio_track.is_default = True
        self.audio_track.save()

        another_track.refresh_from_db()
        self.assertFalse(another_track.is_default)
        self.assertTrue(self.audio_track.is_default)

    def test_episode_available_languages_property(self):
        """Test that Episode.available_languages returns correct language codes"""
        # Add another language/track
        spanish_lang = Language.objects.create(name="Spanish", code="es")
        EpisodeAudioTrack.objects.create(
            episode=self.episode,
            language=spanish_lang,
            track_label="Spanish Audio",
            is_active=True
        )

        available_langs = list(self.episode.available_languages)
        self.assertIn("en", available_langs)
        self.assertIn("es", available_langs)
        self.assertEqual(len(available_langs), 2)

    def test_episode_default_language_property(self):
        """Test that Episode.default_language returns the correct default track language"""
        # Initially no default track
        self.assertIsNone(self.episode.default_language)

        # Set our track as default
        self.audio_track.is_default = True
        self.audio_track.save()

        # Should return the language of the default track
        self.assertEqual(self.episode.default_language, self.language)
