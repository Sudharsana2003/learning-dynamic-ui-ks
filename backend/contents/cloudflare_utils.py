"""
Cloudflare Stream utilities for video upload and management.
Used by contents app for upload and user_progress app for streaming.
Implements video upload, processing status tracking, and signed URL generation.
Uses Option 2 (self-signing keys) for secure token generation.
"""

import logging
from typing import Dict, Optional

from cloudflare import Cloudflare

from django.conf import settings

from core.cloudflare_settings import CloudflareResponse, get_cloudflare_config

from .stream_key_manager import create_signed_token

logger = logging.getLogger(__name__)


class CloudflareStreamClient:
    """
    Client for Cloudflare Stream API operations and secure video streaming.

    Provides comprehensive video management including upload, metadata retrieval,
    and signed URL generation using self-signed JWT tokens (Option 2).
    Optimized for performance by avoiding API calls for token generation.

    All methods return standardized CloudflareResponse objects for
    consistent error handling across the application.
    """

    def __init__(self):
        self.account_id = getattr(settings, "CLOUDFLARE_ACCOUNT_ID", "")
        self.api_token = getattr(settings, "CLOUDFLARE_API_TOKEN", "")
        self.config = get_cloudflare_config()

        if not self.account_id or not self.api_token:
            raise ValueError(
                "CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be set in settings"
            )

        self.client = Cloudflare(api_token=self.api_token)

    def create_direct_upload(self, **kwargs) -> CloudflareResponse:
        """
        Creates a direct upload URL for video files using Cloudflare Stream API.

        Returns a pre-authenticated upload URL that accepts multipart/form-data POST
        requests with the video file. The upload URL is single-use and time-limited.

        Parameters:
        - max_duration_seconds: int (1-36000, default from config) - Maximum video duration
        - allowed_origins: List[str] - Domains allowed to display the video
        - creator: str (max 64 chars) - Identifier for the media creator
        - meta: dict - Custom metadata for the video
        - require_signed_urls: bool - Whether viewing requires signed URLs
        - thumbnail_timestamp_pct: float (0-1) - Thumbnail position as percentage
        - watermark_uid: str - Watermark profile ID to apply
        - upload_creator: str (max 64 chars) - Identifier for upload creator

        Returns:
            CloudflareResponse containing 'uid' (video ID) and 'uploadURL' (direct upload endpoint)
        """
        try:
            upload_config = self.config.get_upload_config()

            params = {
                "max_duration_seconds": kwargs.get(
                    "max_duration_seconds", upload_config["max_duration_seconds"]
                ),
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
            else:
                # Default to requiring signed URLs for security
                params["require_signed_urls"] = True

            if "scheduled_deletion" in kwargs:
                params["scheduled_deletion"] = kwargs["scheduled_deletion"]

            if "thumbnail_timestamp_pct" in kwargs:
                params["thumbnail_timestamp_pct"] = kwargs["thumbnail_timestamp_pct"]

            if "watermark_uid" in kwargs:
                params["watermark"] = {"uid": kwargs["watermark_uid"]}

            if "upload_creator" in kwargs:
                params["upload_creator"] = kwargs["upload_creator"][:64]  # API limit

            logger.info(
                f"Creating direct upload URL with params: {list(params.keys())}"
            )

            result = self.client.stream.direct_upload.create(
                account_id=self.account_id, **params
            )

            # Convert SDK response to our expected format
            response_data = {
                "uid": result.uid,
                "uploadURL": result.upload_url,
                "scheduled_deletion": result.scheduled_deletion,
                "watermark": result.watermark,
            }

            logger.info(
                f"Successfully created direct upload URL for video ID: {result.uid}"
            )
            return CloudflareResponse.success_response(response_data)

        except Exception as e:
            logger.error(f"Failed to create direct upload URL: {e}")
            return CloudflareResponse.error_response(
                error=f"Failed to create upload URL: {str(e)}",
                error_code="UPLOAD_URL_CREATION_FAILED",
            )

    def create_tus_upload(self, file_size: int, **kwargs) -> CloudflareResponse:
        """
        Creates a TUS-compatible resumable upload endpoint for large video files.

        Uses Cloudflare's TUS protocol support for resumable uploads.
        Recommended for files >200MB or when resume capability is needed.

        Parameters:
        - file_size: int - Size of the file in bytes (required for TUS)
        - max_duration_seconds: int - Maximum video duration (default from config)
        - require_signed_urls: bool - Whether viewing requires signed URLs (default: True)

        Returns:
            CloudflareResponse containing 'uid' (video ID) and 'tusEndpoint' (TUS upload URL)
        """
        import base64

        import requests

        try:
            upload_config = self.config.get_upload_config()
            max_duration = kwargs.get(
                "max_duration_seconds", upload_config["max_duration_seconds"]
            )
            require_signed = kwargs.get("require_signed_urls", True)

            # Build Upload-Metadata header (base64 encoded values)
            metadata_parts = [
                f"maxDurationSeconds {base64.b64encode(str(max_duration).encode()).decode()}"
            ]
            if require_signed:
                metadata_parts.append("requiresignedurls")

            upload_metadata = ",".join(metadata_parts)

            # Call Cloudflare TUS endpoint
            url = f"https://api.cloudflare.com/client/v4/accounts/{self.account_id}/stream?direct_user=true"
            headers = {
                "Authorization": f"Bearer {self.api_token}",
                "Tus-Resumable": "1.0.0",
                "Upload-Length": str(file_size),
                "Upload-Metadata": upload_metadata,
            }

            logger.info(
                f"Creating TUS upload endpoint for file size: {file_size} bytes"
            )

            response = requests.post(url, headers=headers, timeout=30)

            if response.status_code in [200, 201]:
                # TUS endpoint is in Location header
                tus_endpoint = response.headers.get("Location")

                if not tus_endpoint:
                    return CloudflareResponse.error_response(
                        error="TUS endpoint not returned in Location header",
                        error_code="TUS_ENDPOINT_MISSING",
                    )

                # Extract video ID from the TUS endpoint URL
                # Format: https://api.cloudflare.com/.../stream/{video_id}?tusv2=true
                # Must strip query parameters to get clean video ID
                video_id_with_params = tus_endpoint.rstrip("/").split("/")[-1]
                video_id = video_id_with_params.split("?")[
                    0
                ]  # Remove query params like ?tusv2=true

                logger.info(
                    f"Successfully created TUS upload endpoint for video ID: {video_id}"
                )

                return CloudflareResponse.success_response(
                    {
                        "uid": video_id,
                        "tusEndpoint": tus_endpoint,
                        "uploadURL": tus_endpoint,  # For compatibility with existing frontend
                    }
                )
            else:
                error_msg = f"TUS endpoint creation failed: {response.status_code} - {response.text}"
                logger.error(error_msg)
                return CloudflareResponse.error_response(
                    error=error_msg, error_code="TUS_ENDPOINT_CREATION_FAILED"
                )

        except Exception as e:
            logger.error(f"Failed to create TUS upload endpoint: {e}")
            return CloudflareResponse.error_response(
                error=f"Failed to create TUS endpoint: {str(e)}",
                error_code="TUS_ENDPOINT_EXCEPTION",
            )

    def _convert_google_drive_url(self, url: str) -> str:
        """
        Convert Google Drive share URLs to direct download URLs.

        Args:
            url: Original URL (can be share link or already direct)

        Returns:
            Direct download URL suitable for Cloudflare
        """
        import re

        # Pattern 1: https://drive.google.com/file/d/FILE_ID/view?usp=sharing
        match = re.search(r"drive\.google\.com/file/d/([a-zA-Z0-9_-]+)", url)
        if match:
            file_id = match.group(1)
            direct_url = f"https://drive.google.com/uc?export=download&id={file_id}"
            logger.info(f"Converted Google Drive URL: {url} -> {direct_url}")
            return direct_url

        # Pattern 2: https://drive.google.com/open?id=FILE_ID
        match = re.search(r"drive\.google\.com/open\?id=([a-zA-Z0-9_-]+)", url)
        if match:
            file_id = match.group(1)
            direct_url = f"https://drive.google.com/uc?export=download&id={file_id}"
            logger.info(f"Converted Google Drive URL: {url} -> {direct_url}")
            return direct_url

        # Already a direct URL or not Google Drive
        return url

    def upload_from_url(self, video_url: str, **kwargs) -> CloudflareResponse:
        """
        Upload a video to Cloudflare Stream from a publicly accessible URL.

        This method tells Cloudflare to download the video from the provided URL.
        Useful for importing videos from Google Drive, Dropbox, or other hosting services.

        Args:
            video_url: Publicly accessible URL to the video file
            **kwargs: Additional metadata (same as create_direct_upload)

        Returns:
            CloudflareResponse with video ID and processing status
        """

        import requests

        try:
            # Convert Google Drive URLs to direct download format
            video_url = self._convert_google_drive_url(video_url)

            # Set default parameters for security
            kwargs.setdefault("require_signed_urls", True)
            kwargs.setdefault("creator", "url-import")  # Prepare metadata
            metadata = {}
            if "meta" in kwargs:
                metadata = kwargs.pop("meta")

            # Add source URL to metadata
            metadata["source_url"] = video_url

            # Build request payload
            payload = {
                "url": video_url,
                "meta": metadata,
                "requireSignedURLs": kwargs.get("require_signed_urls", True),
            }

            if "watermark_uid" in kwargs:
                payload["watermark"] = {"uid": kwargs["watermark_uid"]}

            if "max_duration_seconds" in kwargs:
                payload["maxDurationSeconds"] = kwargs["max_duration_seconds"]

            # Make API request
            url = f"https://api.cloudflare.com/client/v4/accounts/{self.account_id}/stream/copy"
            headers = {
                "Authorization": f"Bearer {self.api_token}",
                "Content-Type": "application/json",
            }

            logger.info(f"Initiating upload from URL: {video_url}")
            response = requests.post(url, json=payload, headers=headers, timeout=30)

            if response.status_code in [200, 201]:
                data = response.json()
                result = data.get("result", {})

                video_id = result.get("uid")
                if not video_id:
                    return CloudflareResponse.error_response(
                        error="Upload initiated but no video ID returned",
                        error_code="MISSING_VIDEO_ID",
                    )

                logger.info(f"Successfully initiated URL upload, video ID: {video_id}")
                return CloudflareResponse.success_response(
                    {
                        "video_id": video_id,  # Use consistent key name
                        "uid": video_id,  # Keep for backward compatibility
                        "status": result.get("status", {}).get("state", "queued"),
                        "message": "Video is being downloaded and processed from URL",
                    }
                )
            else:
                error_msg = (
                    f"URL upload failed: {response.status_code} - {response.text}"
                )
                logger.error(error_msg)
                return CloudflareResponse.error_response(
                    error=error_msg, error_code="URL_UPLOAD_FAILED"
                )

        except Exception as e:
            logger.error(f"Exception during URL upload: {e}")
            return CloudflareResponse.error_response(
                error=f"Failed to upload from URL: {str(e)}",
                error_code="URL_UPLOAD_EXCEPTION",
            )

    def upload_video(self, file_path: str, **kwargs) -> CloudflareResponse:
        """
        Uploads a video file to Cloudflare Stream using direct upload URL.

        This method uses Cloudflare's recommended direct upload approach which is
        optimized for large files. It creates a direct upload URL and streams the
        file directly to Cloudflare's servers with progress tracking and retry logic.

        Args:
            file_path: Path to the video file to upload
            **kwargs: Additional parameters for the upload (same as create_direct_upload)

        Returns:
            CloudflareResponse containing upload result with video ID and processing status
        """
        import os

        import requests
        from requests.adapters import HTTPAdapter
        from urllib3.util.retry import Retry

        if not os.path.exists(file_path):
            return CloudflareResponse.error_response(
                error=f"Video file not found: {file_path}", error_code="FILE_NOT_FOUND"
            )

        # Check file size and warn for very large files
        file_size = os.path.getsize(file_path)
        file_size_mb = file_size / (1024 * 1024)
        upload_config = self.config.get_upload_config()

        if file_size > upload_config["max_file_size"]:
            max_size_mb = upload_config["max_file_size"] / (1024 * 1024)
            return CloudflareResponse.error_response(
                error=f"File too large ({file_size_mb:.1f}MB). Maximum size is {max_size_mb:.1f}MB.",
                error_code="FILE_TOO_LARGE",
            )

        if file_size_mb > 1024:  # 1GB
            logger.warning(
                f"Uploading large file ({file_size_mb:.1f}MB). This may take several minutes."
            )

        # Set default parameters for security
        kwargs.setdefault("require_signed_urls", True)
        kwargs.setdefault("creator", "backend-upload")

        try:
            # Create direct upload URL
            upload_response = self.create_direct_upload(**kwargs)
            if not upload_response.success:
                return upload_response

            upload_info = upload_response.data
            upload_url = upload_info["uploadURL"]
            video_id = upload_info["uid"]

            logger.info(
                f"Starting upload of {file_path} ({file_size_mb:.1f}MB) to Cloudflare Stream"
            )

            # Setup session with retry strategy for large uploads
            session = requests.Session()
            retry_strategy = Retry(
                total=3, status_forcelist=[429, 500, 502, 503, 504], backoff_factor=1
            )
            adapter = HTTPAdapter(max_retries=retry_strategy)
            session.mount("http://", adapter)
            session.mount("https://", adapter)

            # Upload the file with timeout appropriate for file size
            # Minimum 5 minutes, plus 1 minute per 100MB
            timeout = max(300, int(file_size_mb / 100 * 60))

            with open(file_path, "rb") as f:
                files = {"file": f}
                response = session.post(
                    upload_url, files=files, timeout=timeout, stream=True
                )

            if response.status_code in [200, 201]:
                logger.info(f"Video upload successful. Video ID: {video_id}")
                return CloudflareResponse.success_response(
                    {
                        "video_id": video_id,
                        "status": "uploading",
                        "message": f"Video uploaded successfully. ID: {video_id}",
                        "file_size_mb": round(file_size_mb, 1),
                    }
                )
            else:
                logger.error(
                    f"Upload failed with status {response.status_code}: {response.text}"
                )
                return CloudflareResponse.error_response(
                    error=f"Upload failed with status {response.status_code}: {response.text}",
                    error_code="UPLOAD_FAILED",
                )

        except requests.exceptions.Timeout:
            logger.error(f"Upload timeout for {file_path} after {timeout} seconds")
            return CloudflareResponse.error_response(
                error=f"Upload timed out after {timeout} seconds. File may be too large or connection too slow.",
                error_code="UPLOAD_TIMEOUT",
            )
        except requests.exceptions.ConnectionError as e:
            logger.error(f"Connection error during upload of {file_path}: {e}")
            return CloudflareResponse.error_response(
                error=f"Connection error during upload: {str(e)}",
                error_code="CONNECTION_ERROR",
            )
        except Exception as e:
            logger.error(f"Failed to upload video {file_path}: {e}")
            return CloudflareResponse.error_response(
                error=f"Upload failed: {str(e)}", error_code="UPLOAD_ERROR"
            )

    def get_video_details(self, video_id: str) -> CloudflareResponse:
        """
        Retrieves video details and processing status from Cloudflare Stream.

        Args:
            video_id: The Cloudflare video identifier

        Returns:
            CloudflareResponse containing video metadata including processing status,
            duration, creation timestamps, and security settings
        """
        try:
            logger.debug(f"Fetching video details for {video_id}")

            result = self.client.stream.get(
                account_id=self.account_id, identifier=video_id
            )

            if result is None:
                logger.warning(f"Cloudflare API returned None for video {video_id}")
                return CloudflareResponse.error_response(
                    error=f"Video {video_id} not found or inaccessible",
                    error_code="VIDEO_NOT_FOUND",
                )

            # Parse video metadata from Cloudflare API response
            video_details = {
                "uid": getattr(result, "uid", video_id),
                "status": self._safe_get_status(result),
                "duration": getattr(result, "duration", 0),
                "created": getattr(result, "created", None),
                "modified": getattr(result, "modified", None),
                "meta": getattr(result, "meta", {}),
                "requireSignedURLs": getattr(result, "require_signed_urls", False),
            }

            logger.debug(f"Successfully retrieved video details for {video_id}")

            return CloudflareResponse.success_response(video_details)

        except Exception as e:
            logger.error(f"Failed to get video details for {video_id}: {e}")
            return CloudflareResponse.error_response(
                error=f"Failed to retrieve video details: {str(e)}",
                error_code="VIDEO_DETAILS_ERROR",
            )

    def _safe_get_status(self, result):
        """Safely extract status from Cloudflare API result"""
        try:
            if hasattr(result, "status") and result.status:
                if hasattr(result.status, "state"):
                    return result.status.state
                elif isinstance(result.status, dict):
                    return result.status.get("state", "unknown")
            return "unknown"
        except Exception:
            return "unknown"

    def _get_default_video_details(self, video_id: str) -> Dict:
        """Return safe default video details when API fails"""
        return {
            "uid": video_id,
            "status": "unknown",
            "duration": 0,
            "created": None,
            "modified": None,
            "meta": {},
            "requireSignedURLs": False,
        }

    def get_video_metadata(self, video_id: str) -> CloudflareResponse:
        """
        Gets comprehensive metadata for a video from Cloudflare Stream.

        This method provides detailed video information including duration,
        processing status, thumbnail URLs, and other metadata.

        Args:
            video_id: The Cloudflare video identifier

        Returns:
            CloudflareResponse containing video metadata or error information
        """
        try:
            result = self.client.stream.get(
                account_id=self.account_id, identifier=video_id
            )

            # Safely extract status using helper method
            status_state = self._safe_get_status(result)

            # Safe attribute access for input info
            input_info = getattr(result, "input", None)
            height = 0
            width = 0
            if input_info:
                height = getattr(input_info, "height", 0)
                width = getattr(input_info, "width", 0)

            metadata = {
                "uid": video_id,
                "status": status_state,
                "duration": getattr(result, "duration", 0),
                "height": height,
                "width": width,
                "size": getattr(result, "size", 0),
                "thumbnail": f"https://videodelivery.net/{video_id}/thumbnails/thumbnail.jpg",
                "preview": f"https://videodelivery.net/{video_id}/preview",
                "ready": status_state == "ready",
                "requireSignedURLs": getattr(result, "require_signed_urls", False),
            }

            logger.debug(f"Successfully retrieved metadata for video {video_id}")
            return CloudflareResponse.success_response(metadata)

        except Exception as e:
            logger.error(f"Failed to get video metadata for {video_id}: {e}")
            return CloudflareResponse.error_response(
                error=f"Failed to retrieve video metadata: {str(e)}",
                error_code="METADATA_ERROR",
            )

    def delete_video(self, video_id: str) -> CloudflareResponse:
        """
        Deletes a video and all its copies from Cloudflare Stream.

        Args:
            video_id: The Cloudflare video identifier to delete

        Returns:
            CloudflareResponse indicating success or failure
        """
        try:
            self.client.stream.delete(account_id=self.account_id, identifier=video_id)
            logger.info(f"Successfully deleted video {video_id}")
            return CloudflareResponse.success_response(
                {"video_id": video_id, "message": "Video deleted successfully"}
            )
        except Exception as e:
            logger.error(f"Failed to delete video {video_id}: {e}")
            return CloudflareResponse.error_response(
                error=f"Failed to delete video: {str(e)}", error_code="DELETE_FAILED"
            )

    # --- Caption/Subtitle Methods ---

    def upload_caption(
        self, video_id: str, language: str, vtt_content: str
    ) -> CloudflareResponse:
        """
        Upload a WebVTT caption/subtitle file to a Cloudflare Stream video.

        Uses direct HTTP PUT to Cloudflare API with multipart form data,
        bypassing the SDK which has encoding issues with the file parameter.

        Args:
            video_id: Cloudflare video identifier
            language: Language code (e.g. 'en', 'ta', 'tae' for Tanglish)
            vtt_content: WebVTT file content as string

        Returns:
            CloudflareResponse indicating success or failure
        """
        import requests as http_requests

        try:
            base = "https://api.cloudflare.com/client/v4"
            url = f"{base}/accounts/{self.account_id}/stream/{video_id}/captions/{language}"
            headers = {
                "Authorization": f"Bearer {self.api_token}",
            }
            files = {
                "file": ("captions.vtt", vtt_content.encode("utf-8"), "text/vtt"),
            }

            logger.info(f"Uploading caption for video {video_id}, language: {language}")
            response = http_requests.put(url, headers=headers, files=files, timeout=30)

            if response.status_code in [200, 201]:
                logger.info(
                    f"Successfully uploaded caption for video {video_id}, language: {language}"
                )
                return CloudflareResponse.success_response(
                    {
                        "video_id": video_id,
                        "language": language,
                        "message": f"Caption '{language}' uploaded successfully",
                    }
                )
            else:
                error_msg = f"HTTP {response.status_code}: {response.text}"
                logger.error(
                    f"Failed to upload caption for video {video_id}: {error_msg}"
                )
                return CloudflareResponse.error_response(
                    error=f"Failed to upload caption: {error_msg}",
                    error_code="CAPTION_UPLOAD_FAILED",
                )
        except Exception as e:
            logger.error(
                f"Failed to upload caption for video {video_id}, language {language}: {e}"
            )
            return CloudflareResponse.error_response(
                error=f"Failed to upload caption: {str(e)}",
                error_code="CAPTION_UPLOAD_FAILED",
            )

    def delete_caption(self, video_id: str, language: str) -> CloudflareResponse:
        """
        Delete a caption/subtitle track from a Cloudflare Stream video.

        Args:
            video_id: Cloudflare video identifier
            language: BCP 47 language tag to delete

        Returns:
            CloudflareResponse indicating success or failure
        """
        try:
            logger.info(f"Deleting caption for video {video_id}, language: {language}")
            self.client.stream.captions.language.delete(
                language,
                account_id=self.account_id,
                identifier=video_id,
            )
            logger.info(
                f"Successfully deleted caption for video {video_id}, language: {language}"
            )
            return CloudflareResponse.success_response(
                {
                    "video_id": video_id,
                    "language": language,
                    "message": f"Caption '{language}' deleted successfully",
                }
            )
        except Exception as e:
            logger.error(
                f"Failed to delete caption for video {video_id}, language {language}: {e}"
            )
            return CloudflareResponse.error_response(
                error=f"Failed to delete caption: {str(e)}",
                error_code="CAPTION_DELETE_FAILED",
            )

    def list_captions(self, video_id: str) -> CloudflareResponse:
        """
        List all caption/subtitle tracks for a Cloudflare Stream video.

        Args:
            video_id: Cloudflare video identifier

        Returns:
            CloudflareResponse containing list of caption tracks
        """
        try:
            result = self.client.stream.captions.get(
                account_id=self.account_id,
                identifier=video_id,
            )
            captions = []
            for caption in result:
                captions.append(
                    {
                        "language": getattr(caption, "language", ""),
                        "label": getattr(caption, "label", ""),
                        "status": getattr(caption, "status", ""),
                    }
                )
            return CloudflareResponse.success_response({"captions": captions})
        except Exception as e:
            logger.error(f"Failed to list captions for video {video_id}: {e}")
            return CloudflareResponse.error_response(
                error=f"Failed to list captions: {str(e)}",
                error_code="CAPTION_LIST_FAILED",
            )

    def create_signed_token(self, video_id: str, **kwargs) -> str:
        """
        Creates a self-signed JWT token for secure video access using Option 2.

        Generates time-limited, cryptographically signed JWT tokens that control
        access to video streams. Uses local RSA keys for signing, avoiding API calls
        for better performance.

        Args:
            video_id: The Cloudflare video identifier
            expires_in: int (seconds, default 1800) - Token validity duration
            downloadable: bool - Whether the token allows video downloads

        Returns:
            str: The signed JWT token for video access
        """
        try:
            expires_in = kwargs.get("expires_in", 1800)  # 30 minutes default
            downloadable = kwargs.get("downloadable", False)

            # Use the stream key manager to create signed JWT token
            token = create_signed_token(
                video_id=video_id, expires_in=expires_in, downloadable=downloadable
            )

            return token

        except Exception as e:
            logger.error(
                f"Failed to create self-signed token for video {video_id}: {e}"
            )
            raise Exception("Failed to generate signed token")

    def create_signed_url(
        self,
        video_id: str,
        expires_in: int = None,
    ) -> CloudflareResponse:
        """
        Creates a secure, time-limited streaming URL for video playback.

        Generates URLs with self-signed JWT tokens that provide authenticated
        access to video content. Assumes all videos require signed URLs for
        better security and performance (avoids expensive API calls).

        Language selection is handled at the player level, not in the URL.
        Quality selection is handled client-side via clientBandwidthHint parameter.

        Args:
            video_id: The Cloudflare video identifier
            expires_in: Token validity duration in seconds (default: from config)

        Returns:
            CloudflareResponse containing the signed URL or error information
        """
        try:
            if expires_in is None:
                expires_in = self.config.get_security_config()["default_ttl"]

            # Create signed token for protected videos
            token = self.create_signed_token(video_id, expires_in=expires_in)

            if not token:
                return CloudflareResponse.error_response(
                    error="Failed to create signed token",
                    error_code="TOKEN_CREATION_FAILED",
                )

            # Build signed URL using JWT token format for Option 2
            # Quality parameters are added client-side, not server-side
            stream_url = f"https://videodelivery.net/{token}/manifest/video.m3u8"

            return CloudflareResponse.success_response(
                {
                    "url": stream_url,
                    "type": "signed",
                    "expires_in": expires_in,
                }
            )

        except Exception as e:
            logger.error(f"Failed to create signed URL for video {video_id}: {e}")
            return CloudflareResponse.error_response(
                error=f"Failed to create signed URL: {str(e)}",
                error_code="SIGNED_URL_ERROR",
            )

    # === AUDIO TRACK MANAGEMENT ===
    # Methods for managing multi-language audio tracks in Cloudflare Stream videos

    def get_video_audio_tracks(self, video_id: str) -> CloudflareResponse:
        """
        Get all audio tracks for a video from Cloudflare Stream

        Args:
            video_id: Cloudflare Stream video identifier

        Returns:
            CloudflareResponse with list of audio track dictionaries containing uid, label, default, status
        """
        try:
            response = self.client.stream.audio_tracks.get(
                identifier=video_id, account_id=self.account_id
            )

            # The response is a SyncSinglePage object with result dict
            # result contains 'audio' key with list of audio tracks
            audio_tracks_raw = response.result.get("audio", [])

            audio_tracks = []
            for track in audio_tracks_raw:
                audio_tracks.append(
                    {
                        "uid": track.get("uid"),
                        "label": track.get("label", ""),
                        "default": track.get("default", False),
                        "status": track.get("status", "ready"),
                        "language": track.get("language", None),
                    }
                )

            logger.info(
                f"Retrieved {len(audio_tracks)} audio tracks for video {video_id}"
            )
            return CloudflareResponse.success_response(audio_tracks)

        except Exception as e:
            logger.error(f"Failed to get audio tracks for video {video_id}: {str(e)}")
            return CloudflareResponse.error_response(
                error=f"Failed to retrieve audio tracks: {str(e)}",
                error_code="AUDIO_TRACKS_ERROR",
            )

    def delete_audio_track(
        self, video_id: str, audio_track_id: str
    ) -> CloudflareResponse:
        """
        Delete an audio track from Cloudflare Stream

        Args:
            video_id: Cloudflare Stream video identifier
            audio_track_id: Audio track identifier to delete

        Returns:
            CloudflareResponse indicating success or failure
        """
        try:
            self.client.stream.audio_tracks.delete(
                identifier=video_id,
                audio_identifier=audio_track_id,
                account_id=self.account_id,
            )

            logger.info(f"Deleted audio track {audio_track_id} from video {video_id}")
            return CloudflareResponse.success_response(
                {"message": f"Audio track {audio_track_id} deleted successfully"}
            )

        except Exception as e:
            logger.error(
                f"Failed to delete audio track {audio_track_id} from video {video_id}: {str(e)}"
            )
            return CloudflareResponse.error_response(
                error=f"Failed to delete audio track: {str(e)}",
                error_code="AUDIO_TRACK_DELETE_ERROR",
            )

    def edit_audio_track(
        self,
        video_id: str,
        audio_track_id: str,
        label: Optional[str] = None,
        default: Optional[bool] = None,
    ) -> CloudflareResponse:
        """
        Edit an audio track in Cloudflare Stream

        Args:
            video_id: Cloudflare Stream video identifier
            audio_track_id: Audio track identifier to edit
            label: New label for the audio track
            default: Whether this should be the default audio track

        Returns:
            CloudflareResponse with updated audio track information
        """
        try:
            params = {}
            if label is not None:
                params["label"] = label
            if default is not None:
                params["default"] = default

            response = self.client.stream.audio_tracks.edit(
                identifier=video_id,
                audio_identifier=audio_track_id,
                account_id=self.account_id,
                **params,
            )

            updated_track = {
                "uid": response.uid,
                "label": response.label,
                "default": getattr(response, "default", False),
                "status": getattr(response, "status", "ready"),
            }

            logger.info(f"Updated audio track {audio_track_id} in video {video_id}")
            return CloudflareResponse.success_response(updated_track)

        except Exception as e:
            logger.error(
                f"Failed to edit audio track {audio_track_id} in video {video_id}: {str(e)}"
            )
            return CloudflareResponse.error_response(
                error=f"Failed to edit audio track: {str(e)}",
                error_code="AUDIO_TRACK_EDIT_ERROR",
            )

    def upload_audio_track_from_url(
        self, video_id: str, audio_url: str, label: str, default: bool = False
    ) -> CloudflareResponse:
        """
        Uploads audio track from URL to existing Cloudflare Stream video.
        Supports setting language metadata via label field.

        Args:
            video_id: Cloudflare Stream video identifier
            audio_url: Publicly accessible URL of the audio file
            label: Track label (used for language identification)
            default: Whether this should be the default audio track

        Returns:
            CloudflareResponse with audio track information including uid and status
        """
        try:
            # Add audio track to video from URL using Cloudflare Stream API
            response = self.client.stream.audio_tracks.copy(
                identifier=video_id,
                account_id=self.account_id,
                label=label,
                url=audio_url,
            )

            track_info = {
                "uid": response.uid,
                "label": response.label,
                "default": False,  # Will be set below if needed
                "status": getattr(response, "status", "processing"),
            }

            # Set as default audio track if requested
            if default:
                try:
                    edit_response = self.edit_audio_track(
                        video_id=video_id,
                        audio_track_id=response.uid,
                        default=True,
                        label=label,
                    )
                    if edit_response.success:
                        track_info["default"] = True
                    else:
                        logger.warning(
                            f"Failed to set audio track as default: {edit_response.error}"
                        )
                except Exception as edit_error:
                    logger.warning(
                        f"Failed to set audio track as default: {str(edit_error)}"
                    )

            return CloudflareResponse.success_response(track_info)

        except Exception as e:
            logger.error(
                f"Failed to add audio track from URL to video {video_id}: {str(e)}"
            )
            return CloudflareResponse.error_response(
                error=f"Failed to upload audio track from URL: {str(e)}",
                error_code="AUDIO_TRACK_UPLOAD_ERROR",
            )

    def list_videos(self, **kwargs) -> CloudflareResponse:
        """
        List videos in the Cloudflare Stream account

        Args:
            **kwargs: Optional parameters like limit, after, before

        Returns:
            CloudflareResponse with list of videos
        """
        try:
            params = {}
            if "limit" in kwargs:
                params["limit"] = kwargs["limit"]
            if "after" in kwargs:
                params["after"] = kwargs["after"]
            if "before" in kwargs:
                params["before"] = kwargs["before"]

            response = self.client.stream.list(account_id=self.account_id, **params)

            videos = []
            for video in response:
                videos.append(
                    {
                        "uid": video.uid,
                        "status": (
                            getattr(video, "status", {}).get("state", "unknown")
                            if hasattr(video, "status")
                            else "unknown"
                        ),
                        "created": getattr(video, "created", None),
                        "duration": getattr(video, "duration", 0),
                        "meta": getattr(video, "meta", {}),
                        "requireSignedURLs": getattr(
                            video, "require_signed_urls", False
                        ),
                    }
                )

            logger.info(f"Retrieved {len(videos)} videos from Cloudflare Stream")
            return CloudflareResponse.success_response(videos)

        except Exception as e:
            logger.error(f"Failed to list videos: {str(e)}")
            return CloudflareResponse.error_response(
                error=f"Failed to list videos: {str(e)}", error_code="VIDEO_LIST_ERROR"
            )


def get_stream_urls(episode) -> Optional[Dict[str, str]]:
    """
    Returns safe video URLs for episode metadata display with caching.

    Provides public thumbnail URLs for video player interfaces.
    Streaming URLs require separate authentication via create_authenticated_stream_url().

    Used by user_progress module for video player metadata and thumbnails.

    Args:
        episode: Episode model instance

    Returns:
        Dict containing public URLs or None if episode is not streamable
    """
    if not episode.is_streamable:
        logger.warning(f"Episode {episode.id} is not streamable")
        return None

    video_id = episode.cloudflare_video_id
    if not video_id:
        logger.warning(f"Episode {episode.id} has no Cloudflare video ID")
        return None

    # Cache key for episode metadata (no user-specific data)
    cache_key = f"episode_metadata_{episode.id}_{video_id}"

    # Try cache first (24-hour cache for static metadata)
    try:
        from django.core.cache import cache

        cached_urls = cache.get(cache_key)
        if cached_urls:
            logger.debug(f"Using cached metadata for episode {episode.id}")
            return cached_urls
    except Exception as e:
        logger.debug(f"Cache lookup failed for episode {episode.id}: {e}")

    logger.debug(
        f"Generating fresh metadata for episode {episode.id}, video {video_id}"
    )

    metadata = {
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

    # Cache metadata for 24 hours (no user-specific data, safe to cache)
    try:
        from django.core.cache import cache

        cache.set(cache_key, metadata, 86400)  # 24 hours
        logger.debug(f"Cached metadata for episode {episode.id}")
    except Exception as e:
        logger.debug(f"Failed to cache metadata for episode {episode.id}: {e}")

    return metadata


def create_authenticated_stream_url(episode, expires_in: int = None) -> Optional[str]:
    """
    Creates a time-limited signed streaming URL for an episode.

    Modern implementation using CloudflareResponse pattern for consistent error handling.
    Language selection is handled at the player level, not in the URL.
    Quality selection is handled client-side by modifying the manifest URL.

    Args:
        episode: Episode model instance with cloudflare_video_id
        expires_in: Token expiration time in seconds (default: from config)

    Returns:
        Signed streaming URL string or None if episode is not streamable or error occurs
    """
    if not episode.is_streamable:
        logger.warning(f"Episode {episode.id} is not streamable")
        return None

    if not episode.cloudflare_video_id:
        logger.warning(f"Episode {episode.id} has no Cloudflare video ID")
        return None

    try:
        client = CloudflareStreamClient()
        url_response = client.create_signed_url(
            video_id=episode.cloudflare_video_id, expires_in=expires_in
        )

        if url_response.success:
            logger.debug(f"Created signed URL for episode {episode.id}")
            return url_response.data["url"]
        else:
            logger.error(
                f"Failed to create signed URL for episode {episode.id}: {url_response.error}"
            )
            return None

    except Exception as e:
        logger.error(f"Exception creating signed URL for episode {episode.id}: {e}")
        return None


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
    from django.conf import settings

    if not episode.cloudflare_video_id:
        has_any_video = False
        for lang_code, _ in settings.LANGUAGES:
            if episode.get_language_video_id(lang_code, "cloudflare"):
                has_any_video = True
                break

        if not has_any_video:
            logger.warning(f"Episode {episode.id} has no Cloudflare video ID")
            return False

    try:
        client = CloudflareStreamClient()
        any_updated = False
        videos_to_check = []

        if episode.cloudflare_video_id:
            videos_to_check.append(("main", episode.cloudflare_video_id))

        for lang_code, _ in settings.LANGUAGES:
            lang_video_id = episode.get_language_video_id(lang_code, "cloudflare")
            if lang_video_id and lang_video_id != episode.cloudflare_video_id:
                videos_to_check.append((lang_code, lang_video_id))

        for identifier, video_id in videos_to_check:
            details_response = client.get_video_details(video_id)

            if not details_response.success:
                logger.error(
                    f"Failed to get video details for episode {episode.id} ({identifier}): {details_response.error}"
                )
                continue

            video_details = details_response.data

            # Extract Cloudflare status - CloudflareStreamClient returns it as a direct string
            # get_video_details() returns: {"status": "ready", "duration": 123, ...}
            cf_status = video_details.get("status", "").lower()

            logger.info(
                f"Episode {episode.id} ({identifier}) Cloudflare raw status: "
                f"'{cf_status}', duration: {video_details.get('duration', 0)}s"
            )

            # Map to our internal status - handle 'uploading' transitions
            old_status = (
                episode.get_language_status(identifier, "cloudflare")
                if identifier != "main"
                else None
            )
            if cf_status == "ready":
                new_status = "ready"
            elif cf_status == "error":
                new_status = "failed"
            elif cf_status == "inprogress":
                new_status = "processing"
            elif cf_status in ["pending", "queued"]:
                # If currently 'uploading', this means upload completed
                if old_status == "uploading":
                    new_status = "pending"
                    logger.info(
                        f"Episode {episode.id} ({identifier}) upload completed, now pending processing"
                    )
                else:
                    new_status = "pending"
            else:
                # Unknown status - check if video has duration (might be ready)
                duration = video_details.get("duration")
                if duration and duration > 0:
                    logger.warning(
                        f"Unknown Cloudflare status '{cf_status}' but video has "
                        f"duration {duration}s - treating as ready"
                    )
                    new_status = "ready"
                else:
                    # If we were uploading, assume it's now pending
                    if old_status == "uploading":
                        new_status = "pending"
                        logger.info(
                            f"Unknown status '{cf_status}' after upload - setting to pending"
                        )
                    else:
                        logger.warning(
                            f"Unknown Cloudflare status '{cf_status}' for episode {episode.id} ({identifier})"
                        )
                        continue

            # Update the appropriate field
            if identifier == "main":
                # Main video ID - update default language field
                # episode.cloudflare_processing_status accesses default language via django-modeltranslation
                default_lang = settings.LANGUAGE_CODE
                old_default_status = episode.get_language_status(
                    default_lang, "cloudflare"
                )
                if old_default_status != new_status:
                    episode.set_language_status(default_lang, new_status, "cloudflare")
                    any_updated = True
                    logger.info(
                        f"Episode {episode.id} (main/{default_lang}) Cloudflare status "
                        f"updated: {old_default_status} -> {new_status}"
                    )
            else:
                # Update language-specific field
                if old_status != new_status:
                    episode.set_language_status(identifier, new_status, "cloudflare")
                    any_updated = True
                    logger.info(
                        f"Episode {episode.id} ({identifier}) Cloudflare status updated: {old_status} -> {new_status}"
                    )

            # Update duration if available (shared across languages)
            duration = video_details.get("duration")
            if duration and episode.video_duration != duration:
                old_duration = episode.video_duration
                episode.video_duration = duration
                any_updated = True
                logger.info(
                    f"Episode {episode.id} duration updated: {old_duration} -> {duration}"
                )

        if any_updated:
            episode.save()
            logger.info(f"Successfully updated episode {episode.id} from Cloudflare")

        return any_updated

    except Exception as e:
        # Log error but don't raise - this is often called in background
        logger.error(f"Failed to update episode {episode.pk} from Cloudflare: {e}")
        return False


def get_episode_metadata(episode) -> Optional[Dict]:
    """
    Retrieves comprehensive episode metadata including Cloudflare video details.

    Modern implementation using CloudflareResponse for consistent error handling.
    Combines local episode data with Cloudflare Stream technical information.

    Frontend manages language selection independently through user preferences.
    This endpoint provides only the available audio tracks for display.

    Args:
        episode: Episode model instance

    Returns:
        Dict containing combined episode and video metadata, or None if not streamable
    """
    # Removed early return for missing cloudflare_video_id to support audio-track-only videos

    video_details = {}
    if episode.cloudflare_video_id:
        try:
            client = CloudflareStreamClient()
            metadata_response = client.get_video_metadata(episode.cloudflare_video_id)

            if not metadata_response.success:
                logger.error(
                    f"Failed to get metadata for episode {episode.id}: {metadata_response.error}"
                )
                return None

            video_details = metadata_response.data
        except Exception as e:
            logger.error(f"Exception getting metadata for episode {episode.id}: {e}")
            return None

    try:
        # Get audio tracks from translation fields for Cloudflare provider only
        from language.models import Language

        audio_tracks = []
        available_languages = []
        default_language = None

        # Loop through all languages to build audio tracks
        for language in Language.objects.all():
            lang_code = language.code
            cloudflare_video_id = episode.get_language_video_id(lang_code, "cloudflare")

            # Only include languages that have Cloudflare video IDs
            if not cloudflare_video_id:
                continue

            cloudflare_status = episode.get_language_status(lang_code, "cloudflare")
            bunny_video_id = episode.get_language_video_id(lang_code, "bunny")
            is_default = episode.is_language_default(lang_code)
            is_ready = cloudflare_status == "ready"

            audio_tracks.append(
                {
                    "language_code": lang_code,
                    "language_name": language.name,
                    "track_label": language.native_name or language.name,
                    "is_default": is_default,
                    "is_ready": is_ready,
                    "processing_status": cloudflare_status,
                    "cloudflare_track_id": cloudflare_video_id,
                    "bunny_video_id": bunny_video_id,  # For reference only
                }
            )

            # Build available languages list
            available_languages.append(lang_code)

            # Set default language
            if is_default:
                default_language = lang_code

        # If no default language set, use the first available
        if not default_language and available_languages:
            default_language = available_languages[0]

        # Use DB duration if API duration is missing
        duration = video_details.get("duration")
        if duration is None:
            duration = episode.video_duration

        metadata = {
            "episode_id": episode.id,
            "cloudflare_video_id": episode.cloudflare_video_id,
            "title": episode.title,
            "show_title": episode.show.title,
            "episode_number": episode.episode_number,
            "duration": duration,
            "status": video_details.get(
                "status", "ready" if not episode.cloudflare_video_id else "pending"
            ),
            "audio_tracks": audio_tracks,
            "available_languages": available_languages,
            "default_language": default_language,
            "processing_status": episode.cloudflare_processing_status,
            "is_streamable": episode.is_streamable,
            "created": video_details.get("created"),
            "modified": video_details.get("modified"),
            "video_metadata": video_details,  # Include full Cloudflare metadata
        }

        logger.debug(
            f"Successfully retrieved comprehensive metadata for episode {episode.id}"
        )
        return metadata

    except Exception as e:
        logger.error(f"Exception getting metadata for episode {episode.id}: {e}")
        return None
