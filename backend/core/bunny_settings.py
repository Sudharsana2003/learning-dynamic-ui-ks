"""
Bunny CDN Stream Security Settings
Configuration management for Bunny.net Stream integration
"""

import os
from typing import Dict, Optional

from django.conf import settings


class BunnyConfig:
    """
    Centralized configuration class for Bunny CDN Stream settings.

    Provides environment-aware configuration with sensible defaults
    and validation for all Bunny-related settings.
    """

    def __init__(self):
        self._load_environment_settings()

    def _load_environment_settings(self):
        """Load settings from Django settings first, then environment variables with defaults."""
        # Core API settings - check Django settings first, then environment, then fallback defaults
        self.api_key = getattr(
            settings,
            "BUNNY_API_KEY",
            os.environ.get(
                "BUNNY_API_KEY", "51249186-13d4-4d5e-ba1ddbe0e20b-bcc9-4af9"
            ),
        )

        stream_library_id_str = getattr(
            settings,
            "BUNNY_STREAM_LIBRARY_ID",
            os.environ.get("BUNNY_STREAM_LIBRARY_ID", "521002"),
        )
        self.stream_library_id = (
            int(stream_library_id_str) if stream_library_id_str else None
        )

        self.pull_zone_hostname = getattr(
            settings,
            "BUNNY_PULL_ZONE_HOSTNAME",
            os.environ.get("BUNNY_PULL_ZONE_HOSTNAME", "vz-7844a7c8-bb5.b-cdn.net"),
        )

        self.security_key = getattr(
            settings,
            "BUNNY_SECURITY_KEY",
            os.environ.get(
                "BUNNY_SECURITY_KEY", "c56e2c89-a88e-43c8-9af2-61fcf0d384f2"
            ),
        )

        # Only validate if we're not in a test environment (check for test-specific env var)
        is_testing = os.environ.get("DJANGO_TESTING", "false").lower() == "true"
        if not is_testing and not self.api_key or not self.stream_library_id:
            raise ValueError(
                "BUNNY_API_KEY and BUNNY_STREAM_LIBRARY_ID must be set in environment"
            )

        # Security settings
        self.default_ttl = int(
            os.environ.get("BUNNY_DEFAULT_TTL", "1800")
        )  # 30 minutes
        self.max_ttl = int(os.environ.get("BUNNY_MAX_TTL", "3600"))  # 1 hour

        # Upload settings
        self.max_file_size = int(
            os.environ.get(
                # 5GB (Bunny supports larger files)
                "BUNNY_MAX_FILE_SIZE",
                str(5 * 1024 * 1024 * 1024),
            )
        )
        self.max_video_duration = int(
            os.environ.get("BUNNY_MAX_VIDEO_DURATION", "7200")
        )  # 2 hours

        # Quality settings
        self.max_resolution = os.environ.get("BUNNY_MAX_RESOLUTION", "1080p")
        self.concurrent_stream_limit = int(
            os.environ.get("BUNNY_CONCURRENT_STREAMS", "3")
        )

        # Geographic settings
        self.allowed_countries = os.environ.get(
            "BUNNY_ALLOWED_COUNTRIES", "US,CA,GB,AU,IN"
        ).split(",")

        # Monitoring settings
        self.failed_requests_threshold = int(
            os.environ.get("BUNNY_FAILED_REQUESTS_THRESHOLD", "100")
        )
        self.unusual_traffic_multiplier = int(
            os.environ.get("BUNNY_TRAFFIC_MULTIPLIER", "3")
        )

    def get_security_config(self) -> Dict:
        """Get security configuration dictionary."""
        return {
            "default_ttl": self.default_ttl,
            "max_ttl": self.max_ttl,
            "allowed_countries": self.allowed_countries,
            "require_signed_urls": True,
            "log_access_attempts": True,
        }

    def get_upload_config(self) -> Dict:
        """Get upload configuration dictionary."""
        return {
            "max_file_size": self.max_file_size,
            "max_duration_seconds": self.max_video_duration,
            "allowed_video_formats": ["mp4", "avi", "mov", "wmv", "flv", "webm", "mkv"],
            "require_authentication": True,
            "thumbnail_timestamp": 1,
        }

    def get_protection_config(self) -> Dict:
        """Get content protection configuration dictionary."""
        return {
            "disable_download": True,
            "concurrent_stream_limit": self.concurrent_stream_limit,
            "adaptive_bitrate": True,
            "max_resolution": self.max_resolution,
        }

    def __str__(self):
        """String representation that doesn't expose sensitive information."""
        return f"BunnyConfig(library_id={self.stream_library_id}, hostname={self.pull_zone_hostname})"

    def get_monitoring_config(self) -> Dict:
        """Get monitoring configuration dictionary."""
        return {
            "enable_analytics": True,
            "track_view_duration": True,
            "track_completion_rate": True,
            "enable_error_tracking": True,
            "failed_requests_threshold": self.failed_requests_threshold,
            "unusual_traffic_multiplier": self.unusual_traffic_multiplier,
        }


def get_bunny_config() -> BunnyConfig:
    """
    Get a fresh Bunny configuration instance that respects current Django settings.

    Returns:
        BunnyConfig: A new configured Bunny settings instance
    """
    return BunnyConfig()


class BunnyResponse:
    """
    Standardized response format for all Bunny operations.

    Provides consistent structure equivalent to CloudflareResponse
    for seamless integration with existing error handling patterns.
    """

    def __init__(
        self,
        success: bool,
        data: Optional[Dict] = None,
        error: Optional[str] = None,
        error_code: Optional[str] = None,
    ):
        self.success = success
        self.data = data if success else None
        self.error = error
        self.error_code = error_code

    def to_dict(self) -> Dict:
        """Convert response to dictionary format."""
        result = {
            "success": self.success,
        }

        if self.success and self.data is not None:
            result["data"] = self.data

        if not self.success:
            result["error"] = self.error
            if self.error_code:
                result["error_code"] = self.error_code

        return result

    @classmethod
    def success_response(cls, data: Dict) -> "BunnyResponse":
        """Create a success response."""
        return cls(success=True, data=data)

    @classmethod
    def error_response(
        cls, error: str, error_code: Optional[str] = None
    ) -> "BunnyResponse":
        """Create an error response."""
        return cls(success=False, error=error, error_code=error_code)


# Configuration exports - similar to Cloudflare settings pattern
_config = get_bunny_config()
BUNNY_STREAM_SECURITY = _config.get_security_config()
BUNNY_STREAM_UPLOAD = _config.get_upload_config()
BUNNY_STREAM_PROTECTION = _config.get_protection_config()
BUNNY_STREAM_MONITORING = _config.get_monitoring_config()
