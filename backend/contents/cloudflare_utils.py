"""
Cloudflare Stream utilities for video upload and management.
Used by contents app for upload and user_progress app for streaming.
"""

from typing import Dict, Optional

import requests

from django.conf import settings


class CloudflareStreamClient:
    """Client for Cloudflare Stream API operations"""

    def __init__(self):
        self.account_id = getattr(settings, "CLOUDFLARE_ACCOUNT_ID", "")
        self.api_token = getattr(settings, "CLOUDFLARE_API_TOKEN", "")

        base_url = "https://api.cloudflare.com/client/v4/accounts"
        self.base_url = f"{base_url}/{self.account_id}/stream"

        self.headers = {
            "Authorization": f"Bearer {self.api_token}",
            "Content-Type": "application/json",
        }

    def create_upload_url(self, max_duration_seconds: int = 3600) -> Dict:
        """
        Create a one-time upload URL for direct upload
        Used by admin to upload videos
        """
        url = f"{self.base_url}/direct_upload"

        payload = {
            "maxDurationSeconds": max_duration_seconds,
            "requireSignedURLs": True,  # ENFORCE signed URLs for security
            "allowedOrigins": ["*"],  # Configure as needed
            "watermark": (
                {"uid": getattr(settings, "CLOUDFLARE_WATERMARK_UID", None)}
                if hasattr(settings, "CLOUDFLARE_WATERMARK_UID")
                else None
            ),
        }

        # Remove None values
        payload = {k: v for k, v in payload.items() if v is not None}

        response = requests.post(url, json=payload, headers=self.headers)
        response.raise_for_status()

        return response.json()["result"]

    def get_video_details(self, video_id: str) -> Dict:
        """Get video processing status and metadata"""
        url = f"{self.base_url}/{video_id}"

        response = requests.get(url, headers=self.headers)
        response.raise_for_status()

        return response.json()["result"]

    def delete_video(self, video_id: str) -> bool:
        """Delete video from Cloudflare Stream"""
        url = f"{self.base_url}/{video_id}"

        response = requests.delete(url, headers=self.headers)
        return response.status_code == 200

    def create_signed_url(
        self,
        video_id: str,
        user_context: Dict = None,
        expires_in: int = 1800,
        language_code: str = None,
    ) -> str:
        """
        Create signed URL with IP-based security controls and language support.

        Uses Cloudflare Stream's access rules to restrict video access by:
        - Geographic location (country-based filtering)
        - Specific IP addresses when provided in user context
        - Time-limited tokens (30 minute default expiration)

        Args:
            video_id: Cloudflare Stream video identifier
            user_context: Optional dict with ip_address for IP restrictions
            expires_in: Token expiration time in seconds
            language_code: Optional language parameter for URL

        Returns:
            Signed streaming URL with embedded token
        """
        url = f"{self.base_url}/{video_id}/token"

        # Default security settings
        allowed_countries = getattr(
            settings, "ALLOWED_COUNTRIES", ["IN", "US", "CA", "GB", "AU"]
        )

        payload = {
            "exp": expires_in,  # Token expiration time
            "downloadable": False,  # Disable MP4 downloads for streaming-only access
            "accessRules": [
                {
                    "type": "ip.geoip.country",
                    "action": "allow",
                    "country": allowed_countries,
                }
            ],
        }

        # Add specific IP restrictions when user context is provided
        if user_context and user_context.get("ip_address"):
            payload["accessRules"].append(
                {"type": "ip.src", "action": "allow",
                    "ip": [user_context["ip_address"]]}
            )

        response = requests.post(url, json=payload, headers=self.headers)
        response.raise_for_status()

        token = response.json()["result"]["token"]

        # Generate standard Cloudflare Stream URL with embedded token
        stream_url = f"https://videodelivery.net/{video_id}/{token}/manifest/video.m3u8"

        # Add language parameter for multi-language content
        if language_code:
            stream_url += f"?lang={language_code}"

        return stream_url

    def get_video_metadata(self, video_id: str) -> Dict:
        """
        Get comprehensive video metadata including available languages and tracks
        """
        url = f"{self.base_url}/{video_id}"

        response = requests.get(url, headers=self.headers)
        response.raise_for_status()

        video_data = response.json()["result"]

        # Extract metadata
        metadata = {
            "video_id": video_id,
            "status": video_data.get("status", {}),
            "duration": video_data.get("duration"),
            "size": video_data.get("size"),
            "preview": video_data.get("preview"),
            "thumbnails": {
                "default": f"https://videodelivery.net/{video_id}/thumbnails/thumbnail.jpg",
                "animated": f"https://videodelivery.net/{video_id}/thumbnails/thumbnail.gif",
            },
            "created": video_data.get("created"),
            "modified": video_data.get("modified"),
            "meta": video_data.get("meta", {}),
            "playback": video_data.get("playback", {}),
            "input": video_data.get("input", {}),
            "audio_tracks": [],
        }

        # Parse audio tracks if available
        if "audio" in video_data:
            for track in video_data["audio"]:
                metadata["audio_tracks"].append(
                    {
                        "language": track.get("language"),
                        "label": track.get("label"),
                        "default": track.get("default", False),
                        "codec": track.get("codec"),
                        "bitrate": track.get("bitrate"),
                    }
                )

        return metadata


def get_stream_urls(episode) -> Optional[Dict[str, str]]:
    """
    Returns safe video URLs for episode metadata display.

    Provides only public thumbnail URLs for video player interfaces.
    Streaming URLs require separate authentication via create_authenticated_stream_url().

    Used by user_progress module for video player metadata and thumbnails.
    """
    if not episode.is_streamable:
        return None

    video_id = episode.cloudflare_video_id

    base_thumb_url = f"https://videodelivery.net/{video_id}/thumbnails"

    return {
        # Streaming URLs require authentication - see create_authenticated_stream_url()
        "hls": None,
        "mp4": None,
        "embed": None,
        # Public thumbnails are safe to return
        "thumbnail": f"{base_thumb_url}/thumbnail.jpg",
        "poster": f"{base_thumb_url}/thumbnail.jpg?time=1s",
    }


def get_episode_metadata(episode) -> Optional[Dict]:
    """
    Retrieves comprehensive episode metadata including multi-language audio tracks.

    Combines Cloudflare Stream technical data with local database information
    to provide complete episode details for video players and content management.

    Returns metadata including duration, audio tracks, processing status,
    and thumbnail URLs. Returns None if episode lacks Cloudflare video ID.
    """
    if not episode.cloudflare_video_id:
        return None

    try:
        client = CloudflareStreamClient()
        cf_metadata = client.get_video_metadata(episode.cloudflare_video_id)

        # Combine Cloudflare metadata with local database metadata
        metadata = {
            "episode_id": episode.id,
            "cloudflare_video_id": episode.cloudflare_video_id,
            "title": episode.title,
            "duration": cf_metadata.get("duration"),
            "processing_status": episode.processing_status,
            # Multi-language support
            "available_languages": list(episode.available_languages),
            "default_language": (
                episode.default_language.code if episode.default_language else None
            ),
            # Audio tracks from database
            "audio_tracks": [
                {
                    "language_code": track.language.code,
                    "language_name": track.language.name,
                    "track_label": track.track_label,
                    "is_default": track.is_default,
                    "is_ready": track.is_ready,
                }
                for track in episode.audio_tracks.filter(is_active=True)
            ],
            # Technical metadata
            "cloudflare_metadata": cf_metadata,
            "thumbnails": cf_metadata.get("thumbnails", {}),
        }

        return metadata

    except Exception as e:
        import logging

        logger = logging.getLogger("video_metadata")
        logger.error(f"Failed to get episode metadata: {e}")
        return None


def create_authenticated_stream_url(
    episode, user, request=None, expires_in: int = 1800, language_code: str = None
) -> Optional[str]:
    """
    Create time-limited, user-specific streaming URL with entitlement checks
    and multi-language support

    Performs comprehensive security validation:
    1. Episode access verification (unlock/purchase)
    2. User authentication check  
    3. IP context capture for access control
    4. Short TTL signed URL generation (30 min default)
    5. Language-specific audio track selection

    Used by user_progress module after episode unlock verification
    """
    if not episode.is_streamable:
        return None

    # Entitlement check - verify user has access
    from user_progress.services import EpisodeUnlockService

    unlock_service = EpisodeUnlockService()

    access_check = unlock_service.check_episode_access(user, episode.id)
    if not access_check.get("has_access", False):
        return None

    # Log access request with user and episode context
    if request:
        user_agent = request.META.get("HTTP_USER_AGENT", "")
        import logging
        logger = logging.getLogger("video_access")
        logger.info(
            f"Video access request: user={user.id}, episode={episode.id}, "
            f"user_agent={user_agent[:100]}..."
        )

    # Validate language availability
    available_languages = list(episode.available_languages)
    if language_code and language_code not in available_languages:
        # Fall back to default language
        language_code = (
            episode.default_language.code if episode.default_language else None
        )

    # Build user context for enhanced security
    user_context = {}

    if request:
        # Capture client IP (handle proxy headers)
        x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
        if x_forwarded_for:
            user_context["ip_address"] = x_forwarded_for.split(",")[0].strip()
        else:
            user_context["ip_address"] = request.META.get("REMOTE_ADDR")

        # Capture user agent string for audit logging
        user_context["user_agent"] = request.META.get("HTTP_USER_AGENT", "")

        # Additional security headers
        user_context["referer"] = request.META.get("HTTP_REFERER", "")

    try:
        client = CloudflareStreamClient()
        signed_url = client.create_signed_url(
            episode.cloudflare_video_id,
            user_context=user_context,
            expires_in=expires_in,
            language_code=language_code,
        )

        # Log access for audit trail with language info
        import logging

        from django.utils import timezone

        logger = logging.getLogger("video_access")
        logger.info(
            f"Video access granted: user={user.id}, episode={episode.id}, "
            f"language={language_code}, ip={user_context.get('ip_address')}, "
            f"expires_in={expires_in}, timestamp={timezone.now()}"
        )

        return signed_url

    except Exception as e:
        # Log security failures
        import logging

        logger = logging.getLogger("video_security")
        logger.error(f"Failed to create signed URL: {e}")
        return None


def update_episode_from_cloudflare(episode) -> bool:
    """
    Update episode processing status from Cloudflare
    Used by admin or background tasks
    """
    if not episode.cloudflare_video_id:
        return False

    try:
        client = CloudflareStreamClient()
        video_details = client.get_video_details(episode.cloudflare_video_id)

        # Map Cloudflare status to our status
        cf_status = video_details.get("status", {}).get("state", "")
        status_mapping = {
            "pending": "uploading",
            "inprogress": "processing",
            "ready": "ready",
            "error": "failed",
        }

        new_status = status_mapping.get(cf_status, episode.processing_status)

        if new_status != episode.processing_status:
            episode.processing_status = new_status
            episode.save(update_fields=["processing_status"])
            return True

    except Exception as e:
        print(f"Failed to update episode status: {e}")

    return False
