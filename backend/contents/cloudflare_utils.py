"""
Cloudflare Stream utilities for video upload and management.
Used by contents app for upload and user_progress app for streaming.
"""

from typing import Dict, Optional

import requests
from django.conf import settings
import time
import logging
import json

logger = logging.getLogger(__name__)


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

    def create_signed_url(self, video_id, user_context=None, expires_in=1800, language_code=None):
        url = f"{self.base_url}/{video_id}/token"

        now = int(time.time())
        if not (1 <= expires_in <= 86400):
            expires_in = 86400  # expires_in must be within 24 hours

        # --- Normalize allowed countries ---
        allowed_countries = getattr(settings, "ALLOWED_COUNTRIES", ["IN", "US", "CA", "GB", "AU"])
        if isinstance(allowed_countries, str):
            allowed_countries = [c.strip().upper() for c in allowed_countries.split(",") if c.strip()]
        elif isinstance(allowed_countries, (list, tuple, set)):
            allowed_countries = [str(c).strip().upper() for c in allowed_countries if str(c).strip()]
        else:
            allowed_countries = []

        logger.debug(f"[StreamToken] Allowed countries after normalization: {allowed_countries}")

        access_rules = []

        # --- Country-based rule ---
        if allowed_countries:
            access_rules.append({
                "type": "ip.geoip.country",
                "action": "allow",
                "country": allowed_countries,
            })

        # --- IP allow rule ---
        if user_context and user_context.get("ip_address"):
            ip = str(user_context["ip_address"]).strip()
            logger.debug(f"[StreamToken] Raw user IP: {ip}")
            if ip:
                if "/" not in ip:
                    ip = f"{ip}/32" if ":" not in ip else f"{ip}/128"
                logger.debug(f"[StreamToken] Normalized IP for access rule: {ip}")
                access_rules.append({
                    "type": "ip.src",
                    "action": "allow",
                    "ip": [ip],
                })

        # --- Add catch-all block rule only if others exist ---
        if access_rules:
            access_rules.append({
                "type": "any",
                "action": "block",
            })

        payload = {
            "exp": now + expires_in,
            "nbf": now - 60,
            "downloadable": False,
            "accessRules": access_rules,
        }

        logger.info(f"[StreamToken] Sending payload to Cloudflare:\n{json.dumps(payload, indent=2)}")

        headers = {**self.headers, "Content-Type": "application/json"}

        try:
            resp = requests.post(url, json=payload, headers=headers, timeout=20)
            resp.raise_for_status()
            logger.info(f"[StreamToken] Response {resp.status_code}: {resp.text}")
        except requests.HTTPError as e:
            logger.error(f"[StreamToken] Cloudflare token API error: {resp.status_code} {resp.text}")
            raise RuntimeError(f"Cloudflare token API error: {resp.text}") from e

        token = resp.json()["result"]["token"]

        # Build HLS URL (token replaces the video id segment)
        base_url = f"https://videodelivery.net/{video_id}/{token}"
        stream_url = f"{base_url}/manifest/video.m3u8"
        if language_code:
            stream_url += f"?lang={language_code}"

        logger.debug(f"[StreamToken] Final stream URL: {stream_url}")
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
    SECURITY UPDATE: Only returns public thumbnail URLs

    For streaming URLs, use create_authenticated_stream_url() which performs
    proper entitlement checks and creates signed URLs

    Used by user_progress module for video player metadata only
    """
    if not episode.is_streamable:
        return None

    video_id = episode.cloudflare_video_id

    base_thumb_url = f"https://videodelivery.net/{video_id}/thumbnails"

    return {
        # NO DIRECT STREAMING URLS - Security enforcement
        "hls": None,  # Must use create_authenticated_stream_url()
        "mp4": None,  # Must use create_authenticated_stream_url()
        "embed": None,  # Must use create_authenticated_stream_url()
        # Public thumbnails are allowed
        "thumbnail": f"{base_thumb_url}/thumbnail.jpg",
        "poster": f"{base_thumb_url}/thumbnail.jpg?time=1s",
    }


def get_episode_metadata(episode) -> Optional[Dict]:
    """
    Get comprehensive episode metadata including multi-language support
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
            # Platform restrictions
            "platform_restrictions": (
                getattr(episode, "metadata", None)
                and episode.metadata.allowed_platforms
                or ["android", "ios"]
            ),
            "is_mobile_only": True,  # Always true for our implementation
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
    3. Mobile platform validation (Android/iOS only)
    4. IP and device context capture
    5. Short TTL signed URL generation (30 min default)
    6. Language-specific audio track selection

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

    # Validate platform restrictions
    if request:
        user_agent = request.META.get("HTTP_USER_AGENT", "")
        mobile_platforms = ["Android", "iPhone", "iPad", "Mobile", "okhttp"] # okhttp is a expo platform name
        is_mobile = any(platform in user_agent for platform in mobile_platforms)

        if not is_mobile:
            import logging

            logger = logging.getLogger("video_security")
            logger.warning(
                f"Non-mobile access attempt blocked: user={user.id}, "
                f"user_agent={user_agent}"
            )
            return None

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

        # Capture user agent for device verification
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

    except ValueError as e:
        # Handle mobile restriction errors
        import logging

        logger = logging.getLogger("video_security")
        logger.warning(f"Platform restriction error: {e}")
        return None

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
