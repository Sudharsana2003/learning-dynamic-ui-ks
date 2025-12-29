"""
API views for episode video management in admin dashboard.
Supports dual-provider (Cloudflare + Bunny) uploads and multi-language tracks.
"""

import json
import logging
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods
from django.views.decorators.csrf import csrf_exempt
from django.shortcuts import get_object_or_404
from django.core.exceptions import ValidationError
from django.contrib.auth.decorators import login_required

from contents.models import Episode, VideoStreamingSettings
from contents.cloudflare_utils import CloudflareStreamClient
from contents.bunny_stream_utils import BunnyStreamClient
from language.models import Language
from admin_dashboard.permissions import requires_content_manager, requires_content_reader, requires_any_cms_role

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
        
        preferred_provider = data.get('preferred_provider')
        if preferred_provider not in ['default', 'cloudflare', 'bunny']:
            return JsonResponse({'error': 'Invalid provider'}, status=400)
        
        episode.preferred_provider = preferred_provider
        episode.save(update_fields=['preferred_provider'])
        
        return JsonResponse({
            'success': True,
            'preferred_provider': episode.preferred_provider,
            'active_provider': episode.primary_provider
        })
    except Exception as e:
        logger.error(f"Error updating provider: {e}")
        return JsonResponse({'error': str(e)}, status=500)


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
            file_size = data.get('file_size', 200 * 1024 * 1024)  # Default 200MB
            use_basic = data.get('use_basic', False)
        except json.JSONDecodeError:
            file_size = 200 * 1024 * 1024
            use_basic = False
        
        # Create Cloudflare client
        client = CloudflareStreamClient()
        
        if use_basic:
            # Basic direct upload for files <= 200 MB (faster, no chunk alignment issues)
            response = client.create_direct_upload()
            if not response.success:
                return JsonResponse({'error': response.error}, status=500)
            
            upload_url = response.data['uploadURL']
            video_id = response.data['uid']
        else:
            # TUS resumable upload for files > 200 MB
            response = client.create_tus_upload(file_size=file_size)
            if not response.success:
                return JsonResponse({'error': response.error}, status=500)
            
            upload_url = response.data['uploadURL']
            video_id = response.data['uid']
        
        # Save video ID immediately (status will be 'pending' until upload completes)
        episode.cloudflare_video_id = video_id
        episode.cloudflare_processing_status = 'pending'
        episode.save(update_fields=['cloudflare_video_id', 'cloudflare_processing_status'])
        
        return JsonResponse({
            'success': True,
            'upload_url': upload_url,
            'video_id': video_id
        })
            
    except Exception as e:
        logger.error(f"Cloudflare upload error: {e}")
        return JsonResponse({'error': str(e)}, status=500)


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
        parts = track_id.split('_')
        if len(parts) < 2:
            return JsonResponse({'error': 'Invalid track_id format'}, status=400)
        
        episode_id = '_'.join(parts[:-1])  # Handle UUIDs with underscores
        language_code = parts[-1]
        
        episode = get_object_or_404(Episode, id=episode_id)
        language = get_object_or_404(Language, code=language_code)
        
        # Parse request body
        try:
            body = json.loads(request.body) if request.body else {}
            file_size = body.get('file_size', 200 * 1024 * 1024)  # Default 200MB
            use_basic = body.get('use_basic', False)
        except json.JSONDecodeError:
            file_size = 200 * 1024 * 1024
            use_basic = False
        
        # Create Cloudflare client
        client = CloudflareStreamClient()
        
        if use_basic:
            # Basic direct upload for files <= 200 MB
            response = client.create_direct_upload()
            if not response.success:
                return JsonResponse({'error': response.error}, status=500)
            
            upload_url = response.data['uploadURL']
            video_id = response.data['uid']
            logger.info(f"Generated Cloudflare basic upload for language '{language.name}' (episode={episode_id}, lang={language_code}), video_id={video_id}")
        else:
            # TUS resumable upload for files > 200 MB
            response = client.create_tus_upload(file_size=file_size)
            if not response.success:
                return JsonResponse({'error': response.error}, status=500)
            
            upload_url = response.data['uploadURL']
            video_id = response.data['uid']
            logger.info(f"Generated Cloudflare TUS upload for language '{language.name}' (episode={episode_id}, lang={language_code}), video_id={video_id}")
        
        # Save video ID and set status to uploading using translation fields
        episode.set_language_video_id(language_code, video_id, 'cloudflare')
        episode.set_language_status(language_code, 'uploading', 'cloudflare')
        episode.save()
        
        return JsonResponse({
            'success': True,
            'upload_url': upload_url,
            'video_id': video_id
        })
            
    except Exception as e:
        logger.error(f"Cloudflare language video upload error: {e}")
        return JsonResponse({'error': str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def upload_cloudflare_url(request, episode_id):
    """Handle Cloudflare URL import"""
    try:
        import json
        data = json.loads(request.body)
        episode = get_object_or_404(Episode, id=episode_id)
        video_url = data.get('video_url')
        
        if not video_url:
            return JsonResponse({'error': 'No URL provided'}, status=400)
        
        client = CloudflareStreamClient()
        response = client.upload_from_url(video_url)
        
        if response.success:
            video_id = response.data['uid']
            episode.cloudflare_video_id = video_id
            episode.cloudflare_processing_status = 'processing'
            episode.save(update_fields=['cloudflare_video_id', 'cloudflare_processing_status'])
            
            return JsonResponse({
                'success': True,
                'video_id': video_id,
                'status': 'processing'
            })
        else:
            return JsonResponse({'error': response.error}, status=500)
            
    except Exception as e:
        logger.error(f"Cloudflare URL upload error: {e}")
        return JsonResponse({'error': str(e)}, status=500)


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
            return JsonResponse({
                'error': 'Bunny CDN is not configured. Please set BUNNY_API_KEY and BUNNY_STREAM_LIBRARY_ID in environment variables or Django settings.'
            }, status=500)
        
        # Create direct upload (similar to Cloudflare pattern)
        title = f"{episode.show.title} - Episode {episode.episode_number}"
        response = client.create_direct_upload(
            title=title,
            collection_id=""  # Use default collection
        )
        
        if not response.success:
            logger.error(f"Bunny upload failed for episode {episode_id}: {response.error}")
            return JsonResponse({'error': response.error}, status=500)
        
        video_id = response.data.get('guid')
        upload_url = response.data.get('uploadURL')
        access_key = response.data.get('accessKey')
        
        if not video_id or not upload_url or not access_key:
            logger.error(f"Missing required data in Bunny response: video_id={video_id}, upload_url={upload_url}, access_key={'present' if access_key else 'missing'}")
            return JsonResponse({'error': 'Invalid response from Bunny CDN'}, status=500)
        
        # Save video ID immediately (status will be 'pending' until upload completes)
        episode.bunny_video_id = video_id
        episode.bunny_processing_status = 'pending'
        episode.save(update_fields=['bunny_video_id', 'bunny_processing_status'])
        
        # Return upload configuration for client-side direct upload
        return JsonResponse({
            'success': True,
            'video_id': video_id,
            'upload_url': upload_url,
            'access_key': access_key
        })
            
    except Exception as e:
        logger.error(f"Bunny upload error: {e}", exc_info=True)
        return JsonResponse({'error': str(e)}, status=500)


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
        parts = track_id.split('_')
        if len(parts) < 2:
            return JsonResponse({'error': 'Invalid track_id format'}, status=400)
        
        episode_id = '_'.join(parts[:-1])  # Handle UUIDs with underscores
        language_code = parts[-1]
        
        episode = get_object_or_404(Episode, id=episode_id)
        language = get_object_or_404(Language, code=language_code)
        
        # Check if Bunny CDN is configured
        try:
            client = BunnyStreamClient()
        except ValueError as e:
            logger.error(f"Bunny CDN not configured: {e}")
            return JsonResponse({
                'error': 'Bunny CDN is not configured. Please set BUNNY_API_KEY and BUNNY_STREAM_LIBRARY_ID in environment variables or Django settings.'
            }, status=500)
        
        # Create direct upload for language-specific video
        title = f"{episode.show.title} - Episode {episode.episode_number} ({language.name})"
        response = client.create_direct_upload(
            title=title,
            collection_id=""  # Use default collection
        )
        
        if not response.success:
            logger.error(f"Bunny upload failed for track {track_id}: {response.error}")
            return JsonResponse({'error': response.error}, status=500)
        
        video_id = response.data.get('guid')
        upload_url = response.data.get('uploadURL')
        access_key = response.data.get('accessKey')
        
        if not video_id or not upload_url or not access_key:
            logger.error(f"Missing required data in Bunny response for track {track_id}")
            return JsonResponse({'error': 'Invalid response from Bunny CDN'}, status=500)
        
        # Save video ID and set status to uploading using translation fields
        episode.set_language_video_id(language_code, video_id, 'bunny')
        episode.set_language_status(language_code, 'uploading', 'bunny')
        episode.save()
        
        logger.info(f"Generated Bunny upload for language '{language.name}' (episode={episode_id}, lang={language_code}), video_id={video_id}")
        
        # Return upload configuration for client-side direct upload
        return JsonResponse({
            'success': True,
            'video_id': video_id,
            'upload_url': upload_url,
            'access_key': access_key
        })
            
    except Exception as e:
        logger.error(f"Bunny language video upload error: {e}", exc_info=True)
        return JsonResponse({'error': str(e)}, status=500)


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
        parts = track_id.split('_')
        if len(parts) < 2:
            return JsonResponse({'error': 'Invalid track_id format'}, status=400)
        
        episode_id = '_'.join(parts[:-1])
        language_code = parts[-1]
        
        episode = get_object_or_404(Episode, id=episode_id)
        
        provider = data.get('provider')
        video_id = data.get('video_id', '').strip()
        
        if provider == 'cloudflare':
            episode.set_language_video_id(language_code, video_id if video_id else None, 'cloudflare')
        elif provider == 'bunny':
            episode.set_language_video_id(language_code, video_id if video_id else None, 'bunny')
        else:
            return JsonResponse({'error': 'Invalid provider'}, status=400)
        
        episode.save()
        
        return JsonResponse({
            'success': True,
            'track_id': track_id,
            'provider': provider,
            'video_id': video_id
        })
            
    except Exception as e:
        logger.error(f"Error updating track video ID: {e}")
        return JsonResponse({'error': str(e)}, status=500)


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
                lang_video_id = episode.get_language_video_id(lang_code, 'cloudflare')
                if lang_video_id:
                    video_id_to_refresh = lang_video_id
                    language_code = lang_code
                    break
        
        if not video_id_to_refresh:
            return JsonResponse({'error': 'No Cloudflare video'}, status=400)
        
        client = CloudflareStreamClient()
        response = client.get_video_details(video_id_to_refresh)
        
        if response.success:
            video_data = response.data
            
            # Update status
            status_map = {
                'queued': 'processing',
                'inprogress': 'processing',
                'ready': 'ready',
                'error': 'failed'
            }
            
            # video_data['status'] is already the state string from _safe_get_status
            status = video_data.get('status', 'unknown')
            new_status = status_map.get(status, 'pending')
            
            # Update the appropriate status field
            if language_code:
                episode.set_language_status(language_code, new_status, 'cloudflare')
            else:
                episode.cloudflare_processing_status = new_status
            
            # Update duration if available
            duration = video_data.get('duration')
            if duration:
                episode.video_duration = duration
            
            episode.save()
            
            return JsonResponse({
                'success': True,
                'status': new_status,
                'duration': episode.video_duration,
                'language_code': language_code
            })
        else:
            return JsonResponse({'error': response.error}, status=500)
            
    except Exception as e:
        logger.error(f"Error refreshing Cloudflare status: {e}")
        return JsonResponse({'error': str(e)}, status=500)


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
                lang_video_id = episode.get_language_video_id(lang_code, 'bunny')
                if lang_video_id:
                    video_id_to_refresh = lang_video_id
                    language_code = lang_code
                    break
        
        if not video_id_to_refresh:
            return JsonResponse({'error': 'No Bunny video'}, status=400)
        
        client = BunnyStreamClient()
        response = client.get_video_details(video_id_to_refresh)
        
        if response.success:
            video_data = response.data
            
            # Extract status - Bunny returns status.state (mapped to internal format)
            # Possible values: 'pending', 'processing', 'ready', 'failed'
            status_obj = video_data.get('status', {})
            if isinstance(status_obj, dict):
                # Status already mapped to internal format by BunnyStreamClient
                bunny_status = status_obj.get('state', 'pending')
            else:
                # Fallback if status is raw integer (shouldn't happen with current implementation)
                status_map = {
                    0: 'failed',
                    1: 'pending',
                    2: 'processing',
                    3: 'processing',
                    4: 'ready',
                    5: 'ready'
                }
                bunny_status = status_map.get(status_obj, 'pending')
            
            # Update the appropriate status field
            if language_code:
                episode.set_language_status(language_code, bunny_status, 'bunny')
            else:
                episode.bunny_processing_status = bunny_status
            
            # Update duration if available
            duration = video_data.get('length') or video_data.get('duration')
            if duration:
                episode.video_duration = duration
            
            episode.save()
            
            return JsonResponse({
                'success': True,
                'status': bunny_status,
                'duration': episode.video_duration,
                'language_code': language_code
            })
        else:
            return JsonResponse({'error': response.error}, status=500)
            
    except Exception as e:
        logger.error(f"Error refreshing Bunny status: {e}")
        return JsonResponse({'error': str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def remove_cloudflare_video(request, episode_id):
    """Remove Cloudflare video from episode"""
    try:
        episode = get_object_or_404(Episode, id=episode_id)
        
        if not episode.cloudflare_video_id or episode.cloudflare_video_id == '':
            return JsonResponse({'error': 'No Cloudflare video to remove'}, status=400)
        
        # Clear Cloudflare video data - set to empty string and reset status to default
        episode.cloudflare_video_id = ''
        episode.cloudflare_processing_status = 'pending'
        episode.save(update_fields=['cloudflare_video_id', 'cloudflare_processing_status'])
        
        return JsonResponse({'success': True})
            
    except Exception as e:
        logger.error(f"Error removing Cloudflare video: {e}")
        return JsonResponse({'error': str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def remove_bunny_video(request, episode_id):
    """Remove Bunny CDN video from episode"""
    try:
        episode = get_object_or_404(Episode, id=episode_id)
        
        if not episode.bunny_video_id or episode.bunny_video_id == '':
            return JsonResponse({'error': 'No Bunny video to remove'}, status=400)
        
        # Clear Bunny video data - set to empty string and reset status to default
        episode.bunny_video_id = ''
        episode.bunny_processing_status = 'pending'
        episode.save(update_fields=['bunny_video_id', 'bunny_processing_status'])
        
        return JsonResponse({'success': True})
            
    except Exception as e:
        logger.error(f"Error removing Bunny video: {e}")
        return JsonResponse({'error': str(e)}, status=500)


@login_required
@requires_any_cms_role
@require_http_methods(["GET"])
def get_cloudflare_preview_url(request, episode_id):
    """Generate signed preview URL for Cloudflare video"""
    try:
        from contents.stream_key_manager import create_signed_token
        
        # Check if video_id is provided as query parameter (for track videos)
        video_id = request.GET.get('video_id')
        
        if not video_id:
            # Get video ID from episode
            episode = get_object_or_404(Episode, id=episode_id)
            
            if not episode.cloudflare_video_id or episode.cloudflare_video_id == '':
                return JsonResponse({'error': 'No Cloudflare video available'}, status=400)
            
            video_id = episode.cloudflare_video_id
        
        # Generate signed token for secure preview (30 minute expiry)
        token = create_signed_token(video_id, expires_in=1800, downloadable=False)
        
        # Use iframe embed URL with signed token
        preview_url = f"https://iframe.cloudflarestream.com/{token}"
        
        return JsonResponse({
            'success': True,
            'preview_url': preview_url,
            'video_id': video_id
        })
            
    except Exception as e:
        logger.error(f"Error generating Cloudflare preview URL: {e}")
        return JsonResponse({'error': str(e)}, status=500)


@login_required
@requires_any_cms_role
@require_http_methods(["GET"])
def get_bunny_preview_url(request, episode_id):
    """Generate preview URL for Bunny CDN video"""
    try:
        from core.bunny_settings import BunnyConfig
        
        # Check if video_id is provided as query parameter (for track videos)
        video_id = request.GET.get('video_id')
        
        episode = get_object_or_404(Episode, id=episode_id)
        
        if not video_id:
            if not episode.bunny_video_id or episode.bunny_video_id == '':
                return JsonResponse({'error': 'No Bunny video available'}, status=400)
            video_id = episode.bunny_video_id
        
        # Get Bunny CDN configuration
        config = BunnyConfig()
        
        # For Bunny Stream, try the direct iframe embed URL instead of HLS
        # This bypasses token authentication issues with m3u8 files
        iframe_url = f"https://iframe.mediadelivery.net/embed/{config.stream_library_id}/{video_id}"
        
        logger.info(f"Generated Bunny iframe preview URL for episode {episode_id}, video {video_id}")
        
        return JsonResponse({
            'success': True,
            'preview_url': iframe_url,
            'video_id': video_id,
            'library_id': config.stream_library_id,
            'note': 'Bunny Stream iframe embed URL - bypasses token authentication. If this also fails, enable "Allow Direct Play" in your Bunny Stream library settings.',
            'alternative_hls': f"https://{config.pull_zone_hostname}/{video_id}/playlist.m3u8"
        })
            
    except Exception as e:
        logger.error(f"Error generating Bunny preview URL: {e}")
        return JsonResponse({'error': str(e)}, status=500)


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
        parts = track_id.split('_')
        if len(parts) < 2:
            return JsonResponse({'error': 'Invalid track_id format'}, status=400)
        
        episode_id = '_'.join(parts[:-1])
        language_code = parts[-1]
        
        episode = get_object_or_404(Episode, id=episode_id)
        
        # Refresh status from provider(s) where video exists
        updated = False
        checked_providers = []
        
        cloudflare_video_id = episode.get_language_video_id(language_code, 'cloudflare')
        bunny_video_id = episode.get_language_video_id(language_code, 'bunny')
        
        if cloudflare_video_id:
            cf_updated = episode.refresh_language_status(language_code, 'cloudflare')
            updated = updated or cf_updated
            checked_providers.append('cloudflare')
        
        if bunny_video_id:
            bunny_updated = episode.refresh_language_status(language_code, 'bunny')
            updated = updated or bunny_updated
            checked_providers.append('bunny')
        
        providers_checked = ', '.join(checked_providers) if checked_providers else 'none'
        
        # Get current statuses
        cloudflare_status = episode.get_language_status(language_code, 'cloudflare')
        bunny_status = episode.get_language_status(language_code, 'bunny')
        
        # Determine current status based on primary provider
        if episode.primary_provider == 'bunny' and bunny_video_id:
            current_status = bunny_status
        elif cloudflare_video_id:
            current_status = cloudflare_status
        else:
            current_status = bunny_status if bunny_video_id else cloudflare_status
        
        return JsonResponse({
            'success': True,
            'updated': updated,
            'status': current_status,  # For backward compatibility
            'current_status': current_status,
            'cloudflare_status': cloudflare_status,
            'bunny_status': bunny_status,
            'primary_provider': episode.primary_provider,
            'checked_providers': providers_checked,
            'message': f'Status refreshed from {providers_checked}' if updated else f'Status unchanged (checked: {providers_checked})'
        })
            
    except Exception as e:
        logger.error(f"Error refreshing language version status: {e}")
        return JsonResponse({'error': str(e)}, status=500)
