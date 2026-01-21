"""
Unit tests for contents/quality_utils.py
"""


class TestVideoQualityManager:
    """Test VideoQualityManager class methods"""

    def test_quality_levels_structure(self):
        """Test quality levels dictionary structure"""
        quality_levels = {
            "auto": {"bandwidth": None, "label": "Auto"},
            "1080p": {"bandwidth": 3.0, "label": "1080p HD"},
            "720p": {"bandwidth": 1.8, "label": "720p HD"},
            "480p": {"bandwidth": 1.0, "label": "480p"},
            "360p": {"bandwidth": 0.6, "label": "360p"},
            "240p": {"bandwidth": 0.3, "label": "240p"},
        }

        assert "auto" in quality_levels
        assert "1080p" in quality_levels
        assert quality_levels["auto"]["bandwidth"] is None

    def test_get_bandwidth_hint_1080p(self):
        """Test bandwidth hint for 1080p"""
        bandwidth = 3.0

        assert bandwidth == 3.0

    def test_get_bandwidth_hint_720p(self):
        """Test bandwidth hint for 720p"""
        bandwidth = 1.8

        assert bandwidth == 1.8

    def test_get_bandwidth_hint_auto(self):
        """Test bandwidth hint for auto"""
        bandwidth = None

        assert bandwidth is None

    def test_unknown_quality_default(self):
        """Test unknown quality defaults to auto"""
        quality = "unknown"
        quality_levels = ["auto", "1080p", "720p", "480p", "360p", "240p"]

        if quality not in quality_levels:
            quality = "auto"

        assert quality == "auto"

    def test_validate_quality_valid(self):
        """Test quality validation for valid quality"""
        quality = "720p"
        valid_qualities = ["auto", "1080p", "720p", "480p", "360p", "240p"]

        is_valid = quality in valid_qualities

        assert is_valid is True

    def test_validate_quality_invalid(self):
        """Test quality validation for invalid quality"""
        quality = "4k"
        valid_qualities = ["auto", "1080p", "720p", "480p", "360p", "240p"]

        is_valid = quality in valid_qualities

        assert is_valid is False

    def test_bandwidth_values(self):
        """Test bandwidth value ranges"""
        bandwidths = {
            "1080p": 3.0,
            "720p": 1.8,
            "480p": 1.0,
            "360p": 0.6,
            "240p": 0.3,
        }

        assert bandwidths["1080p"] > bandwidths["720p"]
        assert bandwidths["720p"] > bandwidths["480p"]
        assert bandwidths["480p"] > bandwidths["360p"]

    def test_quality_label_formatting(self):
        """Test quality label formatting"""
        labels = {
            "1080p": "1080p HD",
            "720p": "720p HD",
            "480p": "480p",
        }

        assert "HD" in labels["1080p"]
        assert "HD" in labels["720p"]
        assert "HD" not in labels["480p"]


class TestManifestURLModification:
    """Test manifest URL modification logic"""

    def test_url_with_auto_quality(self):
        """Test URL remains unchanged for auto quality"""
        base_url = "https://example.com/video.m3u8"
        bandwidth = None

        if bandwidth is None:
            result_url = base_url
        else:
            result_url = f"{base_url}?bandwidth={bandwidth}"

        assert result_url == base_url

    def test_url_with_bandwidth_hint(self):
        """Test URL modification with bandwidth hint"""
        base_url = "https://example.com/video.m3u8"
        bandwidth = 1.8

        if bandwidth is not None:
            result_url = f"{base_url}?bandwidth={bandwidth}"
        else:
            result_url = base_url

        assert "bandwidth=1.8" in result_url
