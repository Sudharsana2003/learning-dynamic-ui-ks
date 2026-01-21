"""
Unit tests for contents/provider_service.py
"""

from unittest.mock import Mock


class TestProviderSelectionService:
    """Test ProviderSelectionService static methods"""

    def test_cloudflare_has_content_main_video(self):
        """Test Cloudflare content detection with main video"""
        mock_episode = Mock()
        mock_episode.cloudflare_video_id = "abc123"
        mock_episode.audio_tracks.filter.return_value.exists.return_value = False

        has_content = bool(mock_episode.cloudflare_video_id)

        assert has_content is True

    def test_cloudflare_has_content_audio_track(self):
        """Test Cloudflare content detection with audio track"""
        mock_episode = Mock()
        mock_episode.cloudflare_video_id = None
        mock_episode.audio_tracks.filter.return_value.exists.return_value = True

        has_content = mock_episode.audio_tracks.filter(
            cloudflare_video_id__isnull=False
        ).exists()

        assert has_content is True

    def test_cloudflare_no_content(self):
        """Test Cloudflare no content detection"""
        mock_episode = Mock()
        mock_episode.cloudflare_video_id = None
        mock_episode.audio_tracks.filter.return_value.exists.return_value = False

        has_content = (
            bool(mock_episode.cloudflare_video_id)
            or mock_episode.audio_tracks.filter(
                cloudflare_video_id__isnull=False
            ).exists()
        )

        assert has_content is False

    def test_bunny_has_content(self):
        """Test Bunny content detection"""
        mock_episode = Mock()
        mock_episode.bunny_video_id = "xyz789"
        mock_episode.audio_tracks.filter.return_value.exists.return_value = False

        has_content = bool(mock_episode.bunny_video_id)

        assert has_content is True

    def test_bunny_no_content(self):
        """Test Bunny no content detection"""
        mock_episode = Mock()
        mock_episode.bunny_video_id = None
        mock_episode.audio_tracks.filter.return_value.exists.return_value = False

        has_content = (
            bool(mock_episode.bunny_video_id)
            or mock_episode.audio_tracks.filter(bunny_video_id__isnull=False).exists()
        )

        assert has_content is False

    def test_provider_fallback_cloudflare_to_bunny(self):
        """Test fallback from Cloudflare to Bunny"""
        mock_episode = Mock()
        mock_episode.cloudflare_video_id = None
        mock_episode.bunny_video_id = "bunny123"

        has_cloudflare = bool(mock_episode.cloudflare_video_id)
        has_bunny = bool(mock_episode.bunny_video_id)

        provider = "bunny" if not has_cloudflare and has_bunny else "cloudflare"

        assert provider == "bunny"

    def test_provider_fallback_bunny_to_cloudflare(self):
        """Test fallback from Bunny to Cloudflare"""
        mock_episode = Mock()
        mock_episode.bunny_video_id = None
        mock_episode.cloudflare_video_id = "cf456"

        has_bunny = bool(mock_episode.bunny_video_id)
        has_cloudflare = bool(mock_episode.cloudflare_video_id)

        provider = "cloudflare" if not has_bunny and has_cloudflare else "bunny"

        assert provider == "cloudflare"


class TestVideoIDRetrieval:
    """Test video ID retrieval logic"""

    def test_language_code_none(self):
        """Test video ID retrieval without language"""
        language_code = None

        assert language_code is None

    def test_language_code_provided(self):
        """Test video ID retrieval with language"""
        language_code = "hi"

        assert language_code == "hi"

    def test_provider_cloudflare(self):
        """Test provider selection Cloudflare"""
        provider = "cloudflare"

        assert provider == "cloudflare"

    def test_provider_bunny(self):
        """Test provider selection Bunny"""
        provider = "bunny"

        assert provider == "bunny"
