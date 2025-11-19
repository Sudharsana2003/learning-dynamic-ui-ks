"""
API views for episode video management in admin dashboard.
Supports dual-provider (Cloudflare + Bunny) uploads and multi-language tracks.
"""

import logging
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods
from django.views.decorators.csrf import csrf_exempt
from django.shortcuts import get_object_or_404
from django.core.exceptions import ValidationError
from django.contrib.auth.decorators import login_required

from contents.models import Episode, EpisodeAudioTrack, VideoStreamingSettings
from contents.cloudflare_utils import CloudflareStreamClient
from contents.bunny_stream_utils import BunnyStreamClient
from language.models import Language
from admin_dashboard.permissions import requires_content_manager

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
    Generate Cloudflare direct upload URL for client-side upload.
    
    **DEPRECATED for language-specific videos**: This endpoint updates Episode's main video ID.
    For language-specific videos, use upload_cloudflare_language_video() instead.
    """
    try:
        episode = get_object_or_404(Episode, id=episode_id)
        
        # Create Cloudflare client
        client = CloudflareStreamClient()
        
        # Generate upload URL for client-side upload
        # Keep require_signed_urls=True for security (default)
        response = client.create_direct_upload()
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
    Generate Cloudflare direct upload URL for language-specific video.
    Updates EpisodeAudioTrack.cloudflare_video_id (not Episode's main video ID).
    """
    try:
        track = get_object_or_404(EpisodeAudioTrack, id=track_id)
        
        # Create Cloudflare client
        client = CloudflareStreamClient()
        
        # Generate upload URL for client-side upload
        response = client.create_direct_upload()
        if not response.success:
            return JsonResponse({'error': response.error}, status=500)
        
        upload_url = response.data['uploadURL']
        video_id = response.data['uid']
        
        # Save video ID to AUDIO TRACK (not Episode)
        track.cloudflare_video_id = video_id
        track.processing_status = 'pending'
        track.save(update_fields=['cloudflare_video_id', 'processing_status'])
        
        logger.info(f"Generated Cloudflare upload for language '{track.language.name}' (track_id={track_id}), video_id={video_id}")
        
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
    Updates EpisodeAudioTrack.bunny_video_id (not Episode's main video ID).
    """
    try:
        track = get_object_or_404(EpisodeAudioTrack, id=track_id)
        
        # Check if Bunny CDN is configured
        try:
            client = BunnyStreamClient()
        except ValueError as e:
            logger.error(f"Bunny CDN not configured: {e}")
            return JsonResponse({
                'error': 'Bunny CDN is not configured. Please set BUNNY_API_KEY and BUNNY_STREAM_LIBRARY_ID in environment variables or Django settings.'
            }, status=500)
        
        # Create direct upload for language-specific video
        title = f"{track.episode.show.title} - Episode {track.episode.episode_number} ({track.language.name})"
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
        
        # Save video ID to AUDIO TRACK (not Episode)
        track.bunny_video_id = video_id
        track.processing_status = 'pending'
        track.save(update_fields=['bunny_video_id', 'processing_status'])
        
        logger.info(f"Generated Bunny upload for language '{track.language.name}' (track_id={track_id}), video_id={video_id}")
        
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
    """
    try:
        import json
        data = json.loads(request.body)
        track = get_object_or_404(EpisodeAudioTrack, id=track_id)
        
        provider = data.get('provider')
        video_id = data.get('video_id', '').strip()
        
        if provider == 'cloudflare':
            track.cloudflare_video_id = video_id if video_id else None
        elif provider == 'bunny':
            track.bunny_video_id = video_id if video_id else None
        else:
            return JsonResponse({'error': 'Invalid provider'}, status=400)
        
        track.save()
        
        return JsonResponse({
            'success': True,
            'track_id': track.id,
            'provider': provider,
            'video_id': video_id
        })
            
    except Exception as e:
        logger.error(f"Error updating track video ID: {e}")
        return JsonResponse({'error': str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def add_episode_language(request, episode_id):
    """Add a new language track to episode"""
    try:
        import json
        data = json.loads(request.body)
        episode = get_object_or_404(Episode, id=episode_id)
        
        language_id = data.get('language_id')
        is_default = data.get('is_default', False)
        
        language = get_object_or_404(Language, id=language_id)
        
        # Check if track already exists
        if episode.audio_tracks.filter(language=language).exists():
            return JsonResponse({
                'error': 'Language track already exists for this episode'
            }, status=400)
        
        # If setting as default, unset other defaults
        if is_default:
            episode.audio_tracks.update(is_default=False)
        
        # Create track
        track = EpisodeAudioTrack.objects.create(
            episode=episode,
            language=language,
            is_default=is_default,
            processing_status='ready'  # No video yet
        )
        
        return JsonResponse({
            'success': True,
            'track_id': track.id,
            'language': language.name,
            'is_default': is_default
        })
            
    except Exception as e:
        logger.error(f"Error adding language: {e}")
        return JsonResponse({'error': str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["POST"])
def remove_episode_language(request, track_id):
    """Remove a language track from episode"""
    try:
        track = get_object_or_404(EpisodeAudioTrack, id=track_id)
        track.delete()
        
        return JsonResponse({'success': True})
            
    except Exception as e:
        logger.error(f"Error removing language: {e}")
        return JsonResponse({'error': str(e)}, status=500)


@login_required
@requires_content_manager
@require_http_methods(["GET"])
def refresh_cloudflare_status(request, episode_id):
    """Refresh Cloudflare video processing status"""
    try:
        episode = get_object_or_404(Episode, id=episode_id)
        
        if not episode.cloudflare_video_id:
            return JsonResponse({'error': 'No Cloudflare video'}, status=400)
        
        client = CloudflareStreamClient()
        response = client.get_video_details(episode.cloudflare_video_id)
        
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
            episode.cloudflare_processing_status = status_map.get(status, 'pending')
            
            # Update duration if available
            duration = video_data.get('duration')
            if duration:
                episode.video_duration = duration
            
            episode.save()
            
            return JsonResponse({
                'success': True,
                'status': episode.cloudflare_processing_status,
                'duration': episode.video_duration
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
        
        if not episode.bunny_video_id:
            return JsonResponse({'error': 'No Bunny video'}, status=400)
        
        client = BunnyStreamClient()
        response = client.get_video_details(episode.bunny_video_id)
        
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
            
            episode.bunny_processing_status = bunny_status
            
            # Update duration if available
            duration = video_data.get('length') or video_data.get('duration')
            if duration:
                episode.video_duration = duration
            
            episode.save()
            
            return JsonResponse({
                'success': True,
                'status': episode.bunny_processing_status,
                'duration': episode.video_duration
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
@requires_content_manager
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
@requires_content_manager
@require_http_methods(["GET"])
def get_bunny_preview_url(request, episode_id):
    """Generate preview URL for Bunny CDN video"""
    try:
        from core.bunny_settings import BunnyConfig
        
        episode = get_object_or_404(Episode, id=episode_id)
        
        if not episode.bunny_video_id or episode.bunny_video_id == '':
            return JsonResponse({'error': 'No Bunny video available'}, status=400)
        
        # Get Bunny CDN configuration
        config = BunnyConfig()
        
        # For Bunny Stream, try the direct iframe embed URL instead of HLS
        # This bypasses token authentication issues with m3u8 files
        iframe_url = f"https://iframe.mediadelivery.net/embed/{config.stream_library_id}/{episode.bunny_video_id}"
        
        logger.info(f"Generated Bunny iframe preview URL for episode {episode_id}, video {episode.bunny_video_id}")
        
        return JsonResponse({
            'success': True,
            'preview_url': iframe_url,
            'video_id': episode.bunny_video_id,
            'note': 'Bunny Stream iframe embed URL - bypasses token authentication. If this also fails, enable "Allow Direct Play" in your Bunny Stream library settings.',
            'alternative_hls': f"https://{config.pull_zone_hostname}/{episode.bunny_video_id}/playlist.m3u8"
        })
            
    except Exception as e:
        logger.error(f"Error generating Bunny preview URL: {e}")
        return JsonResponse({'error': str(e)}, status=500)
