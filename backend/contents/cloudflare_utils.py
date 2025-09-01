"""
Cloudflare Stream utilities for video upload and management.
Used by contents app for upload and user_progress app for streaming.
Implements video upload, processing status tracking, and signed URL generation.
"""

from typing import Dict, Optional
import time
from django.conf import settings
from cloudflare import Cloudflare


class CloudflareStreamClient:
    """Client for Cloudflare Stream API operations using official Python SDK"""

    def __init__(self):
        self.account_id = getattr(settings, "CLOUDFLARE_ACCOUNT_ID", "")
        self.api_token = getattr(settings, "CLOUDFLARE_API_TOKEN", "")
        self.client = Cloudflare(api_token=self.api_token)

    def create_direct_upload(self, **kwargs) -> Dict:
        """
        Creates a direct upload URL for video files using Cloudflare Stream API.

        Returns a pre-authenticated upload URL that accepts multipart/form-data POST
        requests with the video file. The upload URL is single-use and time-limited.

        Parameters:
        - max_duration_seconds: int (1-36000, default 3600) - Maximum video duration
        - allowed_origins: List[str] - Domains allowed to display the video
        - creator: str (max 64 chars) - Identifier for the media creator
        - meta: dict - Custom metadata for the video
        - require_signed_urls: bool - Whether viewing requires signed URLs
        - thumbnail_timestamp_pct: float (0-1) - Thumbnail position as percentage
        - watermark_uid: str - Watermark profile ID to apply
        - upload_creator: str (max 64 chars) - Identifier for upload creator

        Returns:
            Dict containing 'uid' (video ID) and 'uploadURL' (direct upload endpoint)
        """
        params = {
            "max_duration_seconds": kwargs.get("max_duration_seconds", 3600),
        }

        # Add optional parameters following official API structure
        if "allowed_origins" in kwargs:
            params["allowed_origins"] = kwargs["allowed_origins"]

        if "creator" in kwargs:
            params["creator"] = kwargs["creator"][:64]  # API limit

        if "expiry" in kwargs:
            params["expiry"] = kwargs["expiry"]

        if "meta" in kwargs:
            params["meta"] = kwargs["meta"]

        if "require_signed_urls" in kwargs:
            params["require_signed_urls"] = kwargs["require_signed_urls"]

        if "scheduled_deletion" in kwargs:
            params["scheduled_deletion"] = kwargs["scheduled_deletion"]

        if "thumbnail_timestamp_pct" in kwargs:
            params["thumbnail_timestamp_pct"] = kwargs["thumbnail_timestamp_pct"]

        if "watermark_uid" in kwargs:
            params["watermark"] = {"uid": kwargs["watermark_uid"]}

        if "upload_creator" in kwargs:
            params["upload_creator"] = kwargs["upload_creator"][:64]  # API limit

        result = self.client.stream.direct_upload.create(
            account_id=self.account_id,
            **params
        )

        # Convert SDK response to our expected format
        return {
            "uid": result.uid,
            "uploadURL": result.upload_url,
            "scheduled_deletion": result.scheduled_deletion,
            "watermark": result.watermark,
        }

    def get_video_details(self, video_id: str) -> Dict:
        """
        Retrieves video details and processing status from Cloudflare Stream.

        Args:
            video_id: The Cloudflare video identifier

        Returns:
            Dict containing video metadata including processing status, duration,
            creation timestamps, and security settings
        """
        result = self.client.stream.get(
            account_id=self.account_id,
            identifier=video_id
        )

        # Convert SDK response to our expected format
        return {
            "uid": result.uid,
            "status": getattr(result, 'status', {}).get('state', 'unknown'),
            "duration": result.duration,
            "created": result.created,
            "modified": result.modified,
            "meta": getattr(result, 'meta', {}),
            "requireSignedURLs": getattr(result, 'require_signed_urls', False),
        }

    def get_video_metadata(self, video_id: str) -> Dict:
        """
        Gets comprehensive metadata for a video from Cloudflare Stream.

        This method provides detailed video information including duration,
        processing status, thumbnail URLs, and other metadata.

        Args:
            video_id: The Cloudflare video identifier

        Returns:
            Dict containing video metadata or empty dict if video not found
        """
        try:
            result = self.client.stream.get(
                account_id=self.account_id,
                identifier=video_id
            )

            return {
                "uid": video_id,
                "status": getattr(result, 'status', {}).get('state', 'unknown'),
                "duration": getattr(result, 'duration', 0),
                "height": getattr(result, 'input', {}).get('height', 0),
                "width": getattr(result, 'input', {}).get('width', 0),
                "size": getattr(result, 'size', 0),
                "thumbnail": f"https://videodelivery.net/{video_id}/thumbnails/thumbnail.jpg",
                "preview": f"https://videodelivery.net/{video_id}/preview",
                "ready": getattr(result, 'status', {}).get('state') == 'ready',
                "requireSignedURLs": getattr(result, 'require_signed_urls', False),
            }
        except Exception:
            return {}

    def delete_video(self, video_id: str) -> bool:
        """
        Deletes a video and all its copies from Cloudflare Stream.

        Args:
            video_id: The Cloudflare video identifier to delete

        Returns:
            bool: True if deletion was successful
        """
        self.client.stream.delete(
            account_id=self.account_id,
            identifier=video_id
        )
        return True

    def create_signed_token(self, video_id: str, **kwargs) -> str:
        """
        Creates a signed URL token for secure video access.

        Generates time-limited, cryptographically signed tokens that control
        access to video streams. Tokens can include geographic restrictions,
        IP allowlists, and download permissions.

        Args:
            video_id: The Cloudflare video identifier
            expires_in: int (seconds, default 1800) - Token validity duration
            downloadable: bool - Whether the token allows video downloads
            access_rules: list - Custom access control rules
            user_context: dict - User context for building access rules

        Returns:
            str: The signed token for video access
        """
        current_time = int(time.time())
        expires_in = kwargs.get("expires_in", 1800)  # 30 minutes default

        params = {
            "exp": current_time + expires_in,
            "nbf": current_time,
            "downloadable": kwargs.get("downloadable", False),
        }

        # Add access rules if provided
        if "access_rules" in kwargs:
            params["accessRules"] = kwargs["access_rules"]
        elif "user_context" in kwargs:
            # Build access rules from user context
            access_rules = []

            # Geographic restrictions
            allowed_countries = getattr(settings, "ALLOWED_COUNTRIES", [
                                        "IN", "US", "CA", "GB", "AU"])
            if allowed_countries:
                access_rules.append({
                    "type": "geo",
                    "action": "allow",
                    "country": allowed_countries
                })

            # Add user-specific rules if needed
            user_context = kwargs["user_context"]
            if user_context.get("ip"):
                access_rules.append({
                    "type": "ip.src",
                    "action": "allow",
                    "ip": user_context["ip"]
                })

            if access_rules:
                params["accessRules"] = access_rules

        result = self.client.stream.token.create(
            account_id=self.account_id,
            identifier=video_id,
            **params
        )

        return result.token

    def create_signed_url(
        self,
        video_id: str,
        user_context: Dict = None,
        expires_in: int = 1800,
        language_code: str = None,
    ) -> str:
        """
        Creates a secure, time-limited streaming URL for video playback.

        Combines video delivery URL with signed token for authenticated access.
        The URL includes security controls like geographic restrictions and
        expiration times.

        Args:
            video_id: The Cloudflare video identifier
            user_context: Dict with user info (IP, etc.) for access rules
            expires_in: int (seconds, default 1800) - URL validity duration
            language_code: str - Language code for subtitle selection

        Returns:
            str: Complete signed URL for video streaming
        """
        # Check if video requires signed URLs
        video_details = self.get_video_details(video_id)
        requires_signed = video_details.get("requireSignedURLs", False)

        if not requires_signed:
            # Return direct URL for videos that don't require signing
            stream_url = f"https://videodelivery.net/{video_id}/manifest/video.m3u8"
            if language_code:
                stream_url += f"?lang={language_code}"
            return stream_url

        # Create signed token
        token = self.create_signed_token(
            video_id,
            expires_in=expires_in,
            user_context=user_context
        )

        # Build signed URL
        stream_url = f"https://videodelivery.net/{video_id}/{token}/manifest/video.m3u8"
        if language_code:
            stream_url += f"?lang={language_code}"

        return stream_url


def get_stream_urls(episode) -> Optional[Dict[str, str]]:
    """
    Returns safe video URLs for episode metadata display.

    Provides public thumbnail URLs for video player interfaces.
    Streaming URLs require separate authentication via create_authenticated_stream_url().

    Used by user_progress module for video player metadata and thumbnails.
    """
    if not episode.is_streamable:
        return None

    video_id = episode.cloudflare_video_id

    return {
        "thumbnail": f"https://videodelivery.net/{video_id}/thumbnails/thumbnail.jpg",
        "poster": f"https://videodelivery.net/{video_id}/thumbnails/thumbnail.jpg",
        "thumbnail_default": f"https://videodelivery.net/{video_id}/thumbnails/thumbnail.jpg",
        "thumbnail_animated": f"https://videodelivery.net/{video_id}/thumbnails/thumbnail.gif",
        "preview_url": f"https://videodelivery.net/{video_id}/preview",
        "video_id": video_id,
        # These should be None for security - streaming requires authentication
        "hls": None,
        "mp4": None,
        "embed": None,
    }


def create_authenticated_stream_url(episode, user=None, request=None, expires_in=1800, language_code=None, user_context: Dict = None) -> Optional[str]:
    """
    Creates a time-limited signed streaming URL for an episode.

    This is the primary function used by user_progress module to generate
    authenticated streaming URLs that respect user permissions and episode access.

    Args:
        episode: Episode model instance with cloudflare_video_id
        user: User model instance (for compatibility)
        request: Django request object (for compatibility)
        expires_in: Token expiration time in seconds
        language_code: Language preference (for compatibility)
        user_context: Dict containing user and request metadata (legacy)

    Returns:
        String containing signed streaming URL or None if generation fails
    """
    if not episode.is_streamable:
        return None

    # Use expires_in parameter or fall back to user_context
    expiry = expires_in
    if user_context and "expires_in" in user_context:
        expiry = user_context.get("expires_in", 1800)

    client = CloudflareStreamClient()
    return client.create_signed_url(
        video_id=episode.cloudflare_video_id,
        expires_in=expiry,
    )


def update_episode_from_cloudflare(episode) -> bool:
    """
    Updates episode processing status and metadata from Cloudflare Stream.

    Synchronizes local database with current Cloudflare processing state.
    Used by admin interface and background tasks for status monitoring.

    Args:
        episode: Episode model instance to update

    Returns:
        bool: True if episode was updated, False if no changes or errors
    """
    if not episode.cloudflare_video_id:
        return False

    try:
        client = CloudflareStreamClient()
        video_details = client.get_video_details(episode.cloudflare_video_id)

        # Map Cloudflare status to our status choices
        cf_status = video_details.get("status", "unknown")

        status_mapping = {
            "pendingupload": "pending",
            "downloading": "processing",
            "queued": "processing",
            "inprogress": "processing",
            "ready": "ready",
            "error": "error",
        }

        new_status = status_mapping.get(cf_status, "pending")

        # Update episode if status changed
        updated = False
        if episode.processing_status != new_status:
            episode.processing_status = new_status
            updated = True

        # Update duration if available
        duration = video_details.get("duration")
        if duration and episode.video_duration != duration:
            episode.video_duration = duration
            updated = True

        if updated:
            episode.save(update_fields=["processing_status", "video_duration"])

        return updated

    except Exception as e:
        # Log error but don't raise - this is often called in background
        import logging
        logger = logging.getLogger(__name__)
        logger.error(f"Failed to update episode {episode.pk} from Cloudflare: {e}")
        return False


def get_episode_metadata(episode) -> Optional[Dict]:
    """
    Retrieves comprehensive episode metadata including Cloudflare video details.

    Combines local episode data with Cloudflare Stream technical information
    to provide complete metadata for video players and content management.

    Args:
        episode: Episode model instance

    Returns:
        Dict containing combined episode and video metadata, or None if not streamable
    """
    if not episode.cloudflare_video_id:
        return None

    try:
        client = CloudflareStreamClient()
        video_details = client.get_video_metadata(episode.cloudflare_video_id)

        # Get audio tracks from database with enhanced information
        audio_tracks = []
        for track in episode.audio_tracks.filter(is_active=True):
            audio_tracks.append({
                "language_code": track.language.code,
                "language_name": track.language.name,
                "track_label": track.track_label,
                "is_default": track.is_default,
                "is_ready": track.is_ready,
                "processing_status": track.processing_status,
                "cloudflare_track_id": track.cloudflare_track_id,
            })

        # Get available language codes for compatibility
        available_languages = list(episode.available_languages)

        return {
            "episode_id": episode.id,
            "cloudflare_video_id": episode.cloudflare_video_id,
            "title": episode.title,
            "show_title": episode.show.title,
            "episode_number": episode.episode_number,
            "duration": video_details.get("duration"),
            "status": video_details.get("status"),
            "default_language": episode.language.code if episode.language else None,
            "available_languages": available_languages,
            "audio_tracks": audio_tracks,
            "processing_status": episode.processing_status,
            "is_streamable": episode.is_streamable,
            "created": video_details.get("created"),
            "modified": video_details.get("modified"),
        }

    except Exception as e:
        import logging
        logger = logging.getLogger(__name__)
        logger.error(f"Failed to get metadata for episode {episode.pk}: {e}")
        return None
