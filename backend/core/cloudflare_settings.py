# Cloudflare Stream Security Settings
# Add these to your Django settings.py

import os
from typing import Dict, Optional


class CloudflareConfig:
    """
    Centralized configuration class for Cloudflare Stream settings.

    Provides environment-aware configuration with sensible defaults
    and validation for all Cloudflare-related settings.
    """

    def __init__(self):
        self._load_environment_settings()

    def _load_environment_settings(self):
        """Load settings from environment variables with defaults."""
        # Security settings
        self.default_ttl = int(
            os.environ.get("CLOUDFLARE_DEFAULT_TTL", "1800")
        )  # 30 minutes
        self.max_ttl = int(os.environ.get("CLOUDFLARE_MAX_TTL", "3600"))  # 1 hour

        # Geographic restrictions
        self.allowed_countries = os.environ.get(
            "CLOUDFLARE_ALLOWED_COUNTRIES", "US,CA,GB,AU,IN"
        ).split(",")

        # Domain restrictions
        self.allowed_referers = os.environ.get(
            "CLOUDFLARE_ALLOWED_REFERERS",
            "https://yourdomain.com,https://www.yourdomain.com",
        ).split(",")

        # Upload settings
        self.max_file_size = int(
            os.environ.get("CLOUDFLARE_MAX_FILE_SIZE", str(2 * 1024 * 1024 * 1024))
        )  # 2GB
        self.max_video_duration = int(
            os.environ.get("CLOUDFLARE_MAX_VIDEO_DURATION", "3600")
        )  # 1 hour

        # Quality settings
        self.max_resolution = os.environ.get("CLOUDFLARE_MAX_RESOLUTION", "1080p")
        self.concurrent_stream_limit = int(
            os.environ.get("CLOUDFLARE_CONCURRENT_STREAMS", "3")
        )

        # Monitoring settings
        self.failed_requests_threshold = int(
            os.environ.get("CLOUDFLARE_FAILED_REQUESTS_THRESHOLD", "100")
        )
        self.unusual_traffic_multiplier = int(
            os.environ.get("CLOUDFLARE_TRAFFIC_MULTIPLIER", "3")
        )

    def get_security_config(self) -> Dict:
        """Get security configuration dictionary."""
        return {
            "default_ttl": self.default_ttl,
            "max_ttl": self.max_ttl,
            "allowed_countries": self.allowed_countries,
            "blocked_ip_ranges": [],  # Configure as needed
            "require_referer": True,
            "allowed_referers": self.allowed_referers,
            "require_user_agent": True,
            "blocked_user_agents": ["bot", "crawler", "spider", "scraper"],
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
            "watermark_enabled": True,
            "thumbnail_timestamp": 1,
        }

    def get_protection_config(self) -> Dict:
        """Get content protection configuration dictionary."""
        return {
            "enable_drm": False,  # Set to True for premium content
            "disable_download": True,
            "disable_right_click": True,
            "concurrent_stream_limit": self.concurrent_stream_limit,
            "device_limit": 5,
            "adaptive_bitrate": True,
            "max_resolution": self.max_resolution,
        }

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


# Global configuration instance
_cloudflare_config = CloudflareConfig()

# Configuration exports - use get_cloudflare_config() for all settings
CLOUDFLARE_STREAM_SECURITY = _cloudflare_config.get_security_config()
CLOUDFLARE_STREAM_UPLOAD = _cloudflare_config.get_upload_config()
CLOUDFLARE_STREAM_PROTECTION = _cloudflare_config.get_protection_config()
CLOUDFLARE_STREAM_MONITORING = _cloudflare_config.get_monitoring_config()


def get_cloudflare_config() -> CloudflareConfig:
    """
    Get the global Cloudflare configuration instance.

    Returns:
        CloudflareConfig: The configured Cloudflare settings instance
    """
    return _cloudflare_config


class CloudflareResponse:
    """
    Standardized response format for all Cloudflare operations.

    Provides consistent structure for success/error responses across
    all Cloudflare utility functions.
    """

    def __init__(
        self,
        success: bool,
        data: Optional[Dict] = None,
        error: Optional[str] = None,
        error_code: Optional[str] = None,
    ):
        self.success = success
        self.data = data or {}
        self.error = error
        self.error_code = error_code

    def to_dict(self) -> Dict:
        """Convert response to dictionary format."""
        result = {"success": self.success, "data": self.data}

        if not self.success:
            result["error"] = self.error
            if self.error_code:
                result["error_code"] = self.error_code

        return result

    @classmethod
    def success_response(cls, data: Dict) -> "CloudflareResponse":
        """Create a success response."""
        return cls(success=True, data=data)

    @classmethod
    def error_response(
        cls, error: str, error_code: Optional[str] = None
    ) -> "CloudflareResponse":
        """Create an error response."""
        return cls(success=False, error=error, error_code=error_code)
