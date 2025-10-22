from django.shortcuts import render, redirect, get_object_or_404
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.decorators import login_required, user_passes_test
from django.contrib import messages
from django.http import JsonResponse, Http404
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from django.core.paginator import Paginator
from django.db import transaction
from django.urls import reverse
from django.utils import timezone
import json
import logging

from contents.models import Show, Episode, Genre, EpisodeAudioTrack
from language.models import Language
from user_management.models import CustomUser
from contents.cloudflare_utils import CloudflareStreamClient
from analytics.services import AnalyticsService
from analytics.models import AnalyticsEvent
import os

logger = logging.getLogger(__name__)

# Permission decorators


def is_admin_or_content_manager(user):
    """Check if user has admin or content management permissions"""
    return user.is_superuser or user.groups.filter(name__in=['Admin', 'ContentManager']).exists()


def is_read_only_or_above(user):
    """Check if user has at least read-only permissions"""
    return user.is_superuser or user.groups.filter(name__in=['Admin', 'ContentManager', 'ReadOnly']).exists()


# Authentication Views

def dashboard_login(request):
    """
    Custom login view for admin dashboard only.
    Does NOT grant access to Django admin (/admin/).
    """
    # Redirect if already logged in and has permissions
    if request.user.is_authenticated and is_read_only_or_above(request.user):
        return redirect('admin_dashboard:dashboard_home')

    if request.method == 'POST':
        username = request.POST.get('username')
        password = request.POST.get('password')
        remember_me = request.POST.get('remember_me')

        # Authenticate user
        user = authenticate(request, username=username, password=password)

        if user is not None:
            # Check if user has dashboard permissions
            if is_read_only_or_above(user):
                login(request, user)

                # Set session expiry based on remember_me
                if not remember_me:
                    # Session expires when browser closes
                    request.session.set_expiry(0)
                else:
                    # Session expires in 30 days
                    request.session.set_expiry(2592000)  # 30 days in seconds

                messages.success(
                    request, f'Welcome back, {user.get_full_name() or user.username}!')

                # Redirect to next URL or dashboard home
                next_url = request.POST.get('next') or request.GET.get('next')
                if next_url and next_url.startswith('/dashboard/'):
                    return redirect(next_url)
                return redirect('admin_dashboard:dashboard_home')
            else:
                messages.error(
                    request, 'You do not have permission to access the dashboard.')
        else:
            messages.error(request, 'Invalid username or password.')

    # Get next URL for redirect after login
    next_url = request.GET.get('next', '')

    return render(request, 'admin_dashboard/login.html', {
        'next': next_url
    })


def dashboard_logout(request):
    """Logout from admin dashboard"""
    username = request.user.get_full_name(
    ) or request.user.username if request.user.is_authenticated else None
    logout(request)

    if username:
        messages.success(
            request, f'You have been logged out successfully. Goodbye, {username}!')
    else:
        messages.success(request, 'You have been logged out successfully.')

    return redirect('admin_dashboard:dashboard_login')

# Dashboard Views


@login_required
@user_passes_test(is_read_only_or_above)
def dashboard_home(request):
    """Main admin dashboard home page"""
    # Get statistics
    total_shows = Show.objects.count()
    total_episodes = Episode.objects.count()
    active_episodes = Episode.objects.filter(is_active=True).count()
    processing_episodes = Episode.objects.filter(
        processing_status__in=['pending', 'uploading', 'processing']).count()

    # Recent episodes
    recent_episodes = Episode.objects.select_related('show').order_by('-created_at')[:5]

    # Language statistics
    languages = Language.objects.all()

    # Analytics data
    analytics_metrics = AnalyticsService.get_dashboard_metrics(days=30)

    # Real-time stats
    from django.utils import timezone
    from datetime import timedelta

    today_events = AnalyticsEvent.objects.filter(
        timestamp__date=timezone.now().date()
    ).count()

    online_users = AnalyticsEvent.objects.filter(
        timestamp__gte=timezone.now() - timedelta(minutes=30)
    ).values('user').distinct().count()

    context = {
        'total_shows': total_shows,
        'total_episodes': total_episodes,
        'active_episodes': active_episodes,
        'processing_episodes': processing_episodes,
        'recent_episodes': recent_episodes,
        'languages': languages,
        'user_role': get_user_role(request.user),
        'analytics_metrics': analytics_metrics,
        'today_events': today_events,
        'online_users': online_users,
    }
    return render(request, 'admin_dashboard/dashboard.html', context)

# Content Management Views


@login_required
@user_passes_test(is_read_only_or_above)
def show_list(request):
    """List all shows with search and filtering"""
    shows = Show.objects.all().select_related('genre')

    # Search functionality
    search_query = request.GET.get('search')
    if search_query:
        shows = shows.filter(title__icontains=search_query)

    # Genre filter
    genre_filter = request.GET.get('genre')
    if genre_filter:
        shows = shows.filter(genre_id=genre_filter)

    # Pagination
    paginator = Paginator(shows, 20)
    page_number = request.GET.get('page')
    shows = paginator.get_page(page_number)

    genres = Genre.objects.all()

    context = {
        'shows': shows,
        'genres': genres,
        'search_query': search_query,
        'genre_filter': genre_filter,
        'user_role': get_user_role(request.user),
    }
    return render(request, 'admin_dashboard/show_list.html', context)


@login_required
@user_passes_test(is_admin_or_content_manager)
def show_create(request):
    """Create new show with multi-language support"""
    if request.method == 'POST':
        try:
            with transaction.atomic():
                show = Show.objects.create(
                    # English (required)
                    title=request.POST.get('title'),
                    description=request.POST.get('description', ''),

                    # Tamil translations
                    title_ta=request.POST.get('title_ta', ''),
                    description_ta=request.POST.get('description_ta', ''),

                    # Telugu translations
                    title_te=request.POST.get('title_te', ''),
                    description_te=request.POST.get('description_te', ''),

                    # Kannada translations
                    title_kn=request.POST.get('title_kn', ''),
                    description_kn=request.POST.get('description_kn', ''),

                    # Malayalam translations
                    title_ml=request.POST.get('title_ml', ''),
                    description_ml=request.POST.get('description_ml', ''),

                    # Other fields
                    genre_id=request.POST.get(
                        'genre') if request.POST.get('genre') else None,
                    thumbnail=request.POST.get('thumbnail', ''),
                    tags=request.POST.get('tags', ''),
                    trailer_url=request.POST.get('trailer_url', ''),
                    is_coming_soon=request.POST.get('is_coming_soon') == 'on'
                )

                # Count how many languages have translations
                translation_count = sum([
                    bool(show.title_ta or show.description_ta),
                    bool(show.title_te or show.description_te),
                    bool(show.title_kn or show.description_kn),
                    bool(show.title_ml or show.description_ml),
                ])

                if translation_count > 0:
                    messages.success(
                        request,
                        f'Show "{show.title}" created with {translation_count + 1} language(s)!'
                    )
                else:
                    messages.success(
                        request, f'Show "{show.title}" created successfully!')
                    messages.info(request, 'Tip: Add translations by editing the show.')

                return redirect('admin_dashboard:show_detail', show_id=show.id)
        except Exception as e:
            messages.error(request, f'Error creating show: {str(e)}')

    genres = Genre.objects.all()
    from django.conf import settings
    languages = settings.LANGUAGES

    context = {
        'genres': genres,
        'languages': languages,
        'user_role': get_user_role(request.user),
        'mode': 'create',
    }
    return render(request, 'admin_dashboard/show_form.html', context)


@login_required
@user_passes_test(is_admin_or_content_manager)
def show_edit(request, show_id):
    """Edit existing show with multi-language support"""
    show = get_object_or_404(Show, id=show_id)

    if request.method == 'POST':
        try:
            with transaction.atomic():
                # English (required)
                show.title = request.POST.get('title')
                show.description = request.POST.get('description', '')

                # Tamil translations
                show.title_ta = request.POST.get('title_ta', '')
                show.description_ta = request.POST.get('description_ta', '')

                # Telugu translations
                show.title_te = request.POST.get('title_te', '')
                show.description_te = request.POST.get('description_te', '')

                # Kannada translations
                show.title_kn = request.POST.get('title_kn', '')
                show.description_kn = request.POST.get('description_kn', '')

                # Malayalam translations
                show.title_ml = request.POST.get('title_ml', '')
                show.description_ml = request.POST.get('description_ml', '')

                # Other fields
                genre_id = request.POST.get('genre')
                show.genre_id = int(genre_id) if genre_id else None
                show.thumbnail = request.POST.get('thumbnail', '')
                show.tags = request.POST.get('tags', '')
                show.trailer_url = request.POST.get('trailer_url', '')
                show.is_coming_soon = request.POST.get('is_coming_soon') == 'on'

                show.save()

                messages.success(request, f'Show "{show.title}" updated successfully!')
                return redirect('admin_dashboard:show_detail', show_id=show.id)
        except Exception as e:
            messages.error(request, f'Error updating show: {str(e)}')

    genres = Genre.objects.all()
    from django.conf import settings
    languages = settings.LANGUAGES

    context = {
        'show': show,
        'genres': genres,
        'languages': languages,
        'user_role': get_user_role(request.user),
        'mode': 'edit',
    }
    return render(request, 'admin_dashboard/show_form.html', context)


@login_required
@user_passes_test(is_read_only_or_above)
def show_detail(request, show_id):
    """Show detail page with episodes"""
    show = get_object_or_404(Show, id=show_id)
    episodes = show.episodes.all().order_by('episode_number')

    # Pagination for episodes
    paginator = Paginator(episodes, 20)
    page_number = request.GET.get('page')
    episodes = paginator.get_page(page_number)

    context = {
        'show': show,
        'episodes': episodes,
        'user_role': get_user_role(request.user),
    }
    return render(request, 'admin_dashboard/show_detail.html', context)


@login_required
@user_passes_test(is_admin_or_content_manager)
def episode_create(request, show_id):
    """Create new episode for a show with multi-language support"""
    show = get_object_or_404(Show, id=show_id)

    if request.method == 'POST':
        try:
            with transaction.atomic():
                # Get next episode number
                last_episode = show.episodes.order_by('episode_number').last()
                next_number = (last_episode.episode_number + 1) if last_episode else 1

                episode = Episode.objects.create(
                    show=show,
                    # English (required)
                    title=request.POST.get('title'),

                    # Tamil translation
                    title_ta=request.POST.get('title_ta', ''),

                    # Telugu translation
                    title_te=request.POST.get('title_te', ''),

                    # Kannada translation
                    title_kn=request.POST.get('title_kn', ''),

                    # Malayalam translation
                    title_ml=request.POST.get('title_ml', ''),

                    # Other fields
                    episode_number=request.POST.get('episode_number', next_number),
                    coin_cost=int(request.POST.get('coin_cost', 0)),
                    unlock_time=request.POST.get(
                        'unlock_time') if request.POST.get('unlock_time') else None,
                    is_active=request.POST.get('is_active') == 'on'
                )

                # Count translations
                translation_count = sum([
                    bool(episode.title_ta),
                    bool(episode.title_te),
                    bool(episode.title_kn),
                    bool(episode.title_ml),
                ])

                if translation_count > 0:
                    messages.success(
                        request,
                        f'Episode "{episode.title}" created with {translation_count + 1} language(s)!'
                    )
                else:
                    messages.success(
                        request, f'Episode "{episode.title}" created successfully!')

                return redirect('admin_dashboard:episode_detail', episode_id=episode.id)
        except Exception as e:
            messages.error(request, f'Error creating episode: {str(e)}')

    # Get next episode number for default
    last_episode = show.episodes.order_by('episode_number').last()
    next_number = (last_episode.episode_number + 1) if last_episode else 1

    from django.conf import settings
    languages = settings.LANGUAGES

    context = {
        'show': show,
        'next_episode_number': next_number,
        'languages': languages,
        'user_role': get_user_role(request.user),
        'mode': 'create',
    }
    return render(request, 'admin_dashboard/episode_form.html', context)


@login_required
@user_passes_test(is_admin_or_content_manager)
def episode_edit(request, episode_id):
    """Edit existing episode with multi-language support"""
    episode = get_object_or_404(Episode, id=episode_id)
    show = episode.show

    if request.method == 'POST':
        try:
            with transaction.atomic():
                # English (required)
                episode.title = request.POST.get('title')

                # Tamil translation
                episode.title_ta = request.POST.get('title_ta', '')

                # Telugu translation
                episode.title_te = request.POST.get('title_te', '')

                # Kannada translation
                episode.title_kn = request.POST.get('title_kn', '')

                # Malayalam translation
                episode.title_ml = request.POST.get('title_ml', '')

                # Other fields
                episode.episode_number = request.POST.get('episode_number')
                episode.coin_cost = int(request.POST.get('coin_cost', 0))
                unlock_time = request.POST.get('unlock_time')
                episode.unlock_time = unlock_time if unlock_time else None
                episode.is_active = request.POST.get('is_active') == 'on'

                episode.save()

                messages.success(
                    request, f'Episode "{episode.title}" updated successfully!')
                return redirect('admin_dashboard:episode_detail', episode_id=episode.id)
        except Exception as e:
            messages.error(request, f'Error updating episode: {str(e)}')

    from django.conf import settings
    languages = settings.LANGUAGES

    context = {
        'episode': episode,
        'show': show,
        'languages': languages,
        'user_role': get_user_role(request.user),
        'mode': 'edit',
    }
    return render(request, 'admin_dashboard/episode_form.html', context)


@login_required
@user_passes_test(is_read_only_or_above)
def episode_detail(request, episode_id):
    """Episode detail page with video upload and audio tracks"""
    episode = get_object_or_404(Episode, id=episode_id)
    audio_tracks = episode.audio_tracks.all().select_related('language')
    languages = Language.objects.all()

    context = {
        'episode': episode,
        'audio_tracks': audio_tracks,
        'languages': languages,
        'user_role': get_user_role(request.user),
    }
    return render(request, 'admin_dashboard/episode_detail.html', context)

# Video Upload Views


@login_required
@user_passes_test(is_admin_or_content_manager)
@csrf_exempt
@require_http_methods(["POST"])
def generate_upload_url(request, episode_id):
    """Generate Cloudflare upload URL for episode video"""
    episode = get_object_or_404(Episode, id=episode_id)

    try:
        result = episode.generate_upload_url()
        if result['success']:
            return JsonResponse({
                'success': True,
                'video_id': result['video_id'],
                'upload_url': result['upload_url'],
                'message': result['message']
            })
        else:
            return JsonResponse({
                'success': False,
                'error': result['error']
            }, status=400)
    except Exception as e:
        logger.error(f"Error generating upload URL for episode {episode_id}: {str(e)}")
        return JsonResponse({
            'success': False,
            'error': 'Failed to generate upload URL'
        }, status=500)


@login_required
@user_passes_test(is_read_only_or_above)
@csrf_exempt
@require_http_methods(["POST"])
def generate_preview_url(request, episode_id):
    """Generate preview URL for admin video playback"""
    episode = get_object_or_404(Episode, id=episode_id)

    if not episode.cloudflare_video_id or episode.processing_status != 'ready':
        return JsonResponse({
            'success': False,
            'error': 'Video not ready for preview',
            'status': episode.processing_status
        }, status=400)

    try:
        from contents.cloudflare_utils import create_authenticated_stream_url

        # Generate signed URL for preview (shorter expiry - 30 minutes)
        preview_url = create_authenticated_stream_url(
            episode=episode,
            expires_in=1800,     # 30 minutes
            quality='auto'
        )

        if preview_url:
            # Also get thumbnail URL if available
            thumbnail_url = f"https://videodelivery.net/{episode.cloudflare_video_id}/thumbnails/thumbnail.jpg"

            # Get available audio tracks for proper switching
            # Include all audio tracks for admin preview, not just active ones
            audio_tracks = []
            episode_audio_tracks = episode.audio_tracks.all().order_by('-is_default', 'language__name')

            logger.info(
                f"Found {episode_audio_tracks.count()} audio tracks for episode {episode_id}")

            for track in episode_audio_tracks:
                track_data = {
                    'language_code': track.language.code,
                    'language_name': track.language.name,
                    'cloudflare_track_id': track.cloudflare_track_id,
                    'cloudflare_label': track.cloudflare_label,
                    'is_default': track.is_default,
                    'is_active': track.is_active,
                    'processing_status': getattr(track, 'processing_status', None)
                }
                audio_tracks.append(track_data)
                logger.info(f"Audio track: {track.language.name} ({track.language.code}) - "
                            f"CF_ID: {track.cloudflare_track_id}, Default: {track.is_default}, "
                            f"Active: {track.is_active}")

            if not audio_tracks:
                logger.warning(f"No audio tracks found for episode {episode_id}")
            elif len(audio_tracks) == 1:
                logger.info(
                    f"Single audio track found for episode {episode_id}: {audio_tracks[0]['language_name']}")
            else:
                logger.info(
                    f"Multiple audio tracks found for episode {episode_id}: {[t['language_name'] for t in audio_tracks]}")

            return JsonResponse({
                'success': True,
                'preview_url': preview_url,
                'thumbnail_url': thumbnail_url,
                'video_id': episode.cloudflare_video_id,
                'duration': episode.video_duration or 0,
                'expires_in': 1800,
                'audio_tracks': audio_tracks
            })
        else:
            return JsonResponse({
                'success': False,
                'error': 'Failed to generate preview URL'
            }, status=500)

    except Exception as e:
        logger.error(f"Error generating preview URL for episode {episode_id}: {str(e)}")
        return JsonResponse({
            'success': False,
            'error': 'Failed to generate preview URL'
        }, status=500)


@login_required
@user_passes_test(is_read_only_or_above)
@require_http_methods(["POST"])
def refresh_video_status(request, episode_id):
    """Refresh video processing status from Cloudflare"""
    episode = get_object_or_404(Episode, id=episode_id)

    try:
        updated = episode.refresh_cloudflare_status()
        return JsonResponse({
            'success': True,
            'status': episode.processing_status,
            'updated': updated
        })
    except Exception as e:
        logger.error(f"Error refreshing status for episode {episode_id}: {str(e)}")
        return JsonResponse({
            'success': False,
            'error': 'Failed to refresh status'
        }, status=500)

# Audio Track Management


@login_required
@user_passes_test(is_admin_or_content_manager)
@csrf_exempt
@require_http_methods(["POST"])
def add_audio_track(request, episode_id):
    """Add audio track to episode"""
    episode = get_object_or_404(Episode, id=episode_id)

    try:
        # Enhanced logging for debugging 400 errors
        logger.info(f"Processing add_audio_track request for episode {episode_id}")
        logger.info(f"Request method: {request.method}")
        logger.info(f"Request content type: {request.content_type}")
        logger.info(f"Request POST data: {request.POST}")
        logger.info(f"Request FILES data: {list(request.FILES.keys())}")

        language_id = request.POST.get('language_id')
        is_default = request.POST.get('is_default') == 'true'
        audio_file = request.FILES.get('audio_file')

        logger.info(
            f"Parsed values - language_id: {language_id}, is_default: {is_default}, audio_file: {audio_file}")

        # Additional validation
        if audio_file:
            logger.info(
                f"Audio file details - name: {audio_file.name}, size: {audio_file.size}, content_type: {getattr(audio_file, 'content_type', 'unknown')}")

        if not language_id or not audio_file:
            logger.warning(
                f"Missing required fields - language_id: {language_id}, audio_file: {audio_file}")
            return JsonResponse({
                'success': False,
                'error': 'Language and audio file are required'
            }, status=400)

        language = get_object_or_404(Language, id=language_id)
        logger.info(f"Found language: {language.name} (ID: {language.id})")

        # Check if track already exists for this language
        existing_track = episode.audio_tracks.filter(language=language).first()
        if existing_track:
            logger.warning(
                f"Duplicate audio track detected for language {language.name} on episode {episode_id} - existing track ID: {existing_track.id}")
            return JsonResponse({
                'success': False,
                'error': f'Audio track for {language.name} already exists. Please remove the existing track first or choose a different language.',
                'existing_track_id': existing_track.id
            }, status=400)

        logger.info("Starting transaction for audio track creation")
        with transaction.atomic():
            # Clear existing default flags when setting this as default
            if is_default:
                logger.info(
                    f"Clearing existing default tracks for episode {episode_id}")
                episode.audio_tracks.update(is_default=False)

            # Create local audio track record (language model is source of truth for labeling)
            logger.info(
                f"Creating EpisodeAudioTrack: episode={episode_id}, language={language_id}, is_default={is_default}")
            try:
                audio_track = EpisodeAudioTrack.objects.create(
                    episode=episode,
                    language=language,
                    audio_file=audio_file,
                    is_default=is_default,
                    processing_status='uploading'
                )
                logger.info(
                    f"Successfully created audio track with ID: {audio_track.id}")
            except Exception as model_error:
                logger.error(f"Model creation failed: {str(model_error)}")
                return JsonResponse({
                    'success': False,
                    'error': f'Failed to create audio track: {str(model_error)}'
                }, status=400)

            # Upload to Cloudflare Stream if video exists
            if episode.cloudflare_video_id:
                try:
                    # Use the model method for cleaner code
                    logger.info(
                        f"Attempting to upload audio track {audio_track.id} to Cloudflare Stream")
                    audio_track.upload_to_cloudflare_stream()

                    return JsonResponse({
                        'success': True,
                        'track_id': audio_track.id,
                        'cloudflare_track_id': audio_track.cloudflare_track_id,
                        'message': f'Audio track for {language.name} uploaded to Cloudflare successfully'
                    })

                except Exception as cf_error:
                    logger.error(
                        f"Cloudflare upload failed for audio track {audio_track.id}: {str(cf_error)}")
                    return JsonResponse({
                        'success': False,
                        'error': f'Upload to Cloudflare failed: {str(cf_error)}'
                    }, status=500)
            else:
                # Just save locally if no video yet
                audio_track.processing_status = 'ready'
                audio_track.save(update_fields=['processing_status'])
                return JsonResponse({
                    'success': True,
                    'track_id': audio_track.id,
                    'message': f'Audio track for {language.name} added successfully (will upload to Cloudflare when video is ready)'
                })

    except Exception as e:
        logger.error(f"Error adding audio track to episode {episode_id}: {str(e)}")
        return JsonResponse({
            'success': False,
            'error': 'Failed to add audio track'
        }, status=500)

# Enhanced Audio Track Management


@login_required
@user_passes_test(is_admin_or_content_manager)
@csrf_exempt
@require_http_methods(["POST"])
def remove_audio_track(request, episode_id, track_id):
    """Remove audio track from episode and Cloudflare"""
    episode = get_object_or_404(Episode, id=episode_id)
    audio_track = get_object_or_404(EpisodeAudioTrack, id=track_id, episode=episode)

    try:
        # Delete from Cloudflare Stream if track exists there
        if audio_track.cloudflare_track_id and episode.cloudflare_video_id:
            try:
                audio_track.delete_from_cloudflare()
            except Exception as cf_error:
                logger.warning(f"Failed to delete from Cloudflare: {str(cf_error)}")

        # Delete local database record
        language_name = audio_track.language.name
        audio_track.delete()

        return JsonResponse({
            'success': True,
            'message': f'Audio track for {language_name} removed successfully'
        })

    except Exception as e:
        logger.error(f"Error removing audio track {track_id}: {str(e)}")
        return JsonResponse({
            'success': False,
            'error': 'Failed to remove audio track'
        }, status=500)


@login_required
@user_passes_test(is_admin_or_content_manager)
@csrf_exempt
@require_http_methods(["POST"])
def set_default_audio_track(request, episode_id, track_id):
    """Set audio track as default"""
    episode = get_object_or_404(Episode, id=episode_id)
    audio_track = get_object_or_404(EpisodeAudioTrack, id=track_id, episode=episode)

    try:
        with transaction.atomic():
            # Clear default status from all other tracks for this episode
            episode.audio_tracks.update(is_default=False)

            # Set this track as default
            audio_track.is_default = True
            audio_track.save(update_fields=['is_default'])

            # Update in Cloudflare if track exists
            if audio_track.cloudflare_track_id and episode.cloudflare_video_id:
                try:
                    client = CloudflareStreamClient()
                    edit_response = client.edit_audio_track(
                        video_id=episode.cloudflare_video_id,
                        audio_track_id=audio_track.cloudflare_track_id,
                        default=True,
                        label=audio_track.cloudflare_label
                    )
                    if not edit_response.success:
                        logger.warning(
                            f"Failed to update default in Cloudflare: {edit_response.error}")
                except Exception as cf_error:
                    logger.warning(
                        f"Failed to update default in Cloudflare: {str(cf_error)}")

        return JsonResponse({
            'success': True,
            'message': f'{audio_track.language.name} set as default audio track'
        })

    except Exception as e:
        logger.error(f"Error setting default audio track {track_id}: {str(e)}")
        return JsonResponse({
            'success': False,
            'error': 'Failed to set default audio track'
        }, status=500)


@login_required
@user_passes_test(is_read_only_or_above)
@require_http_methods(["POST"])
def refresh_audio_tracks(request, episode_id):
    """Refresh audio track status from Cloudflare"""
    episode = get_object_or_404(Episode, id=episode_id)

    if not episode.cloudflare_video_id:
        return JsonResponse({
            'success': False,
            'error': 'No video uploaded yet'
        }, status=400)

    try:
        client = CloudflareStreamClient()

        # Get audio tracks from Cloudflare
        tracks_response = client.get_video_audio_tracks(episode.cloudflare_video_id)

        if not tracks_response.success:
            return JsonResponse({
                'success': False,
                'error': f'Failed to fetch audio tracks: {tracks_response.error}'
            }, status=500)

        updated_tracks = []
        for cf_track in tracks_response.data:
            # Find matching local track
            local_track = episode.audio_tracks.filter(
                cloudflare_track_id=cf_track['uid']
            ).first()

            if local_track:
                # Update status and metadata
                old_status = local_track.processing_status
                local_track.processing_status = cf_track['status']
                local_track.cloudflare_label = cf_track['label'] or local_track.cloudflare_label
                local_track.is_default = cf_track['default']
                local_track.save(
                    update_fields=['processing_status', 'cloudflare_label', 'is_default'])

                if old_status != local_track.processing_status:
                    updated_tracks.append({
                        'id': local_track.id,
                        'language': local_track.language.name,
                        'status': local_track.processing_status
                    })

        return JsonResponse({
            'success': True,
            'updated_tracks': updated_tracks,
            'message': f'Refreshed {len(updated_tracks)} audio tracks'
        })

    except Exception as e:
        logger.error(
            f"Error refreshing audio tracks for episode {episode_id}: {str(e)}")
        return JsonResponse({
            'success': False,
            'error': 'Failed to refresh audio tracks'
        }, status=500)

# Utility Functions


def upload_audio_to_cloudflare(audio_track, video_id):
    """Upload audio track to Cloudflare Stream from Azure Storage

    Transfers an audio file from Azure Storage to Cloudflare Stream as an additional
    audio track for a video. Handles URL conversion and authentication automatically.
    """
    from contents.cloudflare_utils import CloudflareStreamClient

    try:
        if not audio_track.audio_file:
            logger.error(f"Audio track {audio_track.id} has no audio file")
            return {
                'success': False,
                'error': 'No audio file provided',
                'status': 'failed'
            }

        # Get signed URL for the uploaded audio file from Azure Storage
        audio_file_url = audio_track.audio_file.url

        # Convert relative URLs to absolute URLs for external access
        if audio_file_url.startswith('/'):
            from django.conf import settings
            media_url_base = getattr(settings, 'MEDIA_URL', '')
            if media_url_base.startswith('http'):
                audio_file_url = audio_file_url.lstrip('/')
                if not media_url_base.endswith('/'):
                    media_url_base += '/'
                audio_file_url = media_url_base + audio_file_url
            else:
                logger.error(
                    f"MEDIA_URL is not configured for external access: {media_url_base}")
                return {
                    'success': False,
                    'error': 'Media URL not configured for external access',
                    'status': 'failed'
                }

        logger.info(
            f"Using audio file URL for Cloudflare upload: {audio_file_url[:100]}...")

        # Upload audio track to Cloudflare Stream video using client
        logger.info(f"Uploading audio track to Cloudflare Stream video {video_id}...")
        cloudflare_client = CloudflareStreamClient()

        track_response = cloudflare_client.upload_audio_track_from_url(
            video_id=video_id,
            audio_url=audio_file_url,
            label=audio_track.cloudflare_label,
            default=audio_track.is_default
        )

        if not track_response.success:
            logger.error(
                f"Failed to upload audio track to Cloudflare: {track_response.error}")
            return {
                'success': False,
                'error': track_response.error,
                'status': 'failed'
            }

        # Return success with Cloudflare track info
        track_data = track_response.data
        logger.info(
            f"Audio track {audio_track.id} successfully uploaded to Cloudflare Stream: {track_data.get('uid')}")

        return {
            'success': True,
            'track_id': track_data.get('uid'),
            'status': 'ready'
        }

    except Exception as e:
        logger.error(f"Error uploading audio track {audio_track.id} to Cloudflare: {e}")
        return {
            'success': False,
            'error': str(e),
            'status': 'failed'
        }


def get_user_role(user):
    """Get user's role for template display"""
    if user.is_superuser:
        return 'Super Admin'
    elif user.groups.filter(name='Admin').exists():
        return 'Admin'
    elif user.groups.filter(name='ContentManager').exists():
        return 'Content Manager'
    elif user.groups.filter(name='ReadOnly').exists():
        return 'Read Only'
    else:
        return 'No Access'


# Webhook endpoints for Cloudflare notifications
@csrf_exempt
@require_http_methods(["POST"])
def video_upload_webhook(request, episode_id):
    """
    Webhook endpoint for Cloudflare Stream to notify when video processing is complete.
    This is optional - the UI polling is the primary status update mechanism.
    """
    try:
        episode = get_object_or_404(Episode, id=episode_id)

        # Parse webhook data from Cloudflare
        webhook_data = json.loads(request.body)

        # Log webhook for debugging
        logger.info(f"Received video webhook for episode {episode_id}: {webhook_data}")

        # Update episode status based on webhook
        if webhook_data.get('readyToStream'):
            episode.processing_status = 'ready'
            episode.save(update_fields=['processing_status'])

            logger.info(f"Episode {episode_id} marked as ready via webhook")

        return JsonResponse({'success': True, 'message': 'Webhook processed'})

    except Exception as e:
        logger.error(
            f"Error processing video webhook for episode {episode_id}: {str(e)}")
        return JsonResponse({'success': False, 'error': str(e)}, status=500)


# Analytics AJAX Endpoints

@login_required
@user_passes_test(is_read_only_or_above)
def get_realtime_analytics(request):
    """AJAX endpoint for real-time analytics data"""
    try:
        from django.utils import timezone
        from datetime import timedelta

        # Get today's events count
        today = timezone.now().date()
        views_today = AnalyticsEvent.objects.filter(
            event_type='episode_view',
            timestamp__date=today
        ).count()

        # Get active users (last 30 minutes)
        thirty_mins_ago = timezone.now() - timedelta(minutes=30)
        online_users = AnalyticsEvent.objects.filter(
            timestamp__gte=thirty_mins_ago
        ).values('user').distinct().count()

        # Get completion rate for today
        completion_events = AnalyticsEvent.objects.filter(
            event_type='episode_complete',
            timestamp__date=today
        ).count()

        completion_rate = (completion_events / views_today *
                           100) if views_today > 0 else 0

        # Get active users for the week
        week_ago = timezone.now() - timedelta(days=7)
        active_users = AnalyticsEvent.objects.filter(
            timestamp__gte=week_ago
        ).values('user').distinct().count()

        return JsonResponse({
            'success': True,
            'data': {
                'views_today': views_today,
                'active_users': active_users,
                'completion_rate': f"{completion_rate:.1f}%",
                'online_users': online_users
            }
        })

    except Exception as e:
        logger.error(f"Error fetching real-time analytics: {e}")
        return JsonResponse({'success': False, 'error': str(e)})


@login_required
@user_passes_test(is_read_only_or_above)
def get_analytics_chart_data(request):
    """AJAX endpoint for analytics chart data"""
    try:
        from django.utils import timezone
        from datetime import timedelta
        from django.db.models import Count

        # Get daily views for the last 7 days
        daily_views = []
        for i in range(6, -1, -1):  # Last 7 days including today
            date = timezone.now().date() - timedelta(days=i)
            views = AnalyticsEvent.objects.filter(
                event_type='episode_view',
                timestamp__date=date
            ).count()

            daily_views.append({
                'date': date.strftime('%Y-%m-%d'),
                'day': date.strftime('%a'),
                'views': views
            })

        # Get top episodes by views (last 30 days)
        thirty_days_ago = timezone.now() - timedelta(days=30)
        top_episodes = (
            AnalyticsEvent.objects
            .filter(
                event_type='episode_view',
                timestamp__gte=thirty_days_ago,
                episode__isnull=False
            )
            .values('episode__title', 'episode__id')
            .annotate(view_count=Count('id'))
            .order_by('-view_count')[:5]
        )

        return JsonResponse({
            'success': True,
            'data': {
                'daily_views': daily_views,
                'top_episodes': list(top_episodes)
            }
        })

    except Exception as e:
        logger.error(f"Error fetching analytics chart data: {e}")
        return JsonResponse({'success': False, 'error': str(e)})
