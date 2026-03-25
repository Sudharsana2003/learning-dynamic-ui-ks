"""
API views for episode video management in admin dashboard.
Supports dual-provider (Cloudflare + Bunny) uploads and multi-language tracks.
"""

import json
import logging

from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.http import require_http_methods

from admin_dashboard.permissions import (
    requires_any_cms_role,
    requires_content_manager,
    requires_content_reader,
)
from contents.bunny_stream_utils import BunnyStreamClient
from contents.cloudflare_utils import CloudflareStreamClient
from contents.models import Episode, EpisodeSubtitle, Trailer
from language.models import Language

logger = logging.getLogger(__name__)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def update_episode_provider(request, episode_id):
    """Update episode's preferred CDN provider"""
    try:
        import json

        data = json.loads(request.body)
        episode = get_object_or_404(Episode, id=episode_id)

        preferred_provider = data.get("preferred_provider")
        if preferred_provider not in ["default", "cloudflare", "bunny"]:
            return JsonResponse({"error": "Invalid provider"}, status=400)

        episode.preferred_provider = preferred_provider
        episode.save(update_fields=["preferred_provider"])

        return JsonResponse(
            {
                "success": True,
                "preferred_provider": episode.preferred_provider,
                "active_provider": episode.primary_provider,
            }
        )
    except Exception as e:
        logger.error(f"Error updating provider: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_cloudflare_video(request, episode_id):
    """
    Generate Cloudflare upload URL for client-side upload.

    Hybrid approach based on file size:
    - use_basic=True (files <= 200MB): Basic direct upload URL
    - use_basic=False (files > 200MB): TUS resumable upload URL

    Frontend sends file_size and use_basic in request body.
    """
    try:
        episode = get_object_or_404(Episode, id=episode_id)

        # Parse request body
        try:
            data = json.loads(request.body) if request.body else {}
            file_size = data.get("file_size", 200 * 1024 * 1024)  # Default 200MB
            use_basic = data.get("use_basic", False)
        except json.JSONDecodeError:
            file_size = 200 * 1024 * 1024
            use_basic = False

        # Create Cloudflare client
        client = CloudflareStreamClient()

        if use_basic:
            # Basic direct upload for files <= 200 MB (faster, no chunk alignment issues)
            response = client.create_direct_upload()
            if not response.success:
                return JsonResponse({"error": response.error}, status=500)

            upload_url = response.data["uploadURL"]
            video_id = response.data["uid"]
        else:
            # TUS resumable upload for files > 200 MB
            response = client.create_tus_upload(file_size=file_size)
            if not response.success:
                return JsonResponse({"error": response.error}, status=500)

            upload_url = response.data["uploadURL"]
            video_id = response.data["uid"]

        # Save video ID immediately (status will be 'pending' until upload completes)
        episode.cloudflare_video_id = video_id
        episode.cloudflare_processing_status = "pending"
        episode.save(
            update_fields=["cloudflare_video_id", "cloudflare_processing_status"]
        )

        return JsonResponse(
            {"success": True, "upload_url": upload_url, "video_id": video_id}
        )

    except Exception as e:
        logger.error(f"Cloudflare upload error: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_cloudflare_language_video(request, track_id):
    """
    Generate Cloudflare upload URL for language-specific video.
    Updates Episode translation fields for cloudflare_lang_video_id.
    track_id format: "{episode_id}_{language_code}"

    Hybrid approach based on file size:
    - use_basic=True (files <= 200MB): Basic direct upload URL
    - use_basic=False (files > 200MB): TUS resumable upload URL
    """
    try:
        # Parse track_id to get episode_id and language_code
        parts = track_id.split("_")
        if len(parts) < 2:
            return JsonResponse({"error": "Invalid track_id format"}, status=400)

        episode_id = "_".join(parts[:-1])  # Handle UUIDs with underscores
        language_code = parts[-1]

        episode = get_object_or_404(Episode, id=episode_id)
        language = get_object_or_404(Language, code=language_code)

        # Parse request body
        try:
            body = json.loads(request.body) if request.body else {}
            file_size = body.get("file_size", 200 * 1024 * 1024)  # Default 200MB
            use_basic = body.get("use_basic", False)
        except json.JSONDecodeError:
            file_size = 200 * 1024 * 1024
            use_basic = False

        # Create Cloudflare client
        client = CloudflareStreamClient()

        if use_basic:
            # Basic direct upload for files <= 200 MB
            response = client.create_direct_upload()
            if not response.success:
                return JsonResponse({"error": response.error}, status=500)

            upload_url = response.data["uploadURL"]
            video_id = response.data["uid"]
            logger.info(
                f"Generated Cloudflare basic upload for language '{language.name}' "
                f"(episode={episode_id}, lang={language_code}), video_id={video_id}"
            )
        else:
            # TUS resumable upload for files > 200 MB
            response = client.create_tus_upload(file_size=file_size)
            if not response.success:
                return JsonResponse({"error": response.error}, status=500)

            upload_url = response.data["uploadURL"]
            video_id = response.data["uid"]
            logger.info(
                f"Generated Cloudflare TUS upload for language '{language.name}' "
                f"(episode={episode_id}, lang={language_code}), video_id={video_id}"
            )

        # Save video ID and set status to uploading using translation fields
        episode.set_language_video_id(language_code, video_id, "cloudflare")
        episode.set_language_status(language_code, "uploading", "cloudflare")
        episode.save()

        return JsonResponse(
            {"success": True, "upload_url": upload_url, "video_id": video_id}
        )

    except Exception as e:
        logger.error(f"Cloudflare language video upload error: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_cloudflare_url(request, episode_id):
    """Handle Cloudflare URL import"""
    try:
        import json

        data = json.loads(request.body)
        episode = get_object_or_404(Episode, id=episode_id)
        video_url = data.get("video_url")

        if not video_url:
            return JsonResponse({"error": "No URL provided"}, status=400)

        client = CloudflareStreamClient()
        response = client.upload_from_url(video_url)

        if response.success:
            video_id = response.data["uid"]
            episode.cloudflare_video_id = video_id
            episode.cloudflare_processing_status = "processing"
            episode.save(
                update_fields=["cloudflare_video_id", "cloudflare_processing_status"]
            )

            return JsonResponse(
                {"success": True, "video_id": video_id, "status": "processing"}
            )
        else:
            return JsonResponse({"error": response.error}, status=500)

    except Exception as e:
        logger.error(f"Cloudflare URL upload error: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_bunny_video(request, episode_id):
    """Generate Bunny CDN direct upload URL for client-side upload"""
    try:
        episode = get_object_or_404(Episode, id=episode_id)

        # Check if Bunny CDN is configured
        try:
            client = BunnyStreamClient()
        except ValueError as e:
            logger.error(f"Bunny CDN not configured: {e}")
            return JsonResponse(
                {
                    "error": "Bunny CDN is not configured. Please set BUNNY_API_KEY "
                    "and BUNNY_STREAM_LIBRARY_ID in environment variables or Django settings."
                },
                status=500,
            )

        # Create direct upload (similar to Cloudflare pattern)
        title = f"{episode.show.title} - Episode {episode.episode_number}"
        response = client.create_direct_upload(
            title=title, collection_id=""  # Use default collection
        )

        if not response.success:
            logger.error(
                f"Bunny upload failed for episode {episode_id}: {response.error}"
            )
            return JsonResponse({"error": response.error}, status=500)

        video_id = response.data.get("guid")
        upload_url = response.data.get("uploadURL")
        access_key = response.data.get("accessKey")

        if not video_id or not upload_url or not access_key:
            access_key_status = "present" if access_key else "missing"
            logger.error(
                f"Missing required data in Bunny response: video_id={video_id}, "
                f"upload_url={upload_url}, access_key={access_key_status}"
            )
            return JsonResponse(
                {"error": "Invalid response from Bunny CDN"}, status=500
            )

        # Save video ID immediately (status will be 'pending' until upload completes)
        episode.bunny_video_id = video_id
        episode.bunny_processing_status = "pending"
        episode.save(update_fields=["bunny_video_id", "bunny_processing_status"])

        # Return upload configuration for client-side direct upload
        return JsonResponse(
            {
                "success": True,
                "video_id": video_id,
                "upload_url": upload_url,
                "access_key": access_key,
            }
        )

    except Exception as e:
        logger.error(f"Bunny upload error: {e}", exc_info=True)
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_bunny_language_video(request, track_id):
    """
    Generate Bunny CDN direct upload URL for language-specific video.
    Updates Episode translation fields for bunny_lang_video_id.
    track_id format: "{episode_id}_{language_code}"
    """
    try:
        # Parse track_id to get episode_id and language_code
        parts = track_id.split("_")
        if len(parts) < 2:
            return JsonResponse({"error": "Invalid track_id format"}, status=400)

        episode_id = "_".join(parts[:-1])  # Handle UUIDs with underscores
        language_code = parts[-1]

        episode = get_object_or_404(Episode, id=episode_id)
        language = get_object_or_404(Language, code=language_code)

        # Check if Bunny CDN is configured
        try:
            client = BunnyStreamClient()
        except ValueError as e:
            logger.error(f"Bunny CDN not configured: {e}")
            return JsonResponse(
                {
                    "error": "Bunny CDN is not configured. Please set BUNNY_API_KEY "
                    "and BUNNY_STREAM_LIBRARY_ID in environment variables or Django settings."
                },
                status=500,
            )

        # Create direct upload for language-specific video
        title = (
            f"{episode.show.title} - Episode {episode.episode_number} ({language.name})"
        )
        response = client.create_direct_upload(
            title=title, collection_id=""  # Use default collection
        )

        if not response.success:
            logger.error(f"Bunny upload failed for track {track_id}: {response.error}")
            return JsonResponse({"error": response.error}, status=500)

        video_id = response.data.get("guid")
        upload_url = response.data.get("uploadURL")
        access_key = response.data.get("accessKey")

        if not video_id or not upload_url or not access_key:
            logger.error(
                f"Missing required data in Bunny response for track {track_id}"
            )
            return JsonResponse(
                {"error": "Invalid response from Bunny CDN"}, status=500
            )

        # Save video ID and set status to uploading using translation fields
        episode.set_language_video_id(language_code, video_id, "bunny")
        episode.set_language_status(language_code, "uploading", "bunny")
        episode.save()

        logger.info(
            f"Generated Bunny upload for language '{language.name}' "
            f"(episode={episode_id}, lang={language_code}), video_id={video_id}"
        )

        # Return upload configuration for client-side direct upload
        return JsonResponse(
            {
                "success": True,
                "video_id": video_id,
                "upload_url": upload_url,
                "access_key": access_key,
            }
        )

    except Exception as e:
        logger.error(f"Bunny language video upload error: {e}", exc_info=True)
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def update_audio_track_video_id(request, track_id):
    """
    Update video ID for a specific audio track (language).

    **DEPRECATED**: Use upload_cloudflare_language_video() or upload_bunny_language_video() instead.
    Those endpoints automatically save the video ID when generating the upload URL.
    This endpoint is kept for backward compatibility only.
    track_id format: "{episode_id}_{language_code}"
    """
    try:
        import json

        data = json.loads(request.body)

        # Parse track_id to get episode_id and language_code
        parts = track_id.split("_")
        if len(parts) < 2:
            return JsonResponse({"error": "Invalid track_id format"}, status=400)

        episode_id = "_".join(parts[:-1])
        language_code = parts[-1]

        episode = get_object_or_404(Episode, id=episode_id)

        provider = data.get("provider")
        video_id = data.get("video_id", "").strip()

        if provider == "cloudflare":
            episode.set_language_video_id(
                language_code, video_id if video_id else None, "cloudflare"
            )
        elif provider == "bunny":
            episode.set_language_video_id(
                language_code, video_id if video_id else None, "bunny"
            )
        else:
            return JsonResponse({"error": "Invalid provider"}, status=400)

        episode.save()

        return JsonResponse(
            {
                "success": True,
                "track_id": track_id,
                "provider": provider,
                "video_id": video_id,
            }
        )

    except Exception as e:
        logger.error(f"Error updating track video ID: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["GET"])
def refresh_cloudflare_status(request, episode_id):
    """Refresh Cloudflare video processing status"""
    try:
        episode = get_object_or_404(Episode, id=episode_id)

        # Find a valid Cloudflare video ID (main or language-specific)
        video_id_to_refresh = episode.cloudflare_video_id
        language_code = None

        if not video_id_to_refresh:
            # Try to find a language-specific video ID
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                lang_video_id = episode.get_language_video_id(lang_code, "cloudflare")
                if lang_video_id:
                    video_id_to_refresh = lang_video_id
                    language_code = lang_code
                    break

        if not video_id_to_refresh:
            return JsonResponse({"error": "No Cloudflare video"}, status=400)

        client = CloudflareStreamClient()
        response = client.get_video_details(video_id_to_refresh)

        if response.success:
            video_data = response.data

            # Update status
            status_map = {
                "queued": "processing",
                "inprogress": "processing",
                "ready": "ready",
                "error": "failed",
            }

            # video_data['status'] is already the state string from _safe_get_status
            status = video_data.get("status", "unknown")
            new_status = status_map.get(status, "pending")

            # Update the appropriate status field
            if language_code:
                episode.set_language_status(language_code, new_status, "cloudflare")
            else:
                episode.cloudflare_processing_status = new_status

            # Update duration if available
            duration = video_data.get("duration")
            if duration:
                episode.video_duration = duration

            episode.save()

            return JsonResponse(
                {
                    "success": True,
                    "status": new_status,
                    "duration": episode.video_duration,
                    "language_code": language_code,
                }
            )
        else:
            return JsonResponse({"error": response.error}, status=500)

    except Exception as e:
        logger.error(f"Error refreshing Cloudflare status: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["GET"])
def refresh_bunny_status(request, episode_id):
    """Refresh Bunny CDN video processing status"""
    try:
        episode = get_object_or_404(Episode, id=episode_id)

        # Find a valid Bunny video ID (main or language-specific)
        video_id_to_refresh = episode.bunny_video_id
        language_code = None

        if not video_id_to_refresh:
            # Try to find a language-specific video ID
            from django.conf import settings

            for lang_code, _ in settings.LANGUAGES:
                lang_video_id = episode.get_language_video_id(lang_code, "bunny")
                if lang_video_id:
                    video_id_to_refresh = lang_video_id
                    language_code = lang_code
                    break

        if not video_id_to_refresh:
            return JsonResponse({"error": "No Bunny video"}, status=400)

        client = BunnyStreamClient()
        response = client.get_video_details(video_id_to_refresh)

        if response.success:
            video_data = response.data

            # Extract status - Bunny returns status.state (mapped to internal format)
            # Possible values: 'pending', 'processing', 'ready', 'failed'
            status_obj = video_data.get("status", {})
            if isinstance(status_obj, dict):
                # Status already mapped to internal format by BunnyStreamClient
                bunny_status = status_obj.get("state", "pending")
            else:
                # Fallback if status is raw integer (shouldn't happen with current implementation)
                status_map = {
                    0: "failed",
                    1: "pending",
                    2: "processing",
                    3: "processing",
                    4: "ready",
                    5: "ready",
                }
                bunny_status = status_map.get(status_obj, "pending")

            # Update the appropriate status field
            if language_code:
                episode.set_language_status(language_code, bunny_status, "bunny")
            else:
                episode.bunny_processing_status = bunny_status

            # Update duration if available
            duration = video_data.get("length") or video_data.get("duration")
            if duration:
                episode.video_duration = duration

            episode.save()

            return JsonResponse(
                {
                    "success": True,
                    "status": bunny_status,
                    "duration": episode.video_duration,
                    "language_code": language_code,
                }
            )
        else:
            return JsonResponse({"error": response.error}, status=500)

    except Exception as e:
        logger.error(f"Error refreshing Bunny status: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def remove_cloudflare_video(request, episode_id):
    """Remove Cloudflare video from episode"""
    try:
        episode = get_object_or_404(Episode, id=episode_id)

        if not episode.cloudflare_video_id or episode.cloudflare_video_id == "":
            return JsonResponse({"error": "No Cloudflare video to remove"}, status=400)

        # Clear Cloudflare video data - set to empty string and reset status to default
        episode.cloudflare_video_id = ""
        episode.cloudflare_processing_status = "pending"
        episode.save(
            update_fields=["cloudflare_video_id", "cloudflare_processing_status"]
        )

        return JsonResponse({"success": True})

    except Exception as e:
        logger.error(f"Error removing Cloudflare video: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def remove_bunny_video(request, episode_id):
    """Remove Bunny CDN video from episode"""
    try:
        episode = get_object_or_404(Episode, id=episode_id)

        if not episode.bunny_video_id or episode.bunny_video_id == "":
            return JsonResponse({"error": "No Bunny video to remove"}, status=400)

        # Clear Bunny video data - set to empty string and reset status to default
        episode.bunny_video_id = ""
        episode.bunny_processing_status = "pending"
        episode.save(update_fields=["bunny_video_id", "bunny_processing_status"])

        return JsonResponse({"success": True})

    except Exception as e:
        logger.error(f"Error removing Bunny video: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def remove_language_specific_video(request, track_id):
    """
    Remove language-specific video from episode and delete from CDN provider.

    Deletes video from Cloudflare or Bunny CDN for a specific language.
    Example: Delete Tamil Cloudflare video without affecting Kannada/Malayalam videos.

    track_id format: "{episode_id}_{language_code}" (e.g., "123_ta" for Tamil)
    Request body: {"provider": "cloudflare" or "bunny"}
    """
    try:
        import json

        data = json.loads(request.body)

        # Parse track_id to get episode_id and language_code
        parts = track_id.split("_")
        if len(parts) < 2:
            return JsonResponse({"error": "Invalid track_id format"}, status=400)

        episode_id = "_".join(parts[:-1])
        language_code = parts[-1]

        episode = get_object_or_404(Episode, id=episode_id)

        provider = data.get("provider")
        if provider not in ["cloudflare", "bunny"]:
            return JsonResponse({"error": "Invalid provider"}, status=400)

        # Get current video ID for this language
        video_id = episode.get_language_video_id(language_code, provider)

        if not video_id:
            return JsonResponse(
                {"error": f"No {provider} video found for this language"}, status=400
            )

        # Delete video from provider
        if provider == "cloudflare":
            from contents.cloudflare_utils import CloudflareStreamClient

            client = CloudflareStreamClient()
            delete_response = client.delete_video(video_id)
        else:  # bunny
            from contents.bunny_stream_utils import BunnyStreamClient

            client = BunnyStreamClient()
            delete_response = client.delete_video(video_id)

        if not delete_response.success:
            logger.warning(
                f"Failed to delete {provider} video {video_id} for language {language_code}: {delete_response.error}"
            )
            # Continue with database cleanup even if API deletion fails

        # Clear video data from database
        episode.set_language_video_id(language_code, "", provider)
        episode.set_language_status(language_code, "pending", provider)
        episode.save()

        return JsonResponse(
            {
                "success": True,
                "deleted_from_provider": delete_response.success,
                "message": (
                    f"{provider.capitalize()} video removed successfully"
                    if delete_response.success
                    else f"Video removed from database ({provider} deletion failed)"
                ),
            }
        )

    except Exception as e:
        logger.error(f"Error removing language video: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["PUT", "POST"])
def replace_language_specific_video(request, track_id):
    """
    Replace language-specific video with upload-first approach (prevents data loss).
    Same URL, two steps based on HTTP method.

    PUT (Step 1 - Start Replace):
    - Generates new upload URL (creates placeholder video)
    - Returns upload URL + old video ID
    - Does NOT delete old video or update DB yet

    POST (Step 2 - Confirm Replace):
    - Updates DB to new video ID
    - Deletes old video from provider
    - Completes replacement

    track_id format: "{episode_id}_{language_code}" (e.g., "123_ta" for Tamil)

    PUT body: {
        "provider": "cloudflare" or "bunny",
        "file_size": size in bytes (optional, default 200MB),
        "use_basic": true/false (optional, Cloudflare only)
    }

    POST body: {
        "provider": "cloudflare" or "bunny",
        "new_video_id": "uploaded_video_id",
        "old_video_id": "video_to_delete"
    }
    """
    from django.db import transaction

    if request.method == "PUT":
        # STEP 1: Generate upload URL (no deletion, no DB changes)
        logger.info(f"=== REPLACE START === track_id={track_id}")

        try:
            data = json.loads(request.body)

            # Parse track_id
            parts = track_id.split("_")
            if len(parts) < 2:
                return JsonResponse({"error": "Invalid track_id format"}, status=400)

            episode_id = "_".join(parts[:-1])
            language_code = parts[-1]
            logger.info(f"Replace Start: episode_id={episode_id}, lang={language_code}")

            provider = data.get("provider")
            if provider not in ["cloudflare", "bunny"]:
                return JsonResponse({"error": "Invalid provider"}, status=400)

            episode = get_object_or_404(Episode, id=episode_id)
            language = get_object_or_404(Language, code=language_code)

            # Get old video ID
            old_video_id = episode.get_language_video_id(language_code, provider)
            if not old_video_id:
                return JsonResponse(
                    {"error": f"No {provider} video to replace"}, status=400
                )

            logger.info(f"Replace Start: old={old_video_id}, provider={provider}")

            # Generate upload URL for new video
            file_size = data.get("file_size", 200 * 1024 * 1024)
            use_basic = data.get("use_basic", False)

            if provider == "cloudflare":
                from contents.cloudflare_utils import CloudflareStreamClient

                client = CloudflareStreamClient()

                if use_basic:
                    response = client.create_direct_upload()
                else:
                    response = client.create_tus_upload(file_size=file_size)

                if not response.success:
                    return JsonResponse(
                        {"error": f"Upload URL creation failed: {response.error}"},
                        status=500,
                    )

                upload_url = response.data["uploadURL"]
                new_video_id = response.data["uid"]
                logger.info(f"Replace Start: new Cloudflare video={new_video_id}")

            else:  # bunny
                from contents.bunny_stream_utils import BunnyStreamClient

                try:
                    client = BunnyStreamClient()
                except ValueError:
                    return JsonResponse(
                        {"error": "Bunny CDN not configured"}, status=500
                    )

                title = f"{episode.show.title} - Ep {episode.episode_number} ({language.name})"
                response = client.create_direct_upload(title=title, collection_id="")

                if not response.success:
                    return JsonResponse(
                        {"error": f"Upload URL creation failed: {response.error}"},
                        status=500,
                    )

                new_video_id = response.data.get("guid")
                upload_url = response.data.get("uploadURL")
                access_key = response.data.get("accessKey")

                if not new_video_id or not upload_url:
                    return JsonResponse(
                        {"error": "Invalid Bunny CDN response"}, status=500
                    )

                logger.info(f"Replace Start: new Bunny video={new_video_id}")

            logger.info(
                f"=== REPLACE START SUCCESS === new={new_video_id}, old={old_video_id} (kept)"
            )

            result = {
                "success": True,
                "upload_url": upload_url,
                "video_id": new_video_id,
                "old_video_id": old_video_id,
                "provider": provider,
                "message": f"Upload to {new_video_id}. Old video kept until confirmation.",
            }

            if provider == "bunny":
                result["access_key"] = access_key

            return JsonResponse(result)

        except Episode.DoesNotExist:
            return JsonResponse({"error": "Episode not found"}, status=404)
        except Exception as e:
            logger.error(f"Replace Start ERROR: {e}", exc_info=True)
            return JsonResponse({"error": str(e)}, status=500)

    else:  # POST - Confirm replace
        # STEP 2: Update DB + Delete old video
        logger.info(f"=== REPLACE CONFIRM === track_id={track_id}")

        try:
            data = json.loads(request.body)

            # Parse track_id
            parts = track_id.split("_")
            if len(parts) < 2:
                return JsonResponse({"error": "Invalid track_id format"}, status=400)

            episode_id = "_".join(parts[:-1])
            language_code = parts[-1]

            provider = data.get("provider")
            new_video_id = data.get("new_video_id")
            old_video_id = data.get("old_video_id")

            if provider not in ["cloudflare", "bunny"]:
                return JsonResponse({"error": "Invalid provider"}, status=400)

            if not new_video_id or not old_video_id:
                return JsonResponse(
                    {"error": "Missing new_video_id or old_video_id"}, status=400
                )

            logger.info(
                f"Replace Confirm: provider={provider}, new={new_video_id}, old={old_video_id}"
            )

            # Get client
            if provider == "cloudflare":
                from contents.cloudflare_utils import CloudflareStreamClient

                client = CloudflareStreamClient()
            else:
                from contents.bunny_stream_utils import BunnyStreamClient

                try:
                    client = BunnyStreamClient()
                except ValueError:
                    return JsonResponse(
                        {"error": "Bunny CDN not configured"}, status=500
                    )

            # Verify new video uploaded
            logger.info(f"Replace Confirm: Verifying new video {new_video_id}")
            video_response = client.get_video_details(new_video_id)

            if not video_response.success:
                return JsonResponse(
                    {"error": f"Cannot verify new video: {video_response.error}"},
                    status=500,
                )

            video_status = video_response.data.get("status", "unknown")
            logger.info(f"Replace Confirm: New video status={video_status}")

            if video_status in ["failed", "error", "unknown"]:
                return JsonResponse(
                    {"error": f"New video upload failed (status: {video_status})"},
                    status=400,
                )

            # Update DB first (atomic)
            with transaction.atomic():
                logger.info("Replace Confirm: Updating DB")
                episode = Episode.objects.select_for_update().get(id=episode_id)

                # Verify old video ID matches DB
                current_video_id = episode.get_language_video_id(
                    language_code, provider
                )
                if current_video_id != old_video_id:
                    logger.warning(
                        f"Replace Confirm: ID mismatch - DB has {current_video_id}, using it"
                    )
                    old_video_id = current_video_id

                # Update to new video
                episode.set_language_video_id(language_code, new_video_id, provider)

                new_status = "ready" if video_status == "ready" else "processing"
                episode.set_language_status(language_code, new_status, provider)
                episode.save()
                logger.info(
                    f"Replace Confirm: DB updated - video_id={new_video_id}, status={new_status}"
                )

            # Delete old video
            logger.info(f"Replace Confirm: Deleting old video {old_video_id}")
            delete_response = client.delete_video(old_video_id)

            if delete_response.success:
                logger.info(f"Replace Confirm: Old video {old_video_id} DELETED")
                old_deleted = True
            else:
                logger.warning(
                    f"Replace Confirm: Delete failed - {delete_response.error}"
                )
                old_deleted = False

            logger.info(
                f"=== REPLACE CONFIRM SUCCESS === old={old_video_id}, new={new_video_id}, deleted={old_deleted}"
            )

            return JsonResponse(
                {
                    "success": True,
                    "video_id": new_video_id,
                    "old_video_id": old_video_id,
                    "old_deleted": old_deleted,
                    "status": new_status,
                    "message": f"Replace complete. Using {new_video_id}."
                    + ("" if old_deleted else f" (Old {old_video_id} may still exist)"),
                }
            )

        except Episode.DoesNotExist:
            return JsonResponse({"error": "Episode not found"}, status=404)
        except Exception as e:
            logger.error(f"Replace Confirm ERROR: {e}", exc_info=True)
            return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_any_cms_role
@require_http_methods(["GET"])
def get_cloudflare_preview_url(request, episode_id):
    """Generate signed preview URL for Cloudflare video"""
    try:
        from contents.stream_key_manager import create_signed_token

        # Check if video_id is provided as query parameter (for track videos)
        video_id = request.GET.get("video_id")

        if not video_id:
            # Get video ID from episode
            episode = get_object_or_404(Episode, id=episode_id)

            if not episode.cloudflare_video_id or episode.cloudflare_video_id == "":
                return JsonResponse(
                    {"error": "No Cloudflare video available"}, status=400
                )

            video_id = episode.cloudflare_video_id

        # Generate signed token for secure preview (30 minute expiry)
        token = create_signed_token(video_id, expires_in=1800, downloadable=False)

        # Use iframe embed URL with signed token
        preview_url = f"https://iframe.cloudflarestream.com/{token}"

        return JsonResponse(
            {"success": True, "preview_url": preview_url, "video_id": video_id}
        )

    except Exception as e:
        logger.error(f"Error generating Cloudflare preview URL: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_any_cms_role
@require_http_methods(["GET"])
def get_bunny_preview_url(request, episode_id):
    """Generate preview URL for Bunny CDN video"""
    try:
        from core.bunny_settings import BunnyConfig

        # Check if video_id is provided as query parameter (for track videos)
        video_id = request.GET.get("video_id")

        episode = get_object_or_404(Episode, id=episode_id)

        if not video_id:
            if not episode.bunny_video_id or episode.bunny_video_id == "":
                return JsonResponse({"error": "No Bunny video available"}, status=400)
            video_id = episode.bunny_video_id

        # Get Bunny CDN configuration
        config = BunnyConfig()

        # For Bunny Stream, try the direct iframe embed URL instead of HLS
        # This bypasses token authentication issues with m3u8 files
        iframe_url = f"https://iframe.mediadelivery.net/embed/{config.stream_library_id}/{video_id}"

        logger.info(
            f"Generated Bunny iframe preview URL for episode {episode_id}, video {video_id}"
        )

        return JsonResponse(
            {
                "success": True,
                "preview_url": iframe_url,
                "video_id": video_id,
                "library_id": config.stream_library_id,
                "note": (
                    "Bunny Stream iframe embed URL - bypasses token authentication. "
                    'If this also fails, enable "Allow Direct Play" in your Bunny Stream library settings.'
                ),
                "alternative_hls": f"https://{config.pull_zone_hostname}/{video_id}/playlist.m3u8",
            }
        )

    except Exception as e:
        logger.error(f"Error generating Bunny preview URL: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_reader
@require_http_methods(["POST"])
def refresh_language_version_status(request, track_id):
    """
    Refresh processing status for a language version from CDN provider.
    Checks all providers where the language version has videos.
    track_id format: "{episode_id}_{language_code}"
    """
    try:
        # Parse track_id to get episode_id and language_code
        parts = track_id.split("_")
        if len(parts) < 2:
            return JsonResponse({"error": "Invalid track_id format"}, status=400)

        episode_id = "_".join(parts[:-1])
        language_code = parts[-1]

        episode = get_object_or_404(Episode, id=episode_id)

        # Refresh status from provider(s) where video exists
        updated = False
        checked_providers = []

        cloudflare_video_id = episode.get_language_video_id(language_code, "cloudflare")
        bunny_video_id = episode.get_language_video_id(language_code, "bunny")

        if cloudflare_video_id:
            cf_updated = episode.refresh_language_status(language_code, "cloudflare")
            updated = updated or cf_updated
            checked_providers.append("cloudflare")

        if bunny_video_id:
            bunny_updated = episode.refresh_language_status(language_code, "bunny")
            updated = updated or bunny_updated
            checked_providers.append("bunny")

        providers_checked = (
            ", ".join(checked_providers) if checked_providers else "none"
        )

        # Get current statuses
        cloudflare_status = episode.get_language_status(language_code, "cloudflare")
        bunny_status = episode.get_language_status(language_code, "bunny")

        # Determine current status based on primary provider
        if episode.primary_provider == "bunny" and bunny_video_id:
            current_status = bunny_status
        elif cloudflare_video_id:
            current_status = cloudflare_status
        else:
            current_status = bunny_status if bunny_video_id else cloudflare_status

        return JsonResponse(
            {
                "success": True,
                "updated": updated,
                "status": current_status,  # For backward compatibility
                "current_status": current_status,
                "cloudflare_status": cloudflare_status,
                "bunny_status": bunny_status,
                "primary_provider": episode.primary_provider,
                "checked_providers": providers_checked,
                "message": (
                    f"Status refreshed from {providers_checked}"
                    if updated
                    else f"Status unchanged (checked: {providers_checked})"
                ),
            }
        )

    except Exception as e:
        logger.error(f"Error refreshing language version status: {e}")
        return JsonResponse({"error": str(e)}, status=500)


# ============================================================================
# TRAILER VIDEO UPLOAD ENDPOINTS
# ============================================================================


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_cloudflare_trailer_video(request, trailer_id):
    """
    Generate Cloudflare upload URL for trailer client-side upload.

    Hybrid approach based on file size:
    - use_basic=True (files <= 200MB): Basic direct upload URL
    - use_basic=False (files > 200MB): TUS resumable upload URL

    Frontend sends file_size and use_basic in request body.
    """
    try:
        trailer = get_object_or_404(Trailer, id=trailer_id)

        # Parse request body
        try:
            data = json.loads(request.body) if request.body else {}
            file_size = data.get("file_size", 200 * 1024 * 1024)  # Default 200MB
            use_basic = data.get("use_basic", False)
        except json.JSONDecodeError:
            file_size = 200 * 1024 * 1024
            use_basic = False

        # Create Cloudflare client
        client = CloudflareStreamClient()

        if use_basic:
            # Basic direct upload for files <= 200 MB
            response = client.create_direct_upload()
            if not response.success:
                return JsonResponse({"error": response.error}, status=500)

            upload_url = response.data["uploadURL"]
            video_id = response.data["uid"]
        else:
            # TUS resumable upload for files > 200 MB
            response = client.create_tus_upload(file_size=file_size)
            if not response.success:
                return JsonResponse({"error": response.error}, status=500)

            upload_url = response.data["uploadURL"]
            video_id = response.data["uid"]

        # Save video ID immediately (status will be 'pending' until upload completes)
        trailer.cloudflare_video_id = video_id
        trailer.cloudflare_processing_status = "pending"
        trailer.save(
            update_fields=["cloudflare_video_id", "cloudflare_processing_status"]
        )

        logger.info(
            f"Generated Cloudflare upload URL for trailer {trailer_id}: {video_id}"
        )

        return JsonResponse(
            {"success": True, "upload_url": upload_url, "video_id": video_id}
        )

    except Exception as e:
        logger.error(f"Cloudflare trailer upload error: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_cloudflare_language_trailer_video(request, track_id):
    """
    Generate Cloudflare upload URL for language-specific trailer video.
    Updates Trailer translation fields for cloudflare_video_id_{language}.
    track_id format: "{trailer_id}_{language_code}"

    Hybrid approach based on file size:
    - use_basic=True (files <= 200MB): Basic direct upload URL
    - use_basic=False (files > 200MB): TUS resumable upload URL
    """
    try:
        # Parse track_id to get trailer_id and language_code
        parts = track_id.split("_")
        if len(parts) < 2:
            return JsonResponse({"error": "Invalid track_id format"}, status=400)

        trailer_id = "_".join(parts[:-1])  # Handle UUIDs with underscores
        language_code = parts[-1]

        trailer = get_object_or_404(Trailer, id=trailer_id)
        language = get_object_or_404(Language, code=language_code)

        # Parse request body
        try:
            data = json.loads(request.body) if request.body else {}
            file_size = data.get("file_size", 200 * 1024 * 1024)  # Default 200MB
            use_basic = data.get("use_basic", False)
        except json.JSONDecodeError:
            file_size = 200 * 1024 * 1024
            use_basic = False

        # Create Cloudflare client
        client = CloudflareStreamClient()

        if use_basic:
            # Basic direct upload for files <= 200 MB
            response = client.create_direct_upload()
            if not response.success:
                return JsonResponse({"error": response.error}, status=500)

            upload_url = response.data["uploadURL"]
            video_id = response.data["uid"]
        else:
            # TUS resumable upload for files > 200 MB
            response = client.create_tus_upload(file_size=file_size)
            if not response.success:
                return JsonResponse({"error": response.error}, status=500)

            upload_url = response.data["uploadURL"]
            video_id = response.data["uid"]

        # Save video ID to language-specific translation field
        trailer.set_language_video_id(language_code, video_id, "cloudflare")
        trailer.set_language_status(language_code, "uploading", "cloudflare")
        trailer.save()

        logger.info(
            f"Generated Cloudflare upload URL for trailer {trailer_id} ({language.name}): {video_id}"
        )

        return JsonResponse(
            {
                "success": True,
                "upload_url": upload_url,
                "video_id": video_id,
                "language": language.name,
                "language_code": language_code,
            }
        )

    except Exception as e:
        logger.error(f"Cloudflare language trailer upload error: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_bunny_trailer_video(request, trailer_id):
    """
    Generate Bunny CDN direct upload URL for trailer.
    Creates video in Bunny Stream library and returns upload credentials.
    """
    try:
        trailer = get_object_or_404(Trailer, id=trailer_id)

        # Create Bunny client
        client = BunnyStreamClient()

        # Create video and get upload URL
        response = client.create_direct_upload(title=f"{trailer.show.title} - Trailer")

        if not response.success:
            return JsonResponse({"error": response.error}, status=500)

        upload_url = response.data["uploadURL"]
        video_id = response.data["guid"]

        # Save video ID immediately
        trailer.bunny_video_id = video_id
        trailer.bunny_processing_status = "pending"
        trailer.save(update_fields=["bunny_video_id", "bunny_processing_status"])

        logger.info(f"Generated Bunny upload URL for trailer {trailer_id}: {video_id}")

        return JsonResponse(
            {
                "success": True,
                "upload_url": upload_url,
                "video_id": video_id,
                "library_id": response.data.get("libraryId"),
            }
        )

    except Exception as e:
        logger.error(f"Bunny trailer upload error: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def update_trailer_provider(request, trailer_id):
    """Update trailer's preferred CDN provider"""
    try:
        import json

        data = json.loads(request.body)
        trailer = get_object_or_404(Trailer, id=trailer_id)

        preferred_provider = data.get("preferred_provider")
        if preferred_provider not in ["default", "cloudflare", "bunny"]:
            return JsonResponse({"error": "Invalid provider"}, status=400)

        trailer.preferred_provider = preferred_provider
        trailer.save(update_fields=["preferred_provider"])

        return JsonResponse(
            {
                "success": True,
                "preferred_provider": trailer.preferred_provider,
                "primary_provider": trailer.primary_provider,
            }
        )
    except Exception as e:
        logger.error(f"Error updating trailer provider: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_any_cms_role
@require_http_methods(["GET"])
def get_trailer_cloudflare_preview_url(request, trailer_id):
    """Generate signed preview URL for Cloudflare trailer video"""
    try:
        from contents.stream_key_manager import create_signed_token

        # Check if video_id is provided as query parameter (for track videos)
        video_id = request.GET.get("video_id")

        if not video_id:
            # Get video ID from trailer
            trailer = get_object_or_404(Trailer, id=trailer_id)

            if not trailer.cloudflare_video_id or trailer.cloudflare_video_id == "":
                return JsonResponse(
                    {"error": "No Cloudflare video available"}, status=400
                )

            video_id = trailer.cloudflare_video_id

        # Generate signed token for secure preview (30 minute expiry)
        token = create_signed_token(video_id, expires_in=1800, downloadable=False)

        # Use iframe embed URL with signed token
        preview_url = f"https://iframe.cloudflarestream.com/{token}"

        return JsonResponse(
            {"success": True, "preview_url": preview_url, "video_id": video_id}
        )

    except Exception as e:
        logger.error(f"Error generating Cloudflare trailer preview URL: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_any_cms_role
@require_http_methods(["GET"])
def get_trailer_bunny_preview_url(request, trailer_id):
    """Generate preview URL for Bunny CDN trailer video"""
    try:
        from core.bunny_settings import BunnyConfig

        # Check if video_id is provided as query parameter (for track videos)
        video_id = request.GET.get("video_id")

        trailer = get_object_or_404(Trailer, id=trailer_id)

        if not video_id:
            if not trailer.bunny_video_id or trailer.bunny_video_id == "":
                return JsonResponse({"error": "No Bunny video available"}, status=400)
            video_id = trailer.bunny_video_id

        # Get Bunny CDN configuration
        config = BunnyConfig()

        # For Bunny Stream, use the direct iframe embed URL
        iframe_url = f"https://iframe.mediadelivery.net/embed/{config.stream_library_id}/{video_id}"

        logger.info(
            f"Generated Bunny iframe preview URL for trailer {trailer_id}, video {video_id}"
        )

        return JsonResponse(
            {
                "success": True,
                "preview_url": iframe_url,
                "video_id": video_id,
                "library_id": config.stream_library_id,
            }
        )

    except Exception as e:
        logger.error(f"Error generating Bunny trailer preview URL: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_reader
@require_http_methods(["POST"])
def refresh_trailer_language_status(request, track_id):
    """
    Refresh processing status for a trailer language version from CDN provider.
    Checks all providers where the language version has videos.
    track_id format: "{trailer_id}_{language_code}"
    """
    try:
        import json

        # Parse track_id to get trailer_id and language_code
        parts = track_id.split("_")
        if len(parts) < 2:
            return JsonResponse({"error": "Invalid track_id format"}, status=400)

        trailer_id = "_".join(parts[:-1])
        language_code = parts[-1]

        trailer = get_object_or_404(Trailer, id=trailer_id)

        # Get provider from request body (optional - will check all if not specified)
        data = json.loads(request.body) if request.body else {}
        provider_filter = data.get("provider")  # 'cloudflare' or 'bunny' or None

        # Refresh status from provider(s) where video exists
        updated = False
        checked_providers = []

        cloudflare_video_id = trailer.get_language_video_id(language_code, "cloudflare")
        bunny_video_id = trailer.get_language_video_id(language_code, "bunny")

        if cloudflare_video_id and (
            not provider_filter or provider_filter == "cloudflare"
        ):
            cf_updated = trailer.refresh_language_status(language_code, "cloudflare")
            updated = updated or cf_updated
            checked_providers.append("cloudflare")

        if bunny_video_id and (not provider_filter or provider_filter == "bunny"):
            bunny_updated = trailer.refresh_language_status(language_code, "bunny")
            updated = updated or bunny_updated
            checked_providers.append("bunny")

        providers_checked = (
            ", ".join(checked_providers) if checked_providers else "none"
        )

        # Get current statuses
        cloudflare_status = trailer.get_language_status(language_code, "cloudflare")
        bunny_status = trailer.get_language_status(language_code, "bunny")

        # Determine current status based on primary provider
        if trailer.primary_provider == "bunny" and bunny_video_id:
            current_status = bunny_status
        elif cloudflare_video_id:
            current_status = cloudflare_status
        else:
            current_status = bunny_status if bunny_video_id else cloudflare_status

        return JsonResponse(
            {
                "success": True,
                "updated": updated,
                "status": current_status,
                "current_status": current_status,
                "cloudflare_status": cloudflare_status,
                "bunny_status": bunny_status,
                "primary_provider": trailer.primary_provider,
                "checked_providers": providers_checked,
                "message": (
                    f"Status refreshed from {providers_checked}"
                    if updated
                    else f"Status unchanged (checked: {providers_checked})"
                ),
            }
        )

    except Exception as e:
        logger.error(f"Error refreshing trailer status: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def remove_trailer_language_video(request, track_id):
    """
    Remove language-specific video from trailer and delete from CDN provider.

    Deletes video from Cloudflare or Bunny CDN for a specific language.

    track_id format: "{trailer_id}_{language_code}" (e.g., "5_ta" for Tamil)
    Request body: {"provider": "cloudflare" or "bunny"}
    """
    try:
        import json

        data = json.loads(request.body)

        # Parse track_id to get trailer_id and language_code
        parts = track_id.split("_")
        if len(parts) < 2:
            return JsonResponse({"error": "Invalid track_id format"}, status=400)

        trailer_id = "_".join(parts[:-1])
        language_code = parts[-1]

        trailer = get_object_or_404(Trailer, id=trailer_id)

        provider = data.get("provider")
        if provider not in ["cloudflare", "bunny"]:
            return JsonResponse({"error": "Invalid provider"}, status=400)

        # Get current video ID for this language
        video_id = trailer.get_language_video_id(language_code, provider)

        if not video_id:
            return JsonResponse(
                {"error": f"No {provider} video found for this language"}, status=400
            )

        # Delete video from provider
        if provider == "cloudflare":
            from contents.cloudflare_utils import CloudflareStreamClient

            client = CloudflareStreamClient()
            delete_response = client.delete_video(video_id)
        else:  # bunny
            from contents.bunny_stream_utils import BunnyStreamClient

            client = BunnyStreamClient()
            delete_response = client.delete_video(video_id)

        if not delete_response.success:
            logger.warning(
                f"Failed to delete {provider} video {video_id} for trailer "
                f"language {language_code}: {delete_response.error}"
            )
            # Continue with database cleanup even if API deletion fails

        # Clear video data from database
        trailer.set_language_video_id(language_code, "", provider)
        trailer.set_language_status(language_code, "pending", provider)
        trailer.save()

        logger.info(
            f"Removed {provider} video for trailer {trailer_id}, language {language_code}"
        )

        return JsonResponse(
            {
                "success": True,
                "deleted_from_provider": delete_response.success,
                "message": (
                    f"{provider.capitalize()} video removed successfully"
                    if delete_response.success
                    else f"Video removed from database ({provider} deletion failed)"
                ),
            }
        )

    except Exception as e:
        logger.error(f"Error removing trailer language video: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_bunny_language_trailer_video(request, track_id):
    """
    Generate Bunny CDN upload URL for language-specific trailer video.
    Updates Trailer translation fields for bunny_video_id_{language}.
    track_id format: "{trailer_id}_{language_code}"
    """
    try:
        # Parse track_id to get trailer_id and language_code
        parts = track_id.split("_")
        if len(parts) < 2:
            return JsonResponse({"error": "Invalid track_id format"}, status=400)

        trailer_id = "_".join(parts[:-1])  # Handle UUIDs with underscores
        language_code = parts[-1]

        trailer = get_object_or_404(Trailer, id=trailer_id)
        language = get_object_or_404(Language, code=language_code)

        # Create Bunny client
        client = BunnyStreamClient()

        # Create video and get upload URL
        response = client.create_direct_upload(
            title=f"{trailer.show.title} - Trailer ({language.name})"
        )

        if not response.success:
            return JsonResponse({"error": response.error}, status=500)

        upload_url = response.data["uploadURL"]
        video_id = response.data["guid"]

        # Save video ID to language-specific translation field
        trailer.set_language_video_id(language_code, video_id, "bunny")
        trailer.set_language_status(language_code, "uploading", "bunny")
        trailer.save()

        logger.info(
            f"Generated Bunny upload URL for trailer {trailer_id} ({language.name}): {video_id}"
        )

        return JsonResponse(
            {
                "success": True,
                "upload_url": upload_url,
                "video_id": video_id,
                "access_key": response.data.get(
                    "accessKey"
                ),  # Required for Bunny upload
                "language": language.name,
                "language_code": language_code,
                "library_id": response.data.get("libraryId"),
            }
        )

    except Exception as e:
        logger.error(f"Bunny language trailer upload error: {e}")
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_show_thumbnail(request):
    try:
        from contents.image_cdn_utils import upload_image_to_cloudflare

        thumbnail_file = request.FILES.get("thumbnail")
        if not thumbnail_file:
            return JsonResponse({"error": "No image file provided"}, status=400)

        max_size = 100 * 1024 * 1024
        if thumbnail_file.size > max_size:
            return JsonResponse(
                {"error": "Image file too large. Maximum size is 100MB"},
                status=400,
            )

        allowed_types = ["image/jpeg", "image/png", "image/webp", "image/jpg"]
        if thumbnail_file.content_type not in allowed_types:
            return JsonResponse(
                {
                    "error": f"Invalid image type. Allowed types: JPG, PNG, WebP. Got: {thumbnail_file.content_type}"
                },
                status=400,
            )

        logger.info(
            f"Uploading thumbnail to Cloudflare: {thumbnail_file.name} (size: {thumbnail_file.size} bytes)"
        )
        success, image_url, error = upload_image_to_cloudflare(
            image_file=thumbnail_file, filename=thumbnail_file.name
        )

        if success:
            return JsonResponse(
                {
                    "success": True,
                    "thumbnail_url": image_url,
                    "provider": "cloudflare",
                    "message": "Image uploaded successfully to Cloudflare",
                }
            )
        else:
            return JsonResponse({"error": f"Upload failed: {error}"}, status=500)

    except Exception as e:
        logger.error(f"Error uploading thumbnail: {e}", exc_info=True)
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_show_word_art(request):
    try:
        from contents.image_cdn_utils import upload_image_to_cloudflare

        word_art_file = request.FILES.get("word_art")
        if not word_art_file:
            return JsonResponse({"error": "No image file provided"}, status=400)

        max_size = 20 * 1024 * 1024
        if word_art_file.size > max_size:
            return JsonResponse(
                {"error": "Image file too large. Maximum size is 20MB"},
                status=400,
            )

        if word_art_file.content_type != "image/png":
            return JsonResponse(
                {
                    "error": "Only PNG files are allowed for word art (transparent background required)"
                },
                status=400,
            )

        logger.info(
            f"Uploading word art to Cloudflare: {word_art_file.name} (size: {word_art_file.size} bytes)"
        )
        success, image_url, error = upload_image_to_cloudflare(
            image_file=word_art_file, filename=word_art_file.name
        )

        if success:
            return JsonResponse(
                {
                    "success": True,
                    "word_art_url": image_url,
                    "provider": "cloudflare",
                    "message": "Word art uploaded successfully to Cloudflare",
                }
            )
        else:
            return JsonResponse({"error": f"Upload failed: {error}"}, status=500)

    except Exception as e:
        logger.error(f"Error uploading word art: {e}", exc_info=True)
        return JsonResponse({"error": str(e)}, status=500)


# ============================================================
# Subtitle / Caption API Views
# ============================================================


def _srt_to_vtt(srt_content: str) -> str:
    """Convert SRT subtitle format to WebVTT format."""
    import re

    lines = srt_content.strip().split("\n")
    vtt_lines = ["WEBVTT", ""]

    for line in lines:
        # Convert SRT timestamps (comma) to VTT (dot): 00:00:01,000 -> 00:00:01.000
        line = re.sub(
            r"(\d{2}:\d{2}:\d{2}),(\d{3})",
            r"\1.\2",
            line,
        )
        # Skip sequence numbers (lines that are just digits)
        if line.strip().isdigit():
            continue
        vtt_lines.append(line)

    return "\n".join(vtt_lines)


def _get_vtt_content(uploaded_file) -> str:
    """Read uploaded file and convert to VTT if SRT."""
    content = uploaded_file.read().decode("utf-8")
    filename = uploaded_file.name.lower()

    if filename.endswith(".srt"):
        content = _srt_to_vtt(content)
    elif not filename.endswith(".vtt"):
        raise ValueError("Only .vtt and .srt files are accepted")

    if not content.strip().startswith("WEBVTT"):
        raise ValueError("Invalid VTT file: must start with WEBVTT header")

    return content


def _upload_caption_to_providers(
    episode, audio_lang_code, subtitle_lang_code, vtt_content
):
    """
    Upload a VTT caption to both Cloudflare and Bunny for a specific audio language video.

    Returns:
        (cloudflare_ok: bool, bunny_ok: bool, errors: list)
    """
    cf_ok, bunny_ok = False, False
    errors = []

    cf_video_id = episode.get_language_video_id(audio_lang_code, "cloudflare")
    bunny_video_id = episode.get_language_video_id(audio_lang_code, "bunny")

    if cf_video_id:
        try:
            client = CloudflareStreamClient()
            result = client.upload_caption(cf_video_id, subtitle_lang_code, vtt_content)
            cf_ok = result.success
            if not result.success:
                errors.append(f"Cloudflare ({audio_lang_code}): {result.error}")
        except Exception as e:
            errors.append(f"Cloudflare ({audio_lang_code}): {str(e)}")

    if bunny_video_id:
        try:
            client = BunnyStreamClient()
            result = client.upload_caption(
                bunny_video_id, subtitle_lang_code, vtt_content
            )
            bunny_ok = result.success
            if not result.success:
                errors.append(f"Bunny ({audio_lang_code}): {result.error}")
        except Exception as e:
            errors.append(f"Bunny ({audio_lang_code}): {str(e)}")

    return cf_ok, bunny_ok, errors


def _delete_caption_from_providers(episode, audio_lang_code, subtitle_lang_code):
    """Delete a caption from both Cloudflare and Bunny for a specific audio language video."""
    errors = []

    cf_video_id = episode.get_language_video_id(audio_lang_code, "cloudflare")
    bunny_video_id = episode.get_language_video_id(audio_lang_code, "bunny")

    if cf_video_id:
        try:
            client = CloudflareStreamClient()
            client.delete_caption(cf_video_id, subtitle_lang_code)
        except Exception as e:
            errors.append(f"Cloudflare ({audio_lang_code}): {str(e)}")

    if bunny_video_id:
        try:
            client = BunnyStreamClient()
            client.delete_caption(bunny_video_id, subtitle_lang_code)
        except Exception as e:
            errors.append(f"Bunny ({audio_lang_code}): {str(e)}")

    return errors


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_episode_subtitle(request, episode_id):
    """
    Upload an episode-level subtitle (shared across all audio languages).
    Single upload pushes VTT to every audio language video on both providers + Azure backup.
    """
    try:
        episode = get_object_or_404(Episode, id=episode_id)
        subtitle_lang_code = request.POST.get("subtitle_language_code")
        subtitle_label = request.POST.get("subtitle_label", subtitle_lang_code)
        uploaded_file = request.FILES.get("file")

        if not subtitle_lang_code or not uploaded_file:
            return JsonResponse(
                {"error": "subtitle_language_code and file are required"}, status=400
            )

        vtt_content = _get_vtt_content(uploaded_file)

        # Get all audio languages that have videos
        active_languages = Language.objects.filter(
            is_active=True, is_audio_supported=True
        )
        sync_status = {}
        all_errors = []

        for lang in active_languages:
            cf_vid = episode.get_language_video_id(lang.code, "cloudflare")
            bunny_vid = episode.get_language_video_id(lang.code, "bunny")
            if not cf_vid and not bunny_vid:
                continue

            cf_ok, bunny_ok, errors = _upload_caption_to_providers(
                episode, lang.code, subtitle_lang_code, vtt_content
            )
            sync_status[lang.code] = {"cloudflare": cf_ok, "bunny": bunny_ok}
            all_errors.extend(errors)

        # Save/update DB record
        from django.core.files.base import ContentFile

        subtitle, created = EpisodeSubtitle.objects.update_or_create(
            episode=episode,
            audio_language=None,
            subtitle_language_code=subtitle_lang_code,
            defaults={
                "subtitle_label": subtitle_label,
                "cloudflare_uploaded": any(
                    s.get("cloudflare") for s in sync_status.values()
                ),
                "bunny_uploaded": any(s.get("bunny") for s in sync_status.values()),
                "provider_sync_status": sync_status,
                "is_active": True,
            },
        )

        # Save Azure backup
        uploaded_file.seek(0)
        backup_filename = f"{episode_id}_shared_{subtitle_lang_code}.vtt"
        subtitle.vtt_backup.save(
            backup_filename, ContentFile(vtt_content.encode("utf-8")), save=True
        )

        return JsonResponse(
            {
                "success": True,
                "subtitle_id": subtitle.id,
                "created": created,
                "sync_status": sync_status,
                "errors": all_errors,
            }
        )

    except ValueError as e:
        return JsonResponse({"error": str(e)}, status=400)
    except Exception as e:
        logger.error(f"Error uploading episode subtitle: {e}", exc_info=True)
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_track_subtitle(request, track_id):
    """
    Upload an audio-specific subtitle (e.g. Tamil, Tanglish for Tamil audio track).
    Pushes VTT to that audio track's Cloudflare + Bunny videos + Azure backup.
    """
    try:
        parts = track_id.split("_")
        audio_lang_code = parts[-1]
        episode_id = "_".join(parts[:-1])

        episode = get_object_or_404(Episode, id=episode_id)
        audio_language = get_object_or_404(Language, code=audio_lang_code)

        subtitle_lang_code = request.POST.get("subtitle_language_code")
        subtitle_label = request.POST.get("subtitle_label", subtitle_lang_code)
        uploaded_file = request.FILES.get("file")

        if not subtitle_lang_code or not uploaded_file:
            return JsonResponse(
                {"error": "subtitle_language_code and file are required"}, status=400
            )

        vtt_content = _get_vtt_content(uploaded_file)

        cf_ok, bunny_ok, errors = _upload_caption_to_providers(
            episode, audio_lang_code, subtitle_lang_code, vtt_content
        )

        # Save/update DB record
        from django.core.files.base import ContentFile

        subtitle, created = EpisodeSubtitle.objects.update_or_create(
            episode=episode,
            audio_language=audio_language,
            subtitle_language_code=subtitle_lang_code,
            defaults={
                "subtitle_label": subtitle_label,
                "cloudflare_uploaded": cf_ok,
                "bunny_uploaded": bunny_ok,
                "is_active": True,
            },
        )

        # Save Azure backup
        uploaded_file.seek(0)
        backup_filename = f"{episode_id}_{audio_lang_code}_{subtitle_lang_code}.vtt"
        subtitle.vtt_backup.save(
            backup_filename, ContentFile(vtt_content.encode("utf-8")), save=True
        )

        return JsonResponse(
            {
                "success": True,
                "subtitle_id": subtitle.id,
                "created": created,
                "cloudflare_uploaded": cf_ok,
                "bunny_uploaded": bunny_ok,
                "errors": errors,
            }
        )

    except ValueError as e:
        return JsonResponse({"error": str(e)}, status=400)
    except Exception as e:
        logger.error(f"Error uploading track subtitle: {e}", exc_info=True)
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["DELETE"])
def delete_episode_subtitle(request, episode_id, subtitle_lang_code):
    """Delete an episode-level subtitle from all providers + Azure backup."""
    try:
        episode = get_object_or_404(Episode, id=episode_id)
        subtitle = get_object_or_404(
            EpisodeSubtitle,
            episode=episode,
            audio_language=None,
            subtitle_language_code=subtitle_lang_code,
        )

        all_errors = []
        # Delete from all audio language videos
        active_languages = Language.objects.filter(
            is_active=True, is_audio_supported=True
        )
        for lang in active_languages:
            cf_vid = episode.get_language_video_id(lang.code, "cloudflare")
            bunny_vid = episode.get_language_video_id(lang.code, "bunny")
            if not cf_vid and not bunny_vid:
                continue
            errors = _delete_caption_from_providers(
                episode, lang.code, subtitle_lang_code
            )
            all_errors.extend(errors)

        # Delete Azure backup and DB record
        if subtitle.vtt_backup:
            subtitle.vtt_backup.delete(save=False)
        subtitle.delete()

        return JsonResponse({"success": True, "errors": all_errors})
    except Exception as e:
        logger.error(f"Error deleting episode subtitle: {e}", exc_info=True)
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["DELETE"])
def delete_track_subtitle(request, track_id, subtitle_lang_code):
    """Delete an audio-specific subtitle from providers + Azure backup."""
    try:
        parts = track_id.split("_")
        audio_lang_code = parts[-1]
        episode_id = "_".join(parts[:-1])

        episode = get_object_or_404(Episode, id=episode_id)
        audio_language = get_object_or_404(Language, code=audio_lang_code)

        subtitle = get_object_or_404(
            EpisodeSubtitle,
            episode=episode,
            audio_language=audio_language,
            subtitle_language_code=subtitle_lang_code,
        )

        errors = _delete_caption_from_providers(
            episode, audio_lang_code, subtitle_lang_code
        )

        if subtitle.vtt_backup:
            subtitle.vtt_backup.delete(save=False)
        subtitle.delete()

        return JsonResponse({"success": True, "errors": errors})
    except Exception as e:
        logger.error(f"Error deleting track subtitle: {e}", exc_info=True)
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_any_cms_role
@require_http_methods(["GET"])
def list_episode_subtitles(request, episode_id):
    """List all subtitles for an episode (both episode-level and audio-specific)."""
    try:
        episode = get_object_or_404(Episode, id=episode_id)
        subtitles = EpisodeSubtitle.objects.filter(episode=episode, is_active=True)

        result = {
            "episode_level": [],
            "audio_specific": {},
        }

        for sub in subtitles:
            entry = {
                "id": sub.id,
                "subtitle_language_code": sub.subtitle_language_code,
                "subtitle_label": sub.subtitle_label,
                "cloudflare_uploaded": sub.cloudflare_uploaded,
                "bunny_uploaded": sub.bunny_uploaded,
                "has_backup": bool(sub.vtt_backup),
                "updated_at": sub.updated_at.isoformat(),
            }

            if sub.is_episode_level:
                entry["provider_sync_status"] = sub.provider_sync_status
                result["episode_level"].append(entry)
            else:
                lang_code = sub.audio_language.code
                if lang_code not in result["audio_specific"]:
                    result["audio_specific"][lang_code] = []
                result["audio_specific"][lang_code].append(entry)

        return JsonResponse({"success": True, **result})
    except Exception as e:
        logger.error(f"Error listing subtitles: {e}", exc_info=True)
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def resync_episode_subtitle(request, episode_id, subtitle_lang_code):
    """Re-sync an episode-level subtitle from Azure backup to failed providers."""
    try:
        episode = get_object_or_404(Episode, id=episode_id)
        subtitle = get_object_or_404(
            EpisodeSubtitle,
            episode=episode,
            audio_language=None,
            subtitle_language_code=subtitle_lang_code,
        )

        if not subtitle.vtt_backup:
            return JsonResponse(
                {"error": "No backup file available for resync"}, status=400
            )

        vtt_content = subtitle.vtt_backup.read().decode("utf-8")
        sync_status = subtitle.provider_sync_status or {}
        all_errors = []

        active_languages = Language.objects.filter(
            is_active=True, is_audio_supported=True
        )
        for lang in active_languages:
            cf_vid = episode.get_language_video_id(lang.code, "cloudflare")
            bunny_vid = episode.get_language_video_id(lang.code, "bunny")
            if not cf_vid and not bunny_vid:
                continue

            existing = sync_status.get(lang.code, {})
            needs_cf = cf_vid and not existing.get("cloudflare")
            needs_bunny = bunny_vid and not existing.get("bunny")

            if not needs_cf and not needs_bunny:
                continue

            cf_ok, bunny_ok, errors = _upload_caption_to_providers(
                episode, lang.code, subtitle_lang_code, vtt_content
            )
            sync_status[lang.code] = {
                "cloudflare": existing.get("cloudflare") or cf_ok,
                "bunny": existing.get("bunny") or bunny_ok,
            }
            all_errors.extend(errors)

        subtitle.provider_sync_status = sync_status
        subtitle.cloudflare_uploaded = any(
            s.get("cloudflare") for s in sync_status.values()
        )
        subtitle.bunny_uploaded = any(s.get("bunny") for s in sync_status.values())
        subtitle.save()

        return JsonResponse(
            {
                "success": True,
                "sync_status": sync_status,
                "errors": all_errors,
            }
        )
    except Exception as e:
        logger.error(f"Error resyncing subtitle: {e}", exc_info=True)
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def resync_track_subtitle(request, track_id, subtitle_lang_code):
    """Re-sync an audio-specific subtitle from Azure backup to failed providers."""
    try:
        parts = track_id.split("_")
        audio_lang_code = parts[-1]
        episode_id = "_".join(parts[:-1])

        episode = get_object_or_404(Episode, id=episode_id)
        audio_language = get_object_or_404(Language, code=audio_lang_code)

        subtitle = get_object_or_404(
            EpisodeSubtitle,
            episode=episode,
            audio_language=audio_language,
            subtitle_language_code=subtitle_lang_code,
        )

        if not subtitle.vtt_backup:
            return JsonResponse(
                {"error": "No backup file available for resync"}, status=400
            )

        vtt_content = subtitle.vtt_backup.read().decode("utf-8")

        cf_ok, bunny_ok, errors = _upload_caption_to_providers(
            episode, audio_lang_code, subtitle_lang_code, vtt_content
        )

        subtitle.cloudflare_uploaded = subtitle.cloudflare_uploaded or cf_ok
        subtitle.bunny_uploaded = subtitle.bunny_uploaded or bunny_ok
        subtitle.save()

        return JsonResponse(
            {
                "success": True,
                "cloudflare_uploaded": subtitle.cloudflare_uploaded,
                "bunny_uploaded": subtitle.bunny_uploaded,
                "errors": errors,
            }
        )
    except Exception as e:
        logger.error(f"Error resyncing track subtitle: {e}", exc_info=True)
        return JsonResponse({"error": str(e)}, status=500)
