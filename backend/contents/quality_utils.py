"""
Quality utilities for video streaming with Cloudflare Stream.

Cloudflare Stream automatically generates adaptive bitrate streams with multiple
quality levels. This utility helps manage quality preferences and bandwidth hints.
"""

import logging
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)


class VideoQualityManager:
    """Manages video quality settings and bandwidth hints for Cloudflare Stream"""

    # Standard quality levels with approximate bandwidth requirements (Mbps)
    QUALITY_LEVELS = {
        "auto": {
            "bandwidth": None,
            "label": "Auto",
            "description": "Automatic quality selection",
        },
        "1080p": {
            "bandwidth": 3.0,
            "label": "1080p HD",
            "description": "High definition (1080p)",
        },
        "720p": {"bandwidth": 1.8, "label": "720p HD", "description": "HD (720p)"},
        "480p": {
            "bandwidth": 1.0,
            "label": "480p",
            "description": "Standard definition (480p)",
        },
        "360p": {
            "bandwidth": 0.6,
            "label": "360p",
            "description": "Low definition (360p)",
        },
        "240p": {
            "bandwidth": 0.3,
            "label": "240p",
            "description": "Very low definition (240p)",
        },
    }

    @classmethod
    def get_available_qualities(cls) -> List[Dict[str, str]]:
        """
        Get list of available video qualities

        Returns:
            List of quality dictionaries with key, label, and description
        """
        return [
            {
                "key": key,
                "label": info["label"],
                "description": info["description"],
                "bandwidth": info["bandwidth"],
            }
            for key, info in cls.QUALITY_LEVELS.items()
        ]

    @classmethod
    def get_bandwidth_hint(cls, quality: str) -> Optional[float]:
        """
        Get bandwidth hint for a specific quality level

        Args:
            quality: Quality level key (e.g., "720p", "auto")

        Returns:
            Bandwidth hint in Mbps, or None for auto quality
        """
        if quality not in cls.QUALITY_LEVELS:
            logger.warning(f"Unknown quality level: {quality}, defaulting to auto")
            return None

        return cls.QUALITY_LEVELS[quality]["bandwidth"]

    @classmethod
    def apply_quality_to_manifest_url(cls, base_url: str, quality: str) -> str:
        """
        Apply quality hint to HLS manifest URL

        Args:
            base_url: Base HLS manifest URL
            quality: Requested quality level

        Returns:
            Modified URL with bandwidth hint if applicable
        """
        bandwidth = cls.get_bandwidth_hint(quality)

        if bandwidth is None:
            # Auto quality - return original URL
            return base_url

        # Add bandwidth hint parameter
        separator = "&" if "?" in base_url else "?"
        return f"{base_url}{separator}clientBandwidthHint={bandwidth}"

    @classmethod
    def validate_quality(cls, quality: str) -> str:
        """
        Validate and normalize quality parameter

        Args:
            quality: Quality level to validate

        Returns:
            Valid quality level, defaults to "auto" if invalid
        """
        if quality in cls.QUALITY_LEVELS:
            return quality

        logger.warning(f"Invalid quality level: {quality}, defaulting to auto")
        return "auto"
