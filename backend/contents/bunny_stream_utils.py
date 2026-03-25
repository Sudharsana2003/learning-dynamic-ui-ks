"""
Bunny CDN Stream utilities for video upload and management.
Pure HTTP API implementation without any Bunny SDK dependencies.
Alternative implementation to Cloudflare Stream with equivalent functionality.
Maintains compatibility with existing CloudflareStreamClient patterns.

Uses direct HTTP requests to Bunny CDN API endpoints:
- Video creation and management
- TUS resumable uploads
- Status tracking and metadata sync
- Secure streaming URL generation
"""

import hashlib
import logging
import time
from typing import Dict, Optional

import requests

from django.conf import settings

from core.bunny_settings import BunnyConfig, BunnyResponse

logger = logging.getLogger(__name__)


class BunnyStreamClient:
    """
    Pure HTTP API client for Bunny.net Stream operations without SDK dependencies.

    Implements direct REST API calls to Bunny CDN endpoints using only the requests library.
    Provides equivalent functionality to CloudflareStreamClient:
    - Video upload (direct + URL import) via HTTP POST
    - Processing status tracking via GET requests
    - Secure streaming URL generation with manual token signing
    - Video metadata retrieval through API calls
    - TUS resumable upload support
    - Audio track management (future)

    No Bunny SDK required - uses pure HTTP requests for all operations.
    Maintains same method signatures and response patterns for drop-in compatibility.
    """

    def __init__(self):
        # Create a fresh config that respects current Django settings
        self.config = BunnyConfig()

        # Use the config values for consistency
        self.api_key = self.config.api_key
        self.library_id = self.config.stream_library_id
        self.pull_zone_hostname = self.config.pull_zone_hostname
        self.security_key = self.config.security_key

        if not self.api_key or not self.library_id:
            raise ValueError(
                "BUNNY_API_KEY and BUNNY_STREAM_LIBRARY_ID must be set in settings"
            )

        self.base_url = "https://video.bunnycdn.com"
        self.headers = {"AccessKey": self.api_key, "Content-Type": "application/json"}

    def create_direct_upload(self, **kwargs) -> BunnyResponse:
        """
        Creates a direct upload URL for video files using Bunny Stream API.

        Equivalent to CloudflareStreamClient.create_direct_upload()

        Parameters:
        - title: str - Video title (default: "Untitled Video")
        - collection_id: str - Collection/folder ID for organization
        - thumbnail_time: int - Thumbnail timestamp in seconds (default: 1)
        - creator: str - Creator identifier (mapped from Cloudflare pattern)

        Returns:
            BunnyResponse containing 'guid' (video ID) and upload information
        """
        try:
            # Map Cloudflare parameters to Bunny equivalents
            data = {
                "title": kwargs.get("title", kwargs.get("creator", "Untitled Video")),
                "thumbnailTime": kwargs.get("thumbnail_time", 1),
            }

            if "collection_id" in kwargs:
                data["collectionId"] = kwargs["collection_id"]

            logger.info(f"Creating Bunny video entry with title: {data['title']}")

            response = requests.post(
                f"{self.base_url}/library/{self.library_id}/videos",
                headers=self.headers,
                json=data,
                timeout=30,
            )

            if response.status_code == 200:
                result_data = response.json()
                video_guid = result_data["guid"]

                logger.info(f"Successfully created Bunny video entry: {video_guid}")

                # Generate direct upload URL for the video with authentication
                # Bunny video upload requires AccessKey in the headers during upload
                upload_url = (
                    f"{self.base_url}/library/{self.library_id}/videos/{video_guid}"
                )

                return BunnyResponse.success_response(
                    {
                        "uid": video_guid,  # Use 'uid' for Cloudflare compatibility
                        "guid": video_guid,
                        "uploadURL": upload_url,
                        "accessKey": self.api_key,  # Include access key for upload authentication
                        # Include library ID (already integer from config)
                        "videoLibraryId": self.library_id,
                        "title": result_data.get("title", ""),
                        "status": self._map_bunny_status_to_internal(
                            result_data.get("status", 0)
                        ),
                    }
                )
            else:
                error_msg = f"HTTP {response.status_code}: {response.text}"
                logger.error(f"Failed to create Bunny video entry: {error_msg}")
                return BunnyResponse.error_response(
                    error=f"Failed to create video entry: {error_msg}",
                    error_code="VIDEO_CREATION_FAILED",
                )

        except requests.RequestException as e:
            logger.error(f"Network error creating Bunny video entry: {e}")
            return BunnyResponse.error_response(
                error=f"Network error: {str(e)}", error_code="NETWORK_ERROR"
            )
        except Exception as e:
            logger.error(f"Unexpected error creating Bunny video entry: {e}")
            return BunnyResponse.error_response(
                error=f"Failed to create video entry: {str(e)}",
                error_code="VIDEO_CREATION_EXCEPTION",
            )

    def upload_from_url(self, video_url: str, **kwargs) -> BunnyResponse:
        """
        Upload a video to Bunny Stream from a publicly accessible URL.

        Equivalent to CloudflareStreamClient.upload_from_url()

        Args:
            video_url: Publicly accessible URL to the video file
            **kwargs: Additional parameters (title, collection_id, meta, etc.)

        Returns:
            BunnyResponse with video GUID and processing status
        """
        try:
            # First create video entry
            create_response = self.create_direct_upload(**kwargs)
            if not create_response.success:
                return create_response

            video_guid = create_response.data["guid"]

            logger.info(f"Uploading video from URL to Bunny: {video_url}")

            # Upload video from URL using Bunny's fetch API
            upload_headers = {"AccessKey": self.api_key}

            upload_response = requests.post(
                f"{self.base_url}/library/{self.library_id}/videos/{video_guid}/fetch",
                headers=upload_headers,
                json={"url": video_url},
                timeout=60,
            )

            if upload_response.status_code in [200, 201]:
                logger.info(
                    f"Successfully initiated Bunny URL upload for video: {video_guid}"
                )
                return BunnyResponse.success_response(
                    {
                        "video_id": video_guid,
                        "status": "uploading",
                        "message": "Video is being downloaded and processed from URL",
                    }
                )
            else:
                error_msg = (
                    f"HTTP {upload_response.status_code}: {upload_response.text}"
                )
                logger.error(f"Failed Bunny URL upload: {error_msg}")
                return BunnyResponse.error_response(
                    error=f"Failed to upload from URL: {error_msg}",
                    error_code="URL_UPLOAD_FAILED",
                )

        except requests.RequestException as e:
            logger.error(f"Network error during Bunny URL upload: {e}")
            return BunnyResponse.error_response(
                error=f"Network error: {str(e)}", error_code="NETWORK_ERROR"
            )
        except Exception as e:
            logger.error(f"Unexpected error during Bunny URL upload: {e}")
            return BunnyResponse.error_response(
                error=f"Failed to upload from URL: {str(e)}",
                error_code="URL_UPLOAD_EXCEPTION",
            )

    def get_video_details(self, video_id: str) -> BunnyResponse:
        """
        Retrieves video details and processing status from Bunny Stream.

        Equivalent to CloudflareStreamClient.get_video_details()

        Args:
            video_id: The Bunny video GUID

        Returns:
            BunnyResponse containing video metadata including processing status
        """
        try:
            logger.debug(f"Fetching Bunny video details for {video_id}")

            response = requests.get(
                f"{self.base_url}/library/{self.library_id}/videos/{video_id}",
                headers=self.headers,
                timeout=30,
            )

            if response.status_code == 200:
                video_data = response.json()

                # Map Bunny response to Cloudflare-compatible format
                bunny_status = video_data.get("status", 0)
                mapped_status = self._map_bunny_status_to_internal(bunny_status)

                result_data = {
                    "uid": video_data["guid"],  # Cloudflare compatibility
                    "guid": video_data["guid"],
                    "title": video_data.get("title", ""),
                    "status": {"state": mapped_status},
                    "duration": video_data.get("length", 0),  # Duration in seconds
                    "views": video_data.get("views", 0),
                    "thumbnailFileName": video_data.get("thumbnailFileName", ""),
                    "created": video_data.get("dateUploaded", ""),
                    "size": video_data.get("storageSize", 0),
                    "meta": {
                        "name": video_data.get("title", ""),
                        "bunny_status": bunny_status,
                    },
                }

                logger.debug(
                    f"Successfully retrieved Bunny video details for {video_id}"
                )
                return BunnyResponse.success_response(result_data)

            elif response.status_code == 404:
                return BunnyResponse.error_response(
                    error=f"Video {video_id} not found", error_code="VIDEO_NOT_FOUND"
                )
            else:
                error_msg = f"HTTP {response.status_code}: {response.text}"
                return BunnyResponse.error_response(
                    error=f"Failed to get video details: {error_msg}",
                    error_code="VIDEO_DETAILS_FAILED",
                )

        except requests.RequestException as e:
            logger.error(
                f"Network error fetching Bunny video details for {video_id}: {e}"
            )
            return BunnyResponse.error_response(
                error=f"Network error: {str(e)}", error_code="NETWORK_ERROR"
            )
        except Exception as e:
            logger.error(
                f"Unexpected error fetching Bunny video details for {video_id}: {e}"
            )
            return BunnyResponse.error_response(
                error=f"Failed to retrieve video details: {str(e)}",
                error_code="VIDEO_DETAILS_EXCEPTION",
            )

    def create_signed_url(
        self,
        video_id: str,
        expires_in: int = 1800,
        downloadable: bool = False,
        **kwargs,
    ) -> str:
        """
        Creates a secure, time-limited streaming URL for video playback.

        Implements official Bunny CDN token authentication as per:
        https://docs.bunny.net/docs/cdn-token-authentication
        https://docs.bunny.net/docs/stream-security

        Algorithm: Base64Encode(SHA256_RAW(token_security_key + signed_url + expiration +
                                          (optional)remote_ip + (optional)encoded_query_parameters))

        Args:
            video_id: The Bunny video GUID
            expires_in: Token validity duration in seconds (default: 30 min)
            downloadable: Whether to allow downloads (always False for security)
            **kwargs: Additional parameters:
                - token_countries: Comma-separated list of allowed countries (e.g., "US,GB,CA")
                - token_countries_blocked: Comma-separated list of blocked countries
                - limit: Download speed limit in kB/s
                - remote_ip: Client IP address for IP-based authentication
                - query_format: Use query parameter format instead of path-based (default: False)

        Returns:
            str: Streaming URL (signed or unsigned based on CDN configuration)
        """
        try:
            # Use current config values (allows dynamic changes in tests)
            security_key = self.config.security_key
            pull_zone_hostname = self.config.pull_zone_hostname

            if not pull_zone_hostname:
                raise ValueError("BUNNY_PULL_ZONE_HOSTNAME must be set for streaming")

            # Always disable downloads for security (ignore downloadable parameter)
            if downloadable:
                logger.warning(
                    "Download requests ignored for security - Bunny CDN URLs are always non-downloadable"
                )

            # Base streaming URL
            base_url = f"https://{pull_zone_hostname}/{video_id}/playlist.m3u8"

            if not security_key:
                # Return unsigned URL if no security key
                logger.info(
                    f"No security key configured - returning unsigned URL for {video_id}"
                )
                return base_url

            # Generate signed URL using official Bunny CDN algorithm
            current_time = int(time.time())
            expiry_time = current_time + expires_in

            # Determine URL format (query parameters vs path-based)
            use_query_format = kwargs.get("query_format", False)

            # Build optional parameters
            optional_params = {}

            # Country restrictions
            if "token_countries" in kwargs:
                optional_params["token_countries"] = kwargs["token_countries"]
            if "token_countries_blocked" in kwargs:
                optional_params["token_countries_blocked"] = kwargs[
                    "token_countries_blocked"
                ]

            # Bandwidth limiting
            if "limit" in kwargs:
                optional_params["limit"] = str(kwargs["limit"])

            # For path-based tokens, we use the token_path
            token_path = f"/{video_id}/"
            signed_url = token_path  # This is what gets signed according to docs

            # Always include token_path in optional_params to ensure directory access works
            optional_params["token_path"] = token_path

            # Build encoded query parameters string (ascending order, form-encoded)
            # Exclude 'token' and 'expires'
            # NOTE: token_path IS included in the hash if it's in the URL parameters
            query_params = []
            for key in sorted(optional_params.keys()):
                if key not in ["token", "expires"]:
                    query_params.append(f"{key}={optional_params[key]}")
            encoded_query_params = "&".join(query_params)

            # Official Bunny CDN algorithm:
            # Base64Encode(SHA256_RAW(token_security_key + signed_url + expiration +
            #                        (optional)remote_ip + (optional)encoded_query_parameters))

            hash_string = f"{security_key}{signed_url}{expiry_time}"

            # Add optional remote IP if provided
            if "remote_ip" in kwargs:
                hash_string += kwargs["remote_ip"]
                logger.debug("Added remote IP to token hash for enhanced security")

            # Add encoded query parameters if any
            if encoded_query_params:
                hash_string += encoded_query_params
                logger.debug(
                    f"Added query parameters to token hash: {encoded_query_params}"
                )

            # Generate SHA256 hash (raw bytes, not hex)
            import base64
            import urllib.parse

            token_hash = hashlib.sha256(hash_string.encode()).digest()

            # Base64 encode and format according to official specs
            bcdn_token = base64.b64encode(token_hash).decode()

            # Official character replacements: '\n' -> '', '+' -> '-', '/' -> '_', '=' -> ''
            bcdn_token = (
                bcdn_token.replace("\n", "")
                .replace("+", "-")
                .replace("/", "_")
                .replace("=", "")
            )

            if use_query_format:
                # Query parameter based format
                query_parts = [f"token={bcdn_token}", f"expires={expiry_time}"]

                # Add optional parameters
                for key, value in optional_params.items():
                    # Include token_path in query to ensure directory token works
                    encoded_value = urllib.parse.quote_plus(str(value))
                    query_parts.append(f"{key}={encoded_value}")

                query_string = "&".join(query_parts)
                stream_url = f"{base_url}?{query_string}"

                logger.debug(f"Generated query-based signed URL for video {video_id}")

            else:
                # Path-based format (default)
                # URL encode the token_path for the URL parameter
                encoded_token_path = urllib.parse.quote(token_path, safe="")

                # Build path-based URL parameters
                path_parts = [f"bcdn_token={bcdn_token}", f"expires={expiry_time}"]
                path_parts.append(f"token_path={encoded_token_path}")

                # Add other optional parameters
                for key, value in optional_params.items():
                    if key != "token_path":  # Already added above
                        encoded_value = urllib.parse.quote_plus(str(value))
                        path_parts.append(f"{key}={encoded_value}")

                path_string = "&".join(path_parts)
                stream_url = f"https://{pull_zone_hostname}/{path_string}/{video_id}/playlist.m3u8"

                logger.info(f"Generated path-based signed URL for video {video_id}")

            logger.debug(f"Token expires in {expires_in}s")

            # Log token details for debugging (first 10 chars only for security)
            logger.debug(
                f"Token preview: {bcdn_token[:10]}... (length: {len(bcdn_token)})"
            )

            # Log security features in use
            security_features = []
            if "token_countries" in kwargs:
                security_features.append(
                    f"country allowlist: {kwargs['token_countries']}"
                )
            if "token_countries_blocked" in kwargs:
                security_features.append(
                    f"country blocklist: {kwargs['token_countries_blocked']}"
                )
            if "limit" in kwargs:
                security_features.append(f"bandwidth limit: {kwargs['limit']} kB/s")
            if "remote_ip" in kwargs:
                security_features.append("IP-based authentication")

            if security_features:
                logger.info(
                    f"Security features enabled: {', '.join(security_features)}"
                )

            return stream_url

        except Exception as e:
            logger.error(f"Failed to create Bunny signed URL for video {video_id}: {e}")
            raise

    def delete_video(self, video_id: str) -> BunnyResponse:
        """
        Deletes a video from Bunny Stream.

        Equivalent to CloudflareStreamClient.delete_video()

        Args:
            video_id: The Bunny video GUID to delete

        Returns:
            BunnyResponse indicating success or failure
        """
        try:
            logger.info(f"Deleting Bunny video: {video_id}")

            response = requests.delete(
                f"{self.base_url}/library/{self.library_id}/videos/{video_id}",
                headers=self.headers,
                timeout=30,
            )

            if response.status_code in [200, 204]:
                logger.info(f"Successfully deleted Bunny video {video_id}")
                return BunnyResponse.success_response(
                    {"message": "Video deleted successfully"}
                )
            elif response.status_code == 404:
                return BunnyResponse.error_response(
                    error=f"Video {video_id} not found", error_code="VIDEO_NOT_FOUND"
                )
            else:
                error_msg = f"HTTP {response.status_code}: {response.text}"
                return BunnyResponse.error_response(
                    error=f"Failed to delete video: {error_msg}",
                    error_code="VIDEO_DELETE_FAILED",
                )

        except requests.RequestException as e:
            logger.error(f"Network error deleting Bunny video {video_id}: {e}")
            return BunnyResponse.error_response(
                error=f"Network error: {str(e)}", error_code="NETWORK_ERROR"
            )
        except Exception as e:
            logger.error(f"Unexpected error deleting Bunny video {video_id}: {e}")
            return BunnyResponse.error_response(
                error=f"Failed to delete video: {str(e)}",
                error_code="VIDEO_DELETE_EXCEPTION",
            )

    def get_video_metadata(self, video_id: str) -> BunnyResponse:
        """
        Gets comprehensive metadata for a video from Bunny Stream.

        Equivalent to CloudflareStreamClient.get_video_metadata()

        Args:
            video_id: The Bunny video GUID

        Returns:
            BunnyResponse containing comprehensive video metadata
        """
        # For Bunny CDN, metadata is included in video details
        return self.get_video_details(video_id)

    def _map_bunny_status_to_internal(self, bunny_status: int) -> str:
        """
        Map Bunny CDN status codes to internal status strings.

        Bunny Status Codes (verified from API):
        0 = Failed
        1 = Created
        2 = Uploaded
        3 = Processing
        4 = Finished (Encoded)
        5 = Resolution Finished

        Internal Status:
        pending, uploading, processing, ready, failed
        """
        status_mapping = {
            0: "failed",  # Failed
            1: "pending",  # Created
            2: "uploading",  # Uploaded
            3: "processing",  # Processing
            4: "ready",  # Finished
            5: "ready",  # Resolution finished
        }

        return status_mapping.get(bunny_status, "unknown")

    def list_videos(self) -> BunnyResponse:
        """
        List all videos in the Bunny Stream library.

        Returns:
            BunnyResponse containing list of videos with basic metadata
        """
        try:
            response = requests.get(
                f"{self.base_url}/library/{self.library_id}/videos",
                headers=self.headers,
                timeout=30,
            )

            if response.status_code == 200:
                videos_data = response.json()

                # Map to Cloudflare-compatible format
                videos = []
                for video in videos_data.get("items", []):
                    videos.append(
                        {
                            "uid": video.get("guid", ""),
                            "status": self._map_bunny_status_to_internal(
                                video.get("status", 0)
                            ),
                            "created": video.get("dateUploaded", ""),
                            "duration": video.get("length", 0),
                            "title": video.get("title", ""),
                            "views": video.get("views", 0),
                        }
                    )

                return BunnyResponse.success_response(
                    {"videos": videos, "total": len(videos)}
                )
            else:
                return BunnyResponse.error_response(
                    error=f"Failed to list videos: HTTP {response.status_code}",
                    error_code="VIDEO_LIST_FAILED",
                )

        except Exception as e:
            logger.error(f"Error listing Bunny videos: {e}")
            return BunnyResponse.error_response(
                error=f"Failed to list videos: {str(e)}",
                error_code="VIDEO_LIST_EXCEPTION",
            )

    def generate_tus_signature(self, video_id: str, expiration_time: int) -> str:
        """
        Generate SHA256 signature for TUS resumable uploads.

        Following Bunny.net documentation: sha256(library_id + api_key + expiration_time + video_id)

        Args:
            video_id: The Bunny video GUID
            expiration_time: UNIX timestamp when upload expires

        Returns:
            SHA256 signature string for TUS authentication
        """
        signature_string = f"{self.library_id}{self.api_key}{expiration_time}{video_id}"
        return hashlib.sha256(signature_string.encode()).hexdigest()

    def create_tus_upload_url(
        self,
        video_id: str,
        title: str = "",
        collection_id: str = "",
        expires_in: int = 3600,
    ) -> BunnyResponse:
        """
        Create TUS resumable upload configuration for Bunny CDN.

        Provides all necessary data for frontend TUS client including:
        - TUS endpoint URL
        - Pre-signed authentication headers
        - Video metadata configuration

        Args:
            video_id: Previously created Bunny video GUID
            title: Video title for metadata
            collection_id: Optional collection GUID
            expires_in: Upload expiration time in seconds (default: 1 hour)

        Returns:
            BunnyResponse with TUS upload configuration
        """
        try:
            # Calculate expiration timestamp
            expiration_time = int(time.time()) + expires_in

            # Generate presigned signature
            signature = self.generate_tus_signature(video_id, expiration_time)

            logger.info(f"Generated TUS upload configuration for video {video_id}")

            return BunnyResponse.success_response(
                {
                    "video_id": video_id,
                    "tus_endpoint": "https://video.bunnycdn.com/tusupload",
                    "upload_url": "https://video.bunnycdn.com/tusupload",  # For compatibility
                    "headers": {
                        "AuthorizationSignature": signature,
                        "AuthorizationExpire": str(expiration_time),
                        "VideoId": video_id,
                        "LibraryId": str(self.library_id),
                    },
                    "metadata": {
                        "title": title,
                        "collection": collection_id if collection_id else "",
                    },
                    "expiration_time": expiration_time,
                    "expires_in": expires_in,
                    "method": "tus",  # Indicates this is TUS resumable upload
                    "message": f"TUS resumable upload configuration ready for video: {video_id}",
                }
            )

        except Exception as e:
            logger.error(f"Failed to create TUS upload URL for video {video_id}: {e}")
            return BunnyResponse.error_response(
                error=f"Failed to create TUS upload configuration: {str(e)}",
                error_code="TUS_CONFIG_FAILED",
            )

    def create_resumable_upload(
        self, title: str = "Untitled Video", collection_id: str = "", **kwargs
    ) -> BunnyResponse:
        """
        Create video entry and TUS resumable upload configuration in one call.

        Convenience method that:
        1. Creates a new video entry in Bunny Stream
        2. Generates TUS resumable upload configuration
        3. Returns everything needed for frontend TUS client

        Args:
            title: Video title
            collection_id: Optional collection GUID
            **kwargs: Additional video metadata

        Returns:
            BunnyResponse with complete TUS upload setup
        """
        try:
            # First create the video entry
            video_response = self.create_direct_upload(title=title, **kwargs)

            if not video_response.success:
                return video_response

            video_id = video_response.data.get("guid")
            if not video_id:
                return BunnyResponse.error_response(
                    error="Failed to get video ID from creation response",
                    error_code="VIDEO_ID_MISSING",
                )

            # Generate TUS configuration
            tus_response = self.create_tus_upload_url(
                video_id=video_id, title=title, collection_id=collection_id
            )

            if not tus_response.success:
                return tus_response

            # Combine responses for complete setup
            combined_data = {
                **video_response.data,  # Original video creation data
                **tus_response.data,  # TUS configuration
                "upload_type": "tus_resumable",
                "message": f"TUS resumable upload ready for: {title}",
            }

            logger.info(f"Created complete TUS resumable upload setup for: {title}")
            return BunnyResponse.success_response(combined_data)

        except Exception as e:
            logger.error(f"Failed to create resumable upload for '{title}': {e}")
            return BunnyResponse.error_response(
                error=f"Failed to create resumable upload: {str(e)}",
                error_code="RESUMABLE_UPLOAD_FAILED",
            )

    # --- Caption/Subtitle Methods ---

    def upload_caption(
        self, video_id: str, language: str, vtt_content: str
    ) -> BunnyResponse:
        """
        Upload a WebVTT caption/subtitle file to a Bunny Stream video.

        Uses Bunny CDN captions API:
        PUT /library/{libraryId}/videos/{videoId}/captions/{srclang}

        Args:
            video_id: Bunny video GUID
            language: Language code, max 3 lowercase a-z chars (e.g. 'en', 'ta', 'tae')
            vtt_content: WebVTT file content as string

        Returns:
            BunnyResponse indicating success or failure
        """
        import base64

        try:
            url = f"{self.base_url}/library/{self.library_id}/videos/{video_id}/captions/{language}"
            headers = {
                "AccessKey": self.api_key,
                "Content-Type": "application/json",
            }
            # Bunny API expects captionsFile as base64-encoded VTT content
            encoded_content = base64.b64encode(vtt_content.encode("utf-8")).decode(
                "utf-8"
            )
            payload = {
                "srclang": language,
                "label": language,
                "captionsFile": encoded_content,
            }

            logger.info(
                f"Uploading caption to Bunny for video {video_id}, language: {language}"
            )
            response = requests.post(url, headers=headers, json=payload, timeout=30)

            if response.status_code in [200, 201]:
                logger.info(
                    f"Successfully uploaded caption to Bunny for video {video_id}, language: {language}"
                )
                return BunnyResponse.success_response(
                    {
                        "video_id": video_id,
                        "language": language,
                        "message": f"Caption '{language}' uploaded successfully",
                    }
                )
            else:
                error_msg = f"HTTP {response.status_code}: {response.text}"
                logger.error(
                    f"Failed to upload caption to Bunny for video {video_id}: {error_msg}"
                )
                return BunnyResponse.error_response(
                    error=f"Failed to upload caption: {error_msg}",
                    error_code="CAPTION_UPLOAD_FAILED",
                )
        except Exception as e:
            logger.error(
                f"Exception uploading caption to Bunny for video {video_id}: {e}"
            )
            return BunnyResponse.error_response(
                error=f"Failed to upload caption: {str(e)}",
                error_code="CAPTION_UPLOAD_EXCEPTION",
            )

    def delete_caption(self, video_id: str, language: str) -> BunnyResponse:
        """
        Delete a caption/subtitle track from a Bunny Stream video.

        Uses Bunny CDN captions API:
        DELETE /library/{libraryId}/videos/{videoId}/captions/{srclang}

        Args:
            video_id: Bunny video GUID
            language: BCP 47 language tag to delete

        Returns:
            BunnyResponse indicating success or failure
        """
        try:
            url = f"{self.base_url}/library/{self.library_id}/videos/{video_id}/captions/{language}"
            headers = {
                "AccessKey": self.api_key,
                "Content-Type": "application/json",
            }

            logger.info(
                f"Deleting caption from Bunny for video {video_id}, language: {language}"
            )
            response = requests.delete(url, headers=headers, timeout=30)

            if response.status_code in [200, 204]:
                logger.info(
                    f"Successfully deleted caption from Bunny for video {video_id}, language: {language}"
                )
                return BunnyResponse.success_response(
                    {
                        "video_id": video_id,
                        "language": language,
                        "message": f"Caption '{language}' deleted successfully",
                    }
                )
            else:
                error_msg = f"HTTP {response.status_code}: {response.text}"
                logger.error(
                    f"Failed to delete caption from Bunny for video {video_id}: {error_msg}"
                )
                return BunnyResponse.error_response(
                    error=f"Failed to delete caption: {error_msg}",
                    error_code="CAPTION_DELETE_FAILED",
                )
        except Exception as e:
            logger.error(
                f"Exception deleting caption from Bunny for video {video_id}: {e}"
            )
            return BunnyResponse.error_response(
                error=f"Failed to delete caption: {str(e)}",
                error_code="CAPTION_DELETE_EXCEPTION",
            )


# Utility functions for compatibility with existing Cloudflare patterns


def get_bunny_stream_urls(episode) -> Optional[Dict[str, str]]:
    """
    Get Bunny CDN stream URLs for episode metadata display.

    Equivalent to get_stream_urls() for Cloudflare.

    Args:
        episode: Episode model instance with bunny_video_id

    Returns:
        dict containing public URLs or None if episode not streamable
    """
    try:
        if not episode.bunny_video_id:
            logger.warning(f"Episode {episode.id} has no Bunny video ID")
            return None

        pull_zone_hostname = getattr(settings, "BUNNY_PULL_ZONE_HOSTNAME", "")
        if not pull_zone_hostname:
            logger.error("BUNNY_PULL_ZONE_HOSTNAME not configured")
            return None

        # Bunny CDN thumbnail URL format
        thumbnail_url = (
            f"https://{pull_zone_hostname}/{episode.bunny_video_id}/thumbnail.jpg"
        )

        return {
            "thumbnail_url": thumbnail_url,
            "provider": "bunny",
            "video_id": episode.bunny_video_id,
            "preview_url": f"https://{pull_zone_hostname}/{episode.bunny_video_id}/preview.webp",
        }

    except Exception as e:
        logger.error(f"Failed to get Bunny URLs for episode {episode.id}: {e}")
        return None


def create_authenticated_bunny_stream_url(
    episode, expires_in: int = 1800, quality: str = "auto", **kwargs
) -> Optional[str]:
    """
    Create authenticated streaming URL for Bunny CDN episode.

    Equivalent to create_authenticated_stream_url() for Cloudflare.

    Args:
        episode: Episode model instance with bunny_video_id
        expires_in: Token validity duration in seconds
        quality: Video quality preference (auto, 720p, 1080p, etc.)
        **kwargs: Additional parameters

    Returns:
        Signed streaming URL string or None if episode not streamable
    """
    try:
        if not episode.bunny_video_id:
            logger.warning(f"Episode {episode.id} has no Bunny video ID")
            return None

        client = BunnyStreamClient()
        stream_url = client.create_signed_url(
            video_id=episode.bunny_video_id, expires_in=expires_in, **kwargs
        )

        return stream_url

    except Exception as e:
        logger.error(f"Failed to create Bunny stream URL for episode {episode.id}: {e}")
        return None
