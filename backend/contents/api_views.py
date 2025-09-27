"""
Frontend-optimized API views for episode metadata and streaming
Provides clean, efficient APIs for mobile and web frontend consumption
"""

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from django.shortcuts import get_object_or_404
from django.utils import timezone
import logging

from contents.models import Episode, EpisodeAudioTrack
from language.models import Language
from contents.cloudflare_utils import CloudflareStreamClient, create_authenticated_stream_url
from user_progress.models import UserEpisodeUnlock

logger = logging.getLogger(__name__)


class EpisodeMetadataAPIView(APIView):
    """
    Complete episode metadata optimized for frontend video players
    GET /api/contents/episodes/{id}/metadata/
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, episode_id):
        try:
            episode = get_object_or_404(Episode, id=episode_id)

            # Ensure metadata is synced from Cloudflare
            episode.sync_metadata_from_cloudflare()

            # Get audio tracks
            audio_tracks = []
            for track in episode.audio_tracks.filter(is_active=True):
                audio_tracks.append({
                    "track_id": track.id,
                    "cloudflare_track_id": track.cloudflare_track_id,
                    "language_code": track.language.code,
                    "language_name": track.language.name,
                    "track_label": track.track_label,
                    "is_default": track.is_default,
                    "status": track.processing_status
                })

            # Check user access
            user_has_access = False
            if request.user.is_authenticated:
                user_has_access = (
                    episode.is_free or
                    UserEpisodeUnlock.objects.filter(
                        user=request.user,
                        episode=episode
                    ).exists()
                )

            # Get video qualities (placeholder - can be enhanced)
            available_qualities = ["auto", "720p",
                                   "1080p"] if episode.is_streamable else []

            # Build metadata response
            metadata = {
                "episode_id": episode.id,
                "title": episode.title,
                "description": episode.description or "",
                "episode_number": episode.episode_number,
                "show": {
                    "id": episode.show.id,
                    "title": episode.show.title,
                    "description": episode.show.description or ""
                },
                "duration": int(episode.video_duration) if episode.video_duration else 0,
                "thumbnail_urls": self._get_thumbnail_urls(episode),
                "video_metadata": {
                    "cloudflare_video_id": episode.cloudflare_video_id,
                    "processing_status": episode.processing_status,
                    "qualities_available": available_qualities,
                    "is_streamable": episode.is_streamable,
                    "aspect_ratio": "16:9",  # Default, can be enhanced from Cloudflare metadata
                },
                "audio_tracks": audio_tracks,
                "access_control": {
                    "is_free": episode.is_free,
                    "requires_unlock": not episode.is_free,
                    "coin_cost": episode.coin_cost,
                    "user_has_access": user_has_access,
                    "is_active": episode.is_active
                },
                "timestamps": {
                    "created_at": episode.created_at.isoformat(),
                    "updated_at": episode.updated_at.isoformat() if hasattr(episode, 'updated_at') else None
                }
            }

            return Response(metadata, status=status.HTTP_200_OK)

        except Exception as e:
            logger.error(f"Error fetching metadata for episode {episode_id}: {str(e)}")
            return Response(
                {"error": "Failed to fetch episode metadata", "detail": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    def _get_thumbnail_urls(self, episode):
        """Generate thumbnail URLs for the episode"""
        if not episode.cloudflare_video_id:
            return {
                "default": None,
                "animated": None,
                "poster": None
            }

        video_id = episode.cloudflare_video_id
        return {
            "default": f"https://videodelivery.net/{video_id}/thumbnails/thumbnail.jpg",
            "animated": f"https://videodelivery.net/{video_id}/thumbnails/thumbnail.gif",
            "poster": f"https://videodelivery.net/{video_id}/thumbnails/thumbnail.jpg?height=720"
        }


class EpisodeStreamAPIView(APIView):
    """
    Generate authenticated streaming URLs for episodes
    POST /api/contents/episodes/{id}/stream/
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, episode_id):
        try:
            episode = get_object_or_404(Episode, id=episode_id)

            # Check if episode is streamable
            if not episode.is_streamable:
                return Response(
                    {"error": "Episode is not available for streaming"},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Check user access
            if not episode.is_free:
                user_unlock = UserEpisodeUnlock.objects.filter(
                    user=request.user,
                    episode=episode
                ).first()

                if not user_unlock:
                    return Response(
                        {
                            "error": "Access denied",
                            "requires_unlock": True,
                            "coin_cost": episode.coin_cost
                        },
                        status=status.HTTP_403_FORBIDDEN
                    )

            # Get request parameters
            language_code = request.data.get('language_code', 'en')
            quality = request.data.get('quality', 'auto')
            device_type = request.data.get('device_type', 'web')

            # Validate language code
            if language_code not in episode.available_languages:
                # Fall back to default language
                default_track = episode.audio_tracks.filter(is_default=True).first()
                language_code = default_track.language.code if default_track else 'en'

            # Generate signed streaming URL
            expires_in = 1800  # 30 minutes default
            if device_type == 'mobile':
                expires_in = 3600  # 1 hour for mobile

            stream_url = create_authenticated_stream_url(
                episode=episode,
                language_code=language_code,
                expires_in=expires_in,
                quality=quality
            )

            if not stream_url:
                return Response(
                    {"error": "Failed to generate streaming URL"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )

            # Get audio track info
            audio_track = episode.audio_tracks.filter(
                language__code=language_code
            ).first()

            response_data = {
                "stream_url": stream_url,
                "expires_at": (timezone.now() + timezone.timedelta(seconds=expires_in)).isoformat(),
                "expires_in": expires_in,
                "video_metadata": {
                    "duration": int(episode.video_duration) if episode.video_duration else 0,
                    "quality": quality,
                    "cloudflare_video_id": episode.cloudflare_video_id
                },
                "audio_track": {
                    "language_code": language_code,
                    "language_name": audio_track.language.name if audio_track else "Unknown",
                    "track_label": audio_track.track_label if audio_track else f"{language_code} Audio"
                },
                "access_info": {
                    "device_type": device_type,
                    "user_id": request.user.id
                }
            }

            return Response(response_data, status=status.HTTP_200_OK)

        except Exception as e:
            logger.error(
                f"Error generating stream URL for episode {episode_id}: {str(e)}")
            return Response(
                {"error": "Failed to generate streaming URL", "detail": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class AudioTrackSelectionAPIView(APIView):
    """
    Switch audio tracks during playback
    POST /api/contents/episodes/{id}/audio-track/
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, episode_id):
        try:
            episode = get_object_or_404(Episode, id=episode_id)

            # Check user access (same as stream API)
            if not episode.is_free:
                user_unlock = UserEpisodeUnlock.objects.filter(
                    user=request.user,
                    episode=episode
                ).first()

                if not user_unlock:
                    return Response(
                        {"error": "Access denied"},
                        status=status.HTTP_403_FORBIDDEN
                    )

            # Get request parameters
            language_code = request.data.get('language_code')
            track_id = request.data.get('track_id')

            if not language_code:
                return Response(
                    {"error": "language_code is required"},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Validate audio track exists
            audio_track = episode.audio_tracks.filter(
                language__code=language_code,
                is_active=True
            ).first()

            if not audio_track:
                return Response(
                    {"error": f"Audio track not available for language: {language_code}"},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Generate new streaming URL with selected audio track
            stream_url = create_authenticated_stream_url(
                episode=episode,
                language_code=language_code,
                expires_in=1800,  # 30 minutes
                quality=request.data.get('quality', 'auto')
            )

            if not stream_url:
                return Response(
                    {"error": "Failed to generate streaming URL with selected audio track"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )

            response_data = {
                "new_stream_url": stream_url,
                "expires_at": (timezone.now() + timezone.timedelta(seconds=1800)).isoformat(),
                "audio_track": {
                    "track_id": audio_track.id,
                    "language_code": audio_track.language.code,
                    "language_name": audio_track.language.name,
                    "track_label": audio_track.track_label,
                    "is_default": audio_track.is_default
                }
            }

            return Response(response_data, status=status.HTTP_200_OK)

        except Exception as e:
            logger.error(
                f"Error switching audio track for episode {episode_id}: {str(e)}")
            return Response(
                {"error": "Failed to switch audio track", "detail": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class AudioTrackListAPIView(APIView):
    """
    Get available audio tracks for an episode
    GET /api/contents/episodes/{id}/audio-tracks/
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, episode_id):
        try:
            episode = get_object_or_404(Episode, id=episode_id)

            # Get all active audio tracks
            tracks = []
            for track in episode.audio_tracks.filter(is_active=True):
                tracks.append({
                    "track_id": track.id,
                    "language_code": track.language.code,
                    "language_name": track.language.name,
                    "track_label": track.track_label,
                    "is_default": track.is_default,
                    "status": track.processing_status,
                    "cloudflare_track_id": track.cloudflare_track_id
                })

            return Response({
                "episode_id": episode.id,
                "audio_tracks": tracks,
                "total_tracks": len(tracks)
            }, status=status.HTTP_200_OK)

        except Exception as e:
            logger.error(
                f"Error fetching audio tracks for episode {episode_id}: {str(e)}")
            return Response(
                {"error": "Failed to fetch audio tracks", "detail": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
