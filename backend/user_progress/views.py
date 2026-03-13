import logging
import time
from datetime import timedelta

from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Avg, Case, Count, F, FloatField, Q, Sum, When
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone

from coin_management.services import CoinAccountService
from contents.bunny_stream_utils import BunnyStreamClient
from contents.models import Episode, Show
from contents.serializers import ShowListSerializer
from core.cache import cache_public_api, cache_user_api, invalidate_user_api_cache
from core.cache.config import (
    CACHE_TTL_EPISODES,
    CACHE_TTL_RESERVATIONS,
    CACHE_TTL_TRAILERS,
)
from core.posthog_client import capture_event
from utils.etag_utils import etag_response

from .models import (
    EpisodeResumeState,
    Reservation,
    SavedShow,
    UserEpisodeUnlock,
    VideoWatchHistory,
)
from .serializers import (
    EpisodeAccessStatusSerializer,
    EpisodeInListStatusSerializer,
    EpisodeListFollowRequestSerializer,
    EpisodeListSerializer,
    EpisodePlaybackSerializer,
    EpisodeUnlockRequestSerializer,
    LanguageSwitchRequestSerializer,
    ReservationSerializer,
    SavedShowSerializer,
    ShowBookmarkRequestSerializer,
    UserEpisodeUnlockSerializer,
    UserProgressStatsSerializer,
    VideoAccessRequestSerializer,
    VideoWatchHistorySerializer,
)
from .services import ContinueWatchingService, EpisodeUnlockService

# Set up logging for video access tracking
logger = logging.getLogger("video_access")


def _get_user_language_code(user):
    """Get the user's audio language code, defaulting to 'en'."""
    pref_lang = user.pref.audio_language
    return pref_lang.code if pref_lang else "en"


def _exclude_disabled_language(queryset, user, show_field_prefix=""):
    """
    Exclude shows whose disabled_languages include the user's audio language.
    For direct Show querysets, leave show_field_prefix empty.
    For related querysets (e.g. SavedShow), use 'show__' prefix.
    """
    lang_code = _get_user_language_code(user)
    exclude_key = f"{show_field_prefix}disabled_languages__code"
    return queryset.exclude(**{exclude_key: lang_code})


# ============================================================================
# Shared Helper Functions for Multi-Provider Video Metadata
# ============================================================================


class EpisodeUnlockThrottle(UserRateThrottle):
    """Custom throttle for episode unlock operations"""

    scope = "episode_unlock"
    rate = "10/min"  # 10 unlocks per minute max


class EpisodeUnlockViewSet(viewsets.ReadOnlyModelViewSet):
    """ViewSet for episode unlock operations and history"""

    serializer_class = UserEpisodeUnlockSerializer
    permission_classes = [IsAuthenticated]
    throttle_classes = [EpisodeUnlockThrottle]

    def get_queryset(self):
        """Return user's episode unlocks"""
        return UserEpisodeUnlock.objects.filter(user=self.request.user).select_related(
            "episode", "episode__show", "user"
        )

    @action(detail=False, methods=["post"], url_path="unlock")
    def unlock_episode(self, request):
        """Unlock an episode with proper validation and rate limiting"""
        from core.feature_flags import is_feature_enabled

        serializer = EpisodeUnlockRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        episode_id = serializer.validated_data["episode_id"]
        unlock_method = serializer.validated_data.get("unlock_method", "coins")

        # Prevent coin unlocks when system disabled
        if unlock_method == "coins" and not is_feature_enabled("enable_coin_system"):
            return Response(
                {
                    "error": "Coin unlocking is currently disabled. Please subscribe to access this content.",
                    "code": "coin_system_disabled",
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            episode = get_object_or_404(Episode, id=episode_id, is_active=True)

            # Use service to handle unlock logic
            unlock = EpisodeUnlockService.unlock_episode(
                user=request.user, episode=episode, unlock_method=unlock_method
            )

            response_serializer = UserEpisodeUnlockSerializer(unlock)
            return Response(response_serializer.data, status=status.HTTP_201_CREATED)

        except ValidationError as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception:
            return Response(
                {"error": "Failed to unlock episode"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(
        detail=False, methods=["get"], url_path="check-access/(?P<episode_id>[^/.]+)"
    )
    def check_access(self, request, episode_id=None):
        """Check if user has access to an episode"""
        try:
            episode = get_object_or_404(Episode, id=episode_id, is_active=True)

            # Check for active subscription first
            from payment_integration.services import SubscriptionService

            subscription_service = SubscriptionService()
            active_subscription = subscription_service.get_active_subscription(
                request.user
            )

            if active_subscription:
                data = {
                    "episode_id": episode.id,
                    "has_access": True,
                    "access_reason": "Premium subscription active",
                    "coin_cost": episode.coin_cost or 0,
                    "user_balance": 0,
                    "can_afford": True,
                    "already_unlocked": False,
                    "has_subscription": True,
                }
                serializer = EpisodeAccessStatusSerializer(data)
                return Response(serializer.data)

            # Check for active weekend pass (feature-flag gated)
            from core.feature_flags import is_feature_enabled

            if is_feature_enabled("enable_weekend_pass"):
                from payment_integration.services import WeekendPassService

                active_weekend_pass = WeekendPassService().get_active_weekend_pass(
                    request.user
                )
                if active_weekend_pass:
                    data = {
                        "episode_id": episode.id,
                        "has_access": True,
                        "access_reason": "Weekend pass active",
                        "coin_cost": episode.coin_cost or 0,
                        "user_balance": 0,
                        "can_afford": True,
                        "already_unlocked": False,
                        "has_subscription": False,
                        "has_weekend_pass": True,
                        "weekend_pass_expires_at": active_weekend_pass.expires_at.isoformat(),
                    }
                    serializer = EpisodeAccessStatusSerializer(data)
                    return Response(serializer.data)

            # Check if already unlocked with valid unlock
            existing_unlock = UserEpisodeUnlock.objects.filter(
                user=request.user, episode=episode
            ).first()

            if existing_unlock and existing_unlock.is_valid_unlock():
                data = {
                    "episode_id": episode.id,
                    "has_access": True,
                    "access_reason": "Already unlocked",
                    "coin_cost": episode.coin_cost or 0,
                    "user_balance": 0,  # Will be set below
                    "can_afford": True,
                    "already_unlocked": True,
                    "unlock_method": existing_unlock.unlock_method,
                    "unlocked_at": existing_unlock.unlocked_at,
                }
            else:
                # Check if episode is free
                if episode.coin_cost == 0:
                    data = {
                        "episode_id": episode.id,
                        "has_access": True,
                        "access_reason": "Free episode",
                        "coin_cost": 0,
                        "user_balance": 0,
                        "can_afford": True,
                        "already_unlocked": False,
                    }
                else:
                    # Check user's coin balance
                    coin_service = CoinAccountService()
                    account, _ = coin_service.get_or_create_account(request.user)

                    access_reason = (
                        "Requires coins"
                        if account.balance < episode.coin_cost
                        else "Can unlock"
                    )

                    data = {
                        "episode_id": episode.id,
                        "has_access": account.balance >= episode.coin_cost,
                        "access_reason": access_reason,
                        "coin_cost": episode.coin_cost,
                        "user_balance": account.balance,
                        "can_afford": account.balance >= episode.coin_cost,
                        "already_unlocked": False,
                    }

            serializer = EpisodeAccessStatusSerializer(data)
            return Response(serializer.data)

        except Episode.DoesNotExist:
            return Response(
                {"error": "Episode not found"}, status=status.HTTP_404_NOT_FOUND
            )


class VideoAccessThrottle(UserRateThrottle):
    """Custom throttle for video access operations"""

    scope = "video_access"


class EpisodeVideoStreamView(APIView):
    """
    Primary view for secure video streaming access

    User Journey: Episode List → Check Access → Video Player → Stream Request

    Security Features:
    - Entitlement verification
    - Signed URL generation
    - IP and device tracking
    - Server-determined optimal token duration
    - Audit logging
    """

    permission_classes = [IsAuthenticated]
    throttle_classes = [VideoAccessThrottle]

    def post(self, request):
        """
        Generate authenticated streaming URL for episode access

        Flow:
        1. Validate request and episode
        2. Check user entitlement (unlock status)
        3. Verify user has access rights
        4. Determine optimal token duration based on video length
        5. Generate signed streaming URL (provider-agnostic, no quality params)
        6. Log access attempt
        7. Return streaming data
        """
        start_time = time.time()
        try:
            serializer = VideoAccessRequestSerializer(data=request.data)
            if not serializer.is_valid():
                return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

            episode_id = serializer.validated_data["episode_id"]
            language_code = serializer.validated_data.get("language_code")

            result = self._handle_stream_request(request, episode_id, language_code)

            # Log execution time
            duration = time.time() - start_time
            logger.info(f"Video stream request completed: {duration:.3f}s")

            return result

        except Exception:
            duration = time.time() - start_time
            logger.exception(f"Video stream request failed: {duration:.3f}s")
            return Response(
                {"error": "Internal server error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def _handle_stream_request(self, request, episode_id, language_code=None):
        """Handle the actual stream request with user language preference support"""
        stream_start_time = time.time()
        try:
            # Step 1: Fetch episode from database
            step_start = time.time()
            episode = get_object_or_404(Episode, id=episode_id, is_active=True)
            logger.info(
                f"Episode fetched from database: {time.time() - step_start:.3f}s"
            )

            # Access logging with user context
            user_agent = request.META.get("HTTP_USER_AGENT", "")

            # Step 2: Determine preferred language for stream
            step_start = time.time()
            preferred_language = self._determine_preferred_language(
                request.user, episode, language_code
            )
            logger.info(
                f"Language determined for stream: {time.time() - step_start:.3f}s"
            )

            # Check if episode is streamable
            if not episode.is_streamable:
                return Response(
                    {
                        "error": "Episode not available for streaming",
                        "episode_id": episode_id,
                        "processing_status": episode.current_processing_status,
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

            # On first stream, sync metadata and cache it
            if not episode.metadata_synced:
                episode.sync_metadata()
                episode.refresh_from_db()

            video_duration = episode.video_duration or 0

            # SECURITY: Determine safe token expiration time based on video length
            if video_duration > 0:
                # Token expires after video length plus reasonable buffer (10 minutes)
                safe_duration = min(
                    int(video_duration + 600),  # Video length + 10 minutes buffer
                    3600,  # Maximum 1 hour regardless
                )
            else:
                # Conservative duration when video length is unknown
                safe_duration = 1800  # 30 minutes default
                logger.warning(
                    f"Using fallback duration for episode {episode_id} - video length unknown"
                )

            # Duration determination for debugging

            # Step 3: Perform entitlement check
            step_start = time.time()
            unlock_service = EpisodeUnlockService()
            try:
                access_check = unlock_service.check_episode_access(
                    request.user, episode_id
                )
                logger.info(f"Access check completed: {time.time() - step_start:.3f}s")
            except Exception:
                logger.error(f"Access check failed: {time.time() - step_start:.3f}s")
                return Response(
                    {
                        "error": "Access verification failed",
                        "detail": "Please try again later",
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

            if not access_check.get("has_access", False):
                # Log access denial
                logger.warning(
                    f"Video access denied: user={request.user.id}, "
                    f"episode={episode_id}, "
                    f"reason={access_check.get('access_reason')}"
                )

                return Response(
                    {
                        "error": "Access denied",
                        "access_reason": access_check.get("access_reason"),
                        "episode_id": episode_id,
                        "has_access": False,
                        "coin_cost": episode.coin_cost or 0,
                        "user_balance": access_check.get("user_balance", 0),
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

            # Auto-create unlock record for free episodes when first streamed
            # This ensures free episodes show as unlocked in episode lists
            if episode.coin_cost == 0 and not access_check.get(
                "already_unlocked", False
            ):
                try:
                    UserEpisodeUnlock.objects.get_or_create(
                        user=request.user,
                        episode=episode,
                        defaults={"coins_spent": 0, "unlock_method": "free"},
                    )
                    logger.info(
                        f"Auto-created unlock record for free episode: "
                        f"user={request.user.id}, episode={episode_id}"
                    )
                except Exception as e:
                    # Non-critical error - don't block streaming
                    logger.warning(
                        f"Failed to auto-create unlock record: "
                        f"user={request.user.id}, episode={episode_id}, error={str(e)}"
                    )

            # Step 4: Generate authenticated streaming URL with validated duration and language support
            step_start = time.time()
            try:
                stream_url, active_provider = self._create_provider_stream_url(
                    episode=episode,
                    expires_in=safe_duration,
                    language_code=preferred_language,
                )
                logger.info(f"Signed URL generated: {time.time() - step_start:.3f}s")
            except Exception as e:
                logger.error(
                    f"Signed URL generation failed: {time.time() - step_start:.3f}s"
                )
                return Response(
                    {"error": "Failed to generate streaming URL", "detail": str(e)},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            if not stream_url:
                logger.error(
                    f"Stream URL is empty: user={request.user.id}, "
                    f"episode={episode_id}"
                )
                return Response(
                    {"error": "Failed to generate streaming URL"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            # Get thumbnail URLs (public, safe to return)
            try:
                video_metadata = get_provider_metadata(episode)
            except Exception as e:
                logger.warning(
                    f"Failed to get video metadata for episode {episode_id}: {str(e)}"
                )
                video_metadata = {}

            # Prepare response data
            try:
                from django.utils import timezone

                expires_at = timezone.now() + timezone.timedelta(seconds=safe_duration)
            except Exception as e:
                logger.error(f"Failed to calculate expiration time: {str(e)}")
                expires_at = None

            response_stream_data = {
                "stream_url": stream_url,
                "thumbnail_url": video_metadata.get("thumbnail"),
                "poster_url": video_metadata.get("poster"),
                "expires_at": expires_at,
                "duration_seconds": safe_duration,  # Return validated duration
                "video_duration_seconds": video_duration,  # Actual video length
                "is_authenticated": True,
                "requires_entitlement": True,
                "ip_restricted": True,
                "provider": active_provider,
                "language": {
                    "code": preferred_language,
                    "is_user_preference": language_code
                    is None,  # True if using user's default preference
                    "is_explicit_request": language_code
                    is not None,  # True if language explicitly requested
                },
                "language_code": language_code,
                # url_type helps frontend differentiate manifest formats
                "url_type": (
                    "bunny_playlist"
                    if active_provider == "bunny"
                    else "cloudflare_manifest"
                ),
            }

            # Successful access with security details

            # Track video stream request in PostHog
            capture_event(
                "video_stream_requested",
                request.user.id,
                {
                    "episode_id": episode.id,
                    "episode_title": episode.title,
                    "show_name": episode.show.title if episode.show else "Unknown",
                    "platform": request.data.get("platform", "unknown"),
                    "user_agent": user_agent[:100],
                    "video_duration_seconds": video_duration,
                    "token_duration_seconds": safe_duration,
                },
            )

            # Increment view count atomically only after successful stream URL generation
            try:
                with transaction.atomic():
                    Episode.objects.filter(id=episode_id).update(
                        total_views=F("total_views") + 1
                    )
            except Exception as e:
                logger.warning(
                    f"Failed to increment view count: user={request.user.id}, "
                    f"episode={episode_id}, error={str(e)}"
                )
                # Don't fail the entire request if view count update fails

            try:
                response_data = {
                    "episode_id": episode_id,
                    "stream_data": response_stream_data,
                    "access_granted_at": timezone.now(),
                    "message": "Streaming URL generated successfully",
                    "security_notes": {
                        "duration_validated": True,
                        "duration_source": (
                            "database" if episode.video_duration else "provider_api"
                        ),
                        "token_expires_in": safe_duration,
                    },
                }

                # Log successful stream request with timing
                stream_duration = time.time() - stream_start_time
                logger.info(f"Stream URL response ready: {stream_duration:.3f}s")

                return Response(response_data, status=status.HTTP_200_OK)
            except Exception as e:
                logger.error(
                    f"Failed to build response: user={request.user.id}, "
                    f"episode={episode_id}, error={str(e)}"
                )
                return Response(
                    {"error": "Failed to prepare response data"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

        except Episode.DoesNotExist:
            stream_duration = time.time() - stream_start_time
            logger.error(
                f"Episode not found after {stream_duration:.3f}s: "
                f"user={request.user.id}, episode_id={episode_id}"
            )
            logger.error(
                f"Episode not found: user={request.user.id}, "
                f"episode_id={episode_id}"
            )
            return Response(
                {"error": "Episode not found", "episode_id": episode_id},
                status=status.HTTP_404_NOT_FOUND,
            )
        except ValidationError as e:
            stream_duration = time.time() - stream_start_time
            logger.error(
                f"Validation error after {stream_duration:.3f}s: "
                f"user={request.user.id}, episode={episode_id}, error={str(e)}"
            )
            return Response(
                {"error": "Invalid request data", "detail": str(e)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except Exception as e:
            stream_duration = time.time() - stream_start_time
            logger.error(
                f"Video streaming error after {stream_duration:.3f}s: "
                f"user={request.user.id}, episode={episode_id}, error={str(e)}"
            )
            return Response(
                {"error": "Internal server error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def _determine_preferred_language(
        self, user, episode, requested_language_code=None
    ):
        """
        Determine the preferred language for streaming based on:
        1. Explicit language request (highest priority)
        2. User's audio language preference
        3. Episode's default language
        4. First available language (fallback)

        Returns: language_code string or None
        """
        # Priority 1: Explicit language request
        if requested_language_code:
            # Validate that requested language is available for this episode
            available_track = episode.audio_tracks.filter(
                language__code=requested_language_code, is_active=True
            ).first()
            if available_track:
                logger.info(
                    f"Using explicitly requested language: {requested_language_code}"
                )
                return requested_language_code
            else:
                logger.warning(
                    f"Requested language {requested_language_code} not available for episode {episode.id}"
                )

        # Priority 2: User's audio language preference
        user_audio_lang = user.pref.audio_language
        if user_audio_lang:
            user_preferred_code = user_audio_lang.code
            available_track = episode.audio_tracks.filter(
                language__code=user_preferred_code, is_active=True
            ).first()
            if available_track:
                logger.info(f"Using user's preferred language: {user_preferred_code}")
                return user_preferred_code
            else:
                logger.info(
                    f"User's preferred language {user_preferred_code} not available for episode {episode.id}"
                )

        # Priority 3: Episode's default language
        default_track = episode.audio_tracks.filter(
            is_default=True, is_active=True
        ).first()
        if default_track:
            logger.info(
                f"Using episode's default language: {default_track['language'].code}"
            )
            return default_track["language"].code

        # Priority 4: First available language (fallback)
        first_track = episode.audio_tracks.filter(is_active=True).first()
        if first_track:
            logger.info(
                f"Using first available language: {first_track['language'].code}"
            )
            return first_track["language"].code

        # No language tracks available
        logger.warning(f"No language tracks available for episode {episode.id}")
        return None

    def _create_provider_stream_url(self, episode, expires_in=1800, language_code=None):
        """
        Create streaming URL based on episode's preferred provider and language.

        Returns:
            tuple: (stream_url, active_provider)
        """
        from contents.provider_service import ProviderSelectionService

        # Validate streaming capability with language support
        validation = ProviderSelectionService.validate_episode_streaming_capability(
            episode, language_code
        )

        if not validation["can_stream"]:
            raise ValueError(validation["error"])

        # Get streaming configuration
        config = ProviderSelectionService.get_streaming_config(episode, language_code)
        active_provider = config["provider"]
        video_id = config["video_id"]

        # Generate stream URL based on provider
        if active_provider == "bunny":
            stream_url = self._create_bunny_stream_url_with_video_id(
                video_id, expires_in
            )
        else:  # Cloudflare
            stream_url = self._create_cloudflare_stream_url_with_video_id(
                video_id, expires_in
            )

        return stream_url, active_provider

    def _create_bunny_stream_url(self, episode, expires_in=1800):
        """
        Legacy method: Create authenticated Bunny CDN streaming URL
        Use _create_bunny_stream_url_with_video_id instead
        """
        if not episode.bunny_video_id:
            raise ValueError("Episode has no Bunny video ID")
        return self._create_bunny_stream_url_with_video_id(
            episode.bunny_video_id, expires_in
        )

    def _create_bunny_stream_url_with_video_id(self, video_id, expires_in=1800):
        """Create authenticated Bunny CDN streaming URL using official token algorithm"""
        if not video_id:
            raise ValueError("No Bunny video ID provided")

        # Use BunnyStreamClient's official signed URL implementation
        client = BunnyStreamClient()
        stream_url = client.create_signed_url(
            video_id=video_id,
            expires_in=expires_in,
            downloadable=False,
            # Default to path-based tokens which work better with frontend quality replacement regex
        )

        return stream_url

    def _create_cloudflare_stream_url_with_video_id(self, video_id, expires_in=1800):
        """Create authenticated Cloudflare Stream URL"""
        if not video_id:
            raise ValueError("No Cloudflare video ID provided")

        from contents.stream_key_manager import create_signed_token

        # Generate signed token for Cloudflare Stream
        signed_token = create_signed_token(
            video_id=video_id, expires_in=expires_in, downloadable=False
        )

        # Return manifest URL with signed token
        return f"https://videodelivery.net/{signed_token}/manifest/video.m3u8"

    def _get_episode_metadata(self, episode):
        """Get comprehensive episode metadata from appropriate provider"""
        if episode.primary_provider == "bunny":
            return self._get_bunny_episode_metadata(episode)
        else:  # Default to Cloudflare
            from contents.cloudflare_utils import get_episode_metadata

            return get_episode_metadata(episode)

    def _get_bunny_episode_metadata(self, episode):
        """Get comprehensive Bunny CDN episode metadata with audio track information"""
        if not episode.bunny_video_id:
            return None

        try:
            client = BunnyStreamClient()
            response = client.get_video_details(episode.bunny_video_id)

            if response.success:
                video_data = response.data

                # Get audio tracks from database (Bunny CDN API doesn't expose this yet)
                # Filter for Bunny provider only (include all statuses to show processing tracks)
                audio_tracks = []
                available_languages = []
                default_language = None

                for track in episode.audio_tracks.filter(
                    is_active=True, bunny_video_id__isnull=False
                ):
                    audio_tracks.append(
                        {
                            "language_code": track.language.code,
                            "language_name": track.language.name,
                            "track_label": track.display_label,
                            "is_default": track.is_default,
                            "is_ready": track.is_ready,
                            "processing_status": track.processing_status,
                            "cloudflare_video_id": track.cloudflare_video_id,  # Cloudflare video ID
                            "bunny_video_id": track.bunny_video_id,  # Bunny video ID
                        }
                    )

                    # Build available languages list
                    available_languages.append(track.language.code)

                    # Set default language
                    if track.is_default:
                        default_language = track.language.code

                # If no default language set, use the first available
                if not default_language and available_languages:
                    default_language = available_languages[0]

                # Map Bunny response to standardized metadata format (matching Cloudflare structure)
                metadata = {
                    "episode_id": episode.id,
                    "bunny_video_id": episode.bunny_video_id,  # Provider-specific field
                    "video_id": episode.bunny_video_id,  # Compatibility field
                    "title": episode.title,
                    "show_title": episode.show.title,
                    "episode_number": episode.episode_number,
                    "duration": video_data.get("length", 0),
                    "thumbnail_url": episode.get_thumbnail_url(),
                    "processing_status": self._map_bunny_status(
                        video_data.get("status", 0)
                    ),
                    "created": video_data.get("dateUploaded"),
                    "size": video_data.get("storageSize", 0),
                    "provider": "bunny",
                    "coin_cost": episode.coin_cost or 0,
                    # Audio track information from database
                    "audio_tracks": audio_tracks,
                    "available_languages": available_languages,
                    "default_language": default_language,
                    # Additional Bunny-specific metadata
                    "bunny_metadata": {
                        "views": video_data.get("views", 0),
                        "framerate": video_data.get("framerate", 0),
                        "width": video_data.get("width", 0),
                        "height": video_data.get("height", 0),
                        "available_resolutions": video_data.get(
                            "availableResolutions", ""
                        ),
                        "encode_progress": video_data.get("encodeProgress", 0),
                        "has_mp4_fallback": video_data.get("hasMP4Fallback", False),
                        "bunny_status_code": video_data.get("status", 0),
                    },
                }

                return metadata
            else:
                logger.warning(
                    f"Failed to get Bunny metadata for episode {episode.id}: {response.error}"
                )
                return None

        except Exception as e:
            logger.error(f"Error getting Bunny metadata for episode {episode.id}: {e}")
            return None

    def _map_bunny_status(self, bunny_status):
        """Map Bunny CDN status codes to our processing status"""
        status_map = {
            0: "failed",  # Failed
            1: "pending",  # Created
            2: "processing",  # Uploaded
            3: "processing",  # Processing
            4: "ready",  # Finished
            5: "ready",  # Resolution finished
        }
        return status_map.get(bunny_status, "failed")


class EpisodeLanguageSwitchView(APIView):
    """
    Switch language for an episode and get new stream URL

    This endpoint allows users to change their preferred audio language
    for a specific episode and receive a new authenticated stream URL.
    """

    permission_classes = [IsAuthenticated]
    throttle_classes = [VideoAccessThrottle]

    def post(self, request):
        """
        Switch to a different language and return new stream URL

        Request Body:
        {
            "episode_id": 123,
            "language_code": "hi"
        }

        Response:
        - New authenticated stream URL for the requested language
        - Language information (code, availability)
        - Updated user preference status (always updated)
        - Same security features as main stream endpoint
        """
        try:
            serializer = LanguageSwitchRequestSerializer(data=request.data)
            if not serializer.is_valid():
                return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

            episode_id = serializer.validated_data["episode_id"]
            language_code = serializer.validated_data["language_code"]

            # Always update user's audio language preference when switching languages
            preference_updated, old_preference = self._update_user_language_preference(
                request.user, language_code
            )

            # Reuse the main stream request logic with explicit language
            result = self._handle_stream_request(request, episode_id, language_code)

            # If the stream request was successful, add preference update info to response
            if result.status_code == 200 and hasattr(result, "data"):
                result.data["language_preference"] = {
                    "updated": preference_updated,
                    "previous_language": old_preference,
                    "current_language": language_code,
                    "user_preference_source": "language_switch",
                }

                # Track language preference change in PostHog
                if preference_updated:
                    capture_event(
                        "user_language_preference_changed",
                        request.user.id,
                        {
                            "previous_language": old_preference,
                            "new_language": language_code,
                            "episode_id": episode_id,
                            "change_source": "video_language_switch",
                            "update_method": "automatic",
                        },
                    )

            return result

        except Exception as e:
            logger.error(f"Error in language switch request: {str(e)}")
            return Response(
                {"error": "Internal server error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def _handle_stream_request(self, request, episode_id, language_code):
        """Reuse the main stream view logic"""
        # Create instance of main stream view and delegate
        # EpisodeVideoStreamView is available in the same module - no import needed
        stream_view = EpisodeVideoStreamView()
        return stream_view._handle_stream_request(request, episode_id, language_code)

    def _update_user_language_preference(self, user, language_code):
        """
        Update user's audio language preference

        Args:
            user: User instance
            language_code: New language code to set as preference

        Returns:
            tuple: (preference_updated: bool, old_preference: str|None)
        """
        try:
            from language.models import Language

            # Get current preference
            pref_lang = user.pref.audio_language
            old_preference = pref_lang.code if pref_lang else None

            # Don't update if it's already the same
            if old_preference == language_code:
                logger.info(
                    f"User {user.id} already has {language_code} as preferred language"
                )
                return False, old_preference

            # Get the new language object
            try:
                new_language = Language.objects.get(code=language_code)
            except Language.DoesNotExist:
                logger.warning(f"Language {language_code} not found in database")
                return False, old_preference

            # Update user's preference
            pref = user.pref
            pref.audio_language = new_language
            pref.save(update_fields=["audio_language"])

            logger.info(
                f"Updated user {user.id} language preference: {old_preference} → {language_code}"
            )

            return True, old_preference

        except Exception as e:
            logger.error(f"Error updating user language preference: {str(e)}")
            pref_lang = user.pref.audio_language
            return False, pref_lang.code if pref_lang else None


class EpisodePlaybackView(APIView):
    """
    Complete episode playback data including metadata and access control

    User Journey: Episode Detail → Playback Request → Video Player Initialization

    Returns:
    - Episode metadata
    - Access control status
    - Audio tracks and language options
    - User progress (resume position, watch percentage)
    - Streaming data (if accessible)
    - User unlock information

    Design: Provides all data needed for video player initialization in a single request.
    The stream URL requires a separate authenticated request due to 30-minute expiration.
    """

    permission_classes = [IsAuthenticated]
    throttle_classes = [VideoAccessThrottle]

    def _get_audio_tracks_for_provider(self, episode, provider):
        """Get audio tracks from translation fields for specific provider"""
        from language.models import Language

        audio_tracks = []
        available_languages = []
        default_language = None

        # Loop through all languages to build audio tracks
        for language in Language.objects.all():
            lang_code = language.code
            video_id = episode.get_language_video_id(lang_code, provider)

            # Only include languages that have video IDs for this provider
            if not video_id:
                continue

            status = episode.get_language_status(lang_code, provider)
            is_default = episode.is_language_default(lang_code)
            is_ready = status == "ready"

            # Get the other provider's video ID for reference
            other_provider = "bunny" if provider == "cloudflare" else "cloudflare"
            other_video_id = episode.get_language_video_id(lang_code, other_provider)

            track_data = {
                "language_code": lang_code,
                "language_name": language.name,
                "track_label": language.native_name or language.name,
                "is_default": is_default,
                "is_ready": is_ready,
                "processing_status": status,
            }

            # Add provider-specific IDs
            if provider == "cloudflare":
                track_data["cloudflare_track_id"] = video_id
                track_data["bunny_video_id"] = other_video_id
            else:  # bunny
                track_data["bunny_video_id"] = video_id
                track_data["cloudflare_video_id"] = other_video_id

            audio_tracks.append(track_data)
            available_languages.append(lang_code)

            # Set default language
            if is_default:
                default_language = lang_code

        # If no default language set, use the first available
        if not default_language and available_languages:
            default_language = available_languages[0]

        return audio_tracks, available_languages, default_language

    def get(self, request, episode_id):
        """
        Get comprehensive episode playback data

        This endpoint provides all data needed for video player initialization
        including access control, metadata, and streaming information
        """
        try:
            episode = get_object_or_404(Episode, id=episode_id, is_active=True)

            # Check access status
            unlock_service = EpisodeUnlockService()
            access_check = unlock_service.check_episode_access(request.user, episode_id)

            has_access = access_check.get("has_access", False)
            stream_data = None

            # If user has access and episode is streamable, prepare stream data
            if has_access and episode.is_streamable:
                # Get public metadata (thumbnails only)
                video_metadata = get_provider_metadata(episode)

                # Handle case where metadata retrieval fails
                if video_metadata is None:
                    logger.error(
                        f"Failed to retrieve provider metadata for episode {episode_id}"
                    )
                    video_metadata = {}

                # Use cached metadata if available, otherwise sync from provider
                if not episode.metadata_synced:
                    logger.info(
                        f"Syncing metadata for playback view - episode {episode_id}"
                    )
                    episode.sync_metadata()
                    episode.refresh_from_db()

                # Use cached video duration (optimized path)
                video_duration_seconds = episode.video_duration or 0

                logger.debug(
                    f"Playback metadata - episode {episode_id}, "
                    f"duration: {video_duration_seconds}s, "
                    f"cached: {episode.metadata_synced}"
                )

                stream_data = {
                    "stream_url": None,  # Requires separate authenticated request
                    "thumbnail_url": video_metadata.get("thumbnail"),
                    "poster_url": video_metadata.get("poster"),
                    "expires_at": None,
                    "duration_seconds": video_duration_seconds,
                    "quality": "auto",
                    "is_authenticated": False,  # Not yet authenticated
                    "requires_entitlement": True,
                    "ip_restricted": True,
                    "provider": episode.primary_provider,
                    "url_type": (
                        "bunny_playlist"
                        if episode.primary_provider == "bunny"
                        else "cloudflare_manifest"
                    ),
                }

            # Get audio tracks for the episode's primary provider (same logic as metadata API)
            audio_tracks, available_languages, default_language = (
                self._get_audio_tracks_for_provider(episode, episode.primary_provider)
            )

            # Get user's resume position and watch percentage
            resume_position = None
            watch_percentage = None
            try:
                resume_state = EpisodeResumeState.objects.filter(
                    user=request.user, episode=episode
                ).first()

                if resume_state:
                    resume_position = resume_state.resume_position_seconds
                    watch_percentage = resume_state.watch_percentage
            except Exception as e:
                logger.warning(
                    f"Failed to get resume state for episode {episode_id}: {e}"
                )

            # Get unlock information if exists
            unlock_info = UserEpisodeUnlock.objects.filter(
                user=request.user, episode=episode
            ).first()

            is_show_saved = False
            if episode.show:
                is_show_saved = SavedShow.objects.filter(
                    user=request.user, show=episode.show
                ).exists()

            # Prepare comprehensive response (includes everything from metadata API)
            playback_data = {
                "episode_id": episode.id,
                "show_id": episode.show.id,
                "is_show_saved": is_show_saved,
                "episode_title": episode.title,
                "show_title": episode.show.title,
                "has_access": has_access,
                "access_reason": access_check.get("access_reason"),
                "stream_data": stream_data,
                "description": getattr(episode, "description", ""),
                "duration": getattr(episode, "duration", None),
                "episode_number": episode.episode_number,
                "season_number": getattr(episode, "season_number", 1),
                # Audio tracks and language data (from metadata API)
                "audio_tracks": audio_tracks,
                "available_languages": available_languages,
                "default_language": default_language,
                "processing_status": episode.current_processing_status,
                # User progress data
                "resume_position": resume_position,
                "watch_percentage": watch_percentage,
                # Unlock information
                "coin_cost": episode.coin_cost or 0,
                "user_balance": access_check.get("user_balance", 0),
                "can_afford": access_check.get("can_afford", False),
                "already_unlocked": bool(unlock_info),
                "unlock_method": unlock_info.unlock_method if unlock_info else None,
                "unlocked_at": unlock_info.unlocked_at if unlock_info else None,
                # Subscription information
                "has_subscription": access_check.get("has_subscription", False),
                "subscription_plan": access_check.get("subscription_plan"),
                # Weekend pass information
                "has_weekend_pass": access_check.get("has_weekend_pass", False),
                "weekend_pass_expires_at": access_check.get("weekend_pass_expires_at"),
            }

            serializer = EpisodePlaybackSerializer(playback_data)
            return Response(serializer.data)

        except Episode.DoesNotExist:
            return Response(
                {"error": "Episode not found"}, status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            logger.error(
                f"Error retrieving playback data for episode {episode_id}: {str(e)}",
                exc_info=True,
            )
            return Response(
                {
                    "error": "Failed to retrieve playback data",
                    "detail": str(e) if settings.DEBUG else "Internal server error",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class VideoProgressBatchTrackingView(APIView):
    """
    Batch track video viewing progress for performance optimization

    Handles multiple progress data points in a single API call to reduce
    server load and prevent 503 errors from high-frequency individual requests.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request, episode_id):
        """
        Track video viewing progress in batch

        Expected data:
        - session_id: Unique session identifier
        - progress_data: Array of progress data points with:
          - current_time: Current playback position in seconds
          - total_duration: Total video duration in seconds
          - percentage_watched: Percentage of video watched
          - completed: Boolean indicating if episode was completed
          - timestamp: When this data point was captured
        """
        try:
            episode = get_object_or_404(Episode, id=episode_id, is_active=True)

            # Verify user has access to this episode
            unlock_service = EpisodeUnlockService()
            access_check = unlock_service.check_episode_access(request.user, episode_id)

            if not access_check.get("has_access", False):
                return Response(
                    {
                        "error": "No access to this episode",
                        "access_reason": access_check.get("access_reason"),
                        "episode_id": episode_id,
                        "has_access": False,
                        "coin_cost": episode.coin_cost or 0,
                        "user_balance": access_check.get("user_balance", 0),
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

            session_id = request.data.get("session_id")
            progress_data = request.data.get("progress_data", [])

            if not progress_data:
                return Response(
                    {"error": "No progress data provided"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Process batch data points to find the latest/most complete state
            latest_progress = None
            max_percentage = 0
            completion_detected = False

            for data_point in progress_data:
                percentage_watched = data_point.get("percentage_watched", 0)
                completed = data_point.get("completed", False)

                # Track highest percentage and completion status
                if percentage_watched > max_percentage:
                    max_percentage = percentage_watched
                    latest_progress = data_point

                if completed:
                    completion_detected = True

            if not latest_progress:
                return Response(
                    {"error": "Invalid progress data"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Extract final values from latest progress
            final_time = latest_progress.get("current_time", 0)
            final_duration = latest_progress.get("total_duration", 0)
            final_percentage = max_percentage
            final_completed = completion_detected or final_percentage >= 90.0

            # Log batch processing details
            logger.info(
                f"Batch video progress: user={request.user.id}, episode={episode_id}, "
                f"batch_size={len(progress_data)}, final_time={final_time}, "
                f"final_percentage={final_percentage}, completed={final_completed}, "
                f"session={session_id}"
            )

            # Update or create watch history with final batch state
            try:
                watch_history = VideoWatchHistory.objects.filter(
                    user=request.user, episode=episode
                ).latest("session_start")

                # Check if this is a fresh restart of completed content
                if (
                    watch_history.completion_percentage >= 90.0
                    and final_time < 10
                    and final_percentage < 10
                ):
                    logger.info(
                        f"Creating new watch history for repeat watch: "
                        f"user={request.user.id}, episode={episode_id}"
                    )
                    watch_history = VideoWatchHistory.objects.create(
                        user=request.user,
                        episode=episode,
                        position_reached=final_time,
                        total_video_duration=final_duration,
                        completion_percentage=final_percentage,
                    )
                else:
                    # Update existing record (never decrease percentage)
                    watch_history.position_reached = final_time
                    watch_history.total_video_duration = final_duration

                    current_percentage = watch_history.completion_percentage
                    watch_history.completion_percentage = max(
                        current_percentage, final_percentage
                    )

                    # completed is derived from completion_percentage
                    watch_history.save()

            except VideoWatchHistory.DoesNotExist:
                # Create first watch history record
                watch_history = VideoWatchHistory.objects.create(
                    user=request.user,
                    episode=episode,
                    position_reached=final_time,
                    total_video_duration=final_duration,
                    completion_percentage=final_percentage,
                )

            # Also update/create EpisodeResumeState for continue watching functionality
            resume_state, created = EpisodeResumeState.objects.get_or_create(
                user=request.user,
                episode=episode,
                defaults={
                    "resume_position_seconds": final_time,
                    "total_duration_seconds": final_duration,
                    "watch_percentage": final_percentage,
                    "is_completed": final_percentage >= 90.0,
                },
            )

            if not created:
                # Update existing resume state (never decrease percentage)
                resume_state.resume_position_seconds = final_time
                resume_state.total_duration_seconds = final_duration
                resume_state.watch_percentage = max(
                    resume_state.watch_percentage, final_percentage
                )
                resume_state.is_completed = resume_state.watch_percentage >= 90.0
                resume_state.last_watched_at = timezone.now()
                resume_state.save()

            logger.info(
                f"Resume state updated: user={request.user.id}, episode={episode_id}, "
                f"position={final_time:.1f}s, percentage={final_percentage:.1f}%, "
                f"created_new={created}"
            )

            # Auto-bookmark: if >=3 distinct episodes of this show are >=50% watched,
            # add the show to the user's Following (idempotent — skips if already saved).
            auto_bookmarked = False
            auto_bookmarked_show_id = None
            if final_percentage >= 50.0:
                completed_episode_count = (
                    EpisodeResumeState.objects.filter(
                        user=request.user,
                        episode__show=episode.show,
                        watch_percentage__gte=50.0,
                    )
                    .values("episode")
                    .distinct()
                    .count()
                )
                if completed_episode_count >= 3:
                    saved_show, bookmark_created = SavedShow.objects.get_or_create(
                        user=request.user, show=episode.show
                    )
                    if bookmark_created:
                        auto_bookmarked = True
                        auto_bookmarked_show_id = episode.show.id
                        capture_event(
                            "show_auto_bookmarked",
                            request.user.id,
                            {
                                "show_id": episode.show.id,
                                "show_title": episode.show.title,
                                "completed_episodes": completed_episode_count,
                                "trigger_episode_id": episode_id,
                            },
                        )
                        invalidate_user_api_cache(request.user.id)
                        logger.info(
                            f"Auto-bookmarked show {episode.show.id} for user {request.user.id} "
                            f"after {completed_episode_count} episodes completed at >=50%"
                        )

            return Response(
                {
                    "message": f"Batch progress tracked successfully ({len(progress_data)} data points)",
                    "episode_id": episode_id,
                    "processed_count": len(progress_data),
                    "final_time": final_time,
                    "final_percentage": final_percentage,
                    "completed": watch_history.completion_percentage >= 90.0,
                    "auto_bookmarked": auto_bookmarked,
                    "show_id": auto_bookmarked_show_id,
                }
            )

        except Episode.DoesNotExist:
            return Response(
                {"error": "Episode not found"}, status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            logger.error(f"Error processing batch progress: {str(e)}")
            return Response(
                {"error": "Internal server error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class UserVideoHistoryView(APIView):
    """
    User's video viewing history and analytics

    User Journey: Profile → Viewing History → Episode Re-access
    """

    permission_classes = [IsAuthenticated]

    @cache_user_api(ttl=3600)
    def get(self, request):
        """Get user's video viewing history with access to re-watch

        Returns deduplicated watch history - removes sequential duplicates only.
        Uses raw SQL with PostgreSQL window functions for optimal performance.

        Example: [Ep1, Ep1, Ep2, Ep1] → [Ep1, Ep2, Ep1] (only sequential duplicates removed)
        """

        page_number = int(request.query_params.get("page", 1))
        page_size = 20
        offset = (page_number - 1) * page_size

        # Use raw SQL with PostgreSQL CTE and LAG window function
        # This is the most efficient way to do sequential deduplication with pagination
        sql = """
        WITH watch_with_prev AS (
            SELECT
                w.id,
                w.episode_id,
                w.session_start,
                w.position_reached,
                w.total_video_duration,
                w.completion_percentage,
                LAG(w.episode_id) OVER (ORDER BY w.session_start DESC) as prev_episode
            FROM user_progress_videowatchhistory w
            WHERE w.user_id = %s
            ORDER BY w.session_start DESC
        ),
        deduplicated AS (
            SELECT id
            FROM watch_with_prev
            WHERE prev_episode IS NULL OR episode_id != prev_episode
        )
        SELECT COUNT(*) FROM deduplicated;
        """

        # Get total count for pagination
        from django.db import connection

        with connection.cursor() as cursor:
            cursor.execute(sql, [request.user.id])
            total_count = cursor.fetchone()[0]

        # Fetch paginated deduplicated records
        sql_paginated = """
        WITH watch_with_prev AS (
            SELECT
                w.id,
                w.episode_id,
                LAG(w.episode_id) OVER (ORDER BY w.session_start DESC) as prev_episode
            FROM user_progress_videowatchhistory w
            WHERE w.user_id = %s
            ORDER BY w.session_start DESC
        ),
        deduplicated AS (
            SELECT id
            FROM watch_with_prev
            WHERE prev_episode IS NULL OR episode_id != prev_episode
        )
        SELECT id FROM deduplicated
        LIMIT %s OFFSET %s;
        """

        with connection.cursor() as cursor:
            cursor.execute(sql_paginated, [request.user.id, page_size, offset])
            deduplicated_ids = [row[0] for row in cursor.fetchall()]

        # Fetch the actual records with relations (optimized prefetch)
        watch_history = (
            VideoWatchHistory.objects.filter(id__in=deduplicated_ids)
            .select_related(
                "episode",
                "episode__show",
                "episode__show__genre",  # Prefetch genre to avoid N+1
                "episode__season",
            )
            .prefetch_related("episode__show__disabled_languages")  # M2M relationship
            .order_by("-session_start")
        )

        # Convert to list to preserve ordering
        watch_list = [
            history
            for history in watch_history
            if history.episode.show.is_active
            and not history.episode.show.is_coming_soon
            and history.episode.is_active
            and (not history.episode.season or history.episode.season.is_active)
        ]

        # Calculate pagination metadata
        total_pages = (total_count + page_size - 1) // page_size
        has_next = page_number < total_pages
        has_previous = page_number > 1

        # Serialize the data
        serializer = VideoWatchHistorySerializer(watch_list, many=True)

        data = {
            "history": serializer.data,
            "pagination": {
                "current_page": page_number,
                "total_pages": total_pages,
                "total_episodes": total_count,
                "has_next": has_next,
                "has_previous": has_previous,
            },
        }

        return etag_response(request, data)

    def delete(self, request):
        """Remove specific watch history entries by their IDs"""
        watch_history_ids = request.data.get("watch_history_ids", [])

        if not watch_history_ids or not isinstance(watch_history_ids, list):
            return Response(
                {"error": "watch_history_ids array is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            # Convert to integers and validate
            watch_history_ids = [int(wid) for wid in watch_history_ids]
        except (ValueError, TypeError):
            return Response(
                {"error": "watch_history_ids must be an array of integers"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Find existing history entries before deletion
        existing = set(
            VideoWatchHistory.objects.filter(
                user=request.user, id__in=watch_history_ids
            ).values_list("id", flat=True)
        )

        # Perform bulk deletion
        deleted_count, _ = VideoWatchHistory.objects.filter(
            user=request.user, id__in=watch_history_ids
        ).delete()

        if deleted_count > 0:
            cache_deleted = invalidate_user_api_cache(request.user.id)
            logger.info(
                f"User {request.user.id} deleted {deleted_count} watch history entries. "
                f"Cache invalidation deleted {cache_deleted} keys."
            )

        removed_ids = sorted(existing)

        return Response(
            {"message": f"Removed {len(removed_ids)} watch history entries"},
            status=status.HTTP_200_OK,
        )


class VideoQualitiesView(APIView):
    """Get available video quality options"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Get list of available video quality levels"""
        try:
            from contents.quality_utils import VideoQualityManager

            qualities = VideoQualityManager.get_available_qualities()

            return Response({"qualities": qualities, "default": "auto"})

        except Exception as e:
            logger.error(f"Failed to get video qualities: {str(e)}")
            return Response(
                {"error": "Failed to get video qualities"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def _get_episode_metadata(self, episode):
        """
        Get comprehensive episode metadata from appropriate provider.
        Uses provider selection service to determine active provider.
        Falls back to alternative provider if primary fails.
        """
        import logging

        from contents.provider_service import ProviderSelectionService

        logger = logging.getLogger(__name__)

        # Get active provider based on episode preference and availability
        active_provider = ProviderSelectionService.get_active_provider(episode)

        # Try primary provider first
        metadata = None
        if active_provider == "bunny":
            logger.info(
                f"Attempting to get metadata for episode {episode.id} from Bunny CDN"
            )
            metadata = self._get_bunny_episode_metadata(episode)
        else:  # Cloudflare
            logger.info(
                f"Attempting to get metadata for episode {episode.id} from Cloudflare"
            )
            from contents.cloudflare_utils import get_episode_metadata

            metadata = get_episode_metadata(episode)

        # If primary provider fails, try fallback
        if not metadata:
            logger.warning(
                f"Primary provider ({active_provider}) failed for episode {episode.id}, trying fallback"
            )

            if active_provider == "bunny":
                # Fallback to Cloudflare if it has any content (video or audio tracks)
                has_cloudflare_content = (
                    episode.cloudflare_video_id
                    or episode.audio_tracks.filter(
                        cloudflare_video_id__isnull=False
                    ).exists()
                )

                if has_cloudflare_content:
                    logger.info(f"Falling back to Cloudflare for episode {episode.id}")
                    from contents.cloudflare_utils import get_episode_metadata

                    metadata = get_episode_metadata(episode)

            elif active_provider == "cloudflare":
                # Fallback to Bunny if it has any content (video or audio tracks)
                has_bunny_content = (
                    episode.bunny_video_id
                    or episode.audio_tracks.filter(
                        bunny_video_id__isnull=False
                    ).exists()
                )

                if has_bunny_content:
                    logger.info(f"Falling back to Bunny CDN for episode {episode.id}")
                    metadata = self._get_bunny_episode_metadata(episode)

        if metadata:
            provider = metadata.get("provider", "unknown")
            logger.info(
                f"Successfully retrieved metadata for episode {episode.id} "
                f"from {provider} provider"
            )
        else:
            logger.error(
                f"Failed to retrieve metadata for episode {episode.id} from any provider"
            )

        return metadata

    def _get_bunny_episode_metadata(self, episode):
        """Get comprehensive Bunny CDN episode metadata with audio track information"""
        # Supports audio-only episodes by gracefully handling missing video IDs

        video_data = {}
        if episode.bunny_video_id:
            try:
                from contents.bunny_stream_utils import BunnyStreamClient

                client = BunnyStreamClient()
                response = client.get_video_details(episode.bunny_video_id)

                if response.success:
                    video_data = response.data
                else:
                    logger.warning(
                        f"Failed to get Bunny metadata for episode {episode.id}: {response.error}"
                    )
            except Exception as e:
                logger.error(
                    f"Error getting Bunny metadata for episode {episode.id}: {e}",
                    exc_info=True,
                )

        try:
            # Get audio tracks from translation fields for Bunny provider only
            from language.models import Language

            audio_tracks = []
            available_languages = []
            default_language = None

            # Loop through all languages to build audio tracks
            for language in Language.objects.all():
                lang_code = language.code
                bunny_video_id = episode.get_language_video_id(lang_code, "bunny")

                # Only include languages that have Bunny video IDs
                if not bunny_video_id:
                    continue

                bunny_status = episode.get_language_status(lang_code, "bunny")
                cloudflare_video_id = episode.get_language_video_id(
                    lang_code, "cloudflare"
                )
                is_default = episode.is_language_default(lang_code)
                is_ready = bunny_status == "ready"

                audio_tracks.append(
                    {
                        "language_code": lang_code,
                        "language_name": language.name,
                        "track_label": language.native_name or language.name,
                        "is_default": is_default,
                        "is_ready": is_ready,
                        "processing_status": bunny_status,
                        "cloudflare_video_id": cloudflare_video_id,  # For reference only
                        "bunny_video_id": bunny_video_id,  # Bunny video ID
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

            # Extract status from nested structure
            processing_status = "pending"
            if video_data:
                status_data = video_data.get("status", {})
                if isinstance(status_data, dict):
                    processing_status = status_data.get("state", "unknown")
                else:
                    # Fallback to meta.bunny_status if status is not a dict
                    meta = video_data.get("meta", {})
                    bunny_status_code = meta.get("bunny_status", 0)
                    processing_status = self._map_bunny_status(bunny_status_code)
            elif not episode.bunny_video_id:
                # If no main video but has audio tracks, consider it ready if tracks are ready
                processing_status = "ready" if audio_tracks else "pending"

            # Use DB duration if API duration is missing
            duration = video_data.get("duration", 0)
            if not duration:
                duration = episode.video_duration or 0

            # Map Bunny response to standardized metadata format (matching Cloudflare structure)
            metadata = {
                "episode_id": episode.id,
                "cloudflare_video_id": episode.bunny_video_id,  # Use bunny_video_id for compatibility
                "bunny_video_id": episode.bunny_video_id,  # Provider-specific field
                "video_id": episode.bunny_video_id,  # Compatibility field
                "title": episode.title,
                "show_title": episode.show.title,
                "episode_number": episode.episode_number,
                "duration": duration,
                "thumbnail_url": episode.get_thumbnail_url(),
                "processing_status": processing_status,
                "created": video_data.get(
                    "created"
                ),  # Fixed: use 'created' not 'dateUploaded'
                "size": video_data.get(
                    "size", 0
                ),  # Fixed: use 'size' not 'storageSize'
                "provider": "bunny",
                "coin_cost": episode.coin_cost or 0,
                # Audio track information from database
                "audio_tracks": audio_tracks,
                "available_languages": available_languages,
                "default_language": default_language,
                # Additional Bunny-specific metadata
                "bunny_metadata": {
                    "views": video_data.get("views", 0),
                    "thumbnail_file": video_data.get("thumbnailFileName", ""),
                    "guid": video_data.get("guid", ""),
                    "uid": video_data.get("uid", ""),
                },
            }

            return metadata

        except Exception as e:
            logger.error(
                f"Error getting Bunny metadata for episode {episode.id}: {e}",
                exc_info=True,
            )
            return None

    def _map_bunny_status(self, bunny_status):
        """Map Bunny CDN status codes to our processing status"""
        status_map = {
            0: "failed",  # Failed
            1: "pending",  # Created
            2: "processing",  # Uploaded
            3: "processing",  # Processing
            4: "ready",  # Finished
            5: "ready",  # Resolution finished
        }
        return status_map.get(bunny_status, "failed")


class UserProgressStatsView(APIView):
    """User progress statistics and analytics"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Get comprehensive user progress statistics"""
        user = request.user

        # Basic unlock stats
        unlocks = UserEpisodeUnlock.objects.filter(user=user)
        total_unlocks = unlocks.count()
        total_coins_spent = unlocks.aggregate(total=Sum("coins_spent"))["total"] or 0

        # Unlock methods breakdown
        unlock_methods = unlocks.values("unlock_method").annotate(count=Count("id"))
        unlock_methods_breakdown = {
            item["unlock_method"]: item["count"] for item in unlock_methods
        }

        # Shows progress analysis
        watched_episodes = unlocks.values_list("episode_id", flat=True)
        watched_shows = Show.objects.filter(
            episodes__id__in=watched_episodes
        ).distinct()

        shows_in_progress = 0
        completed_shows = 0

        for show in watched_shows:
            total_episodes = show.episodes.filter(
                Q(is_active=True),
                Q(season__isnull=True) | Q(season__is_active=True),
            ).count()
            watched_count = show.episodes.filter(
                id__in=watched_episodes, is_active=True
            ).count()

            if watched_count == total_episodes:
                completed_shows += 1
            elif watched_count > 0:
                shows_in_progress += 1

        # Favorite genres analysis
        favorite_genres = list(
            Show.objects.filter(episodes__id__in=watched_episodes)
            .values_list("genre__name", flat=True)
            .annotate(count=Count("genre"))
            .order_by("-count")[:5]
        )

        # Recent unlocks
        recent_unlocks = unlocks.select_related("episode", "episode__show").order_by(
            "-unlocked_at"
        )[:10]

        data = {
            "total_unlocks": total_unlocks,
            "total_coins_spent": total_coins_spent,
            "unlock_methods_breakdown": unlock_methods_breakdown,
            "shows_in_progress": shows_in_progress,
            "completed_shows": completed_shows,
            "favorite_genres": [g for g in favorite_genres if g],
            "recent_unlocks": recent_unlocks,
        }

        serializer = UserProgressStatsSerializer(data)
        return Response(serializer.data)


class HomeScreenView(APIView):
    permission_classes = [IsAuthenticated]

    @cache_user_api(ttl=3600)  # 1 hour cache for home screen data
    def get(self, request):
        # Activate translation based on request language
        from utils.translation_utils import (
            activate_request_language,
            get_request_language,
        )

        language = get_request_language(request)
        activate_request_language(language)
        user = request.user
        genre_id = request.query_params.get("genre_id")
        page = int(request.query_params.get("page", 1))
        limit = int(request.query_params.get("limit", 10))
        section = request.query_params.get("section")  # Load specific section

        genre_filter = {}
        if genre_id:
            from contents.models import Genre

            try:
                genre_obj = Genre.objects.filter(
                    id=int(genre_id), is_active=True
                ).first()
                if genre_obj:
                    genre_filter = {"genre": genre_obj}
            except (ValueError, TypeError):
                pass

        # Calculate pagination offset
        offset = (page - 1) * limit

        # If loading specific section
        if section:
            return self._get_section_data(
                user, section, genre_filter, offset, limit, request
            )

        # Latest Releases (enhanced algorithm with popularity scoring)
        latest_releases_qs = (
            _exclude_disabled_language(
                Show.objects.filter(
                    is_active=True, is_coming_soon=False, **genre_filter
                ),
                user,
            )
            .select_related("genre")
            .annotate(
                # Popularity metrics
                total_views=Count("episodes__watch_history"),
                unique_viewers=Count("episodes__watch_history__user", distinct=True),
                avg_completion_rate=Avg(
                    "episodes__watch_history__completion_percentage"
                ),
                recent_activity=Count(
                    "episodes__watch_history",
                    filter=Q(
                        episodes__watch_history__session_start__gte=timezone.now()
                        - timedelta(days=7)
                    ),
                ),
                # Combined popularity score
                popularity_score=Case(
                    When(
                        total_views__gt=0,
                        then=(
                            F("total_views") * 0.3
                            + F("unique_viewers") * 0.4
                            + Coalesce(F("avg_completion_rate"), 0.0) * 0.2
                            + F("recent_activity") * 0.1
                        ),
                    ),
                    default=0.0,
                    output_field=FloatField(),
                ),
                # Optimizations: Pre-calculate counts to avoid N+1 queries in serializer
                episode_count=Count(
                    "episodes", filter=Q(episodes__is_active=True), distinct=True
                ),
                reserved_count=Count("reservations"),
                total_episode_views=Sum("episodes__total_views"),
            )
            .order_by("-popularity_score", "-created_at")
        )
        latest_releases_paginated = self._paginate_queryset(
            latest_releases_qs, offset, limit
        )

        # Coming Soon (enhanced with reservation popularity and release date priority)
        coming_soon_qs = (
            _exclude_disabled_language(
                Show.objects.filter(
                    is_active=True, is_coming_soon=True, **genre_filter
                ),
                user,
            )
            .select_related("genre")
            .annotate(
                # Reservation-based popularity
                reservation_count=Count("reservations"),
                recent_reservations=Count(
                    "reservations",
                    filter=Q(
                        reservations__created_at__gte=timezone.now() - timedelta(days=7)
                    ),
                ),
                # Calculate anticipation score based on reservations and recency
                anticipation_score=Case(
                    When(
                        reservation_count__gt=0,
                        then=(
                            F("reservation_count") * 2.0
                            + F("recent_reservations") * 5.0
                        ),
                    ),
                    default=0,
                    output_field=FloatField(),
                ),
                # Optimizations: Pre-calculate counts (reuse reservation_count as reserved_count)
                episode_count=Count(
                    "episodes", filter=Q(episodes__is_active=True), distinct=True
                ),
                reserved_count=F("reservation_count"),  # Alias for serializer
                total_episode_views=Sum("episodes__total_views"),
            )
            # Most anticipated first, then by release order
            .order_by("-anticipation_score", "created_at")
        )
        coming_soon_paginated = self._paginate_queryset(coming_soon_qs, offset, limit)

        # You Might Like (based on user's watch history)
        # Get genres from user's recently watched shows
        recent_watch_history = (
            VideoWatchHistory.objects.filter(user=user)
            .select_related("episode", "episode__show", "episode__show__genre")
            .order_by("-session_start")
            .values("episode__show_id", "episode__show__genre_id")
            .distinct()[:20]  # Limit to recent activity
        )

        watched_show_ids = [
            history["episode__show_id"] for history in recent_watch_history
        ]
        watched_genre_ids = [
            history["episode__show__genre_id"]
            for history in recent_watch_history
            if history["episode__show__genre_id"]
        ]

        you_might_like_qs = (
            _exclude_disabled_language(
                Show.objects.filter(
                    is_active=True,
                    genre_id__in=watched_genre_ids,
                    is_coming_soon=False,
                    **genre_filter,
                ),
                user,
            )
            .exclude(id__in=watched_show_ids)
            .select_related("genre")
            .annotate(
                # Optimizations: Pre-calculate counts to avoid N+1 queries
                episode_count=Count(
                    "episodes", filter=Q(episodes__is_active=True), distinct=True
                ),
                reserved_count=Count("reservations"),
                total_episode_views=Sum("episodes__total_views"),
            )
            .distinct()
        )
        you_might_like_paginated = self._paginate_queryset(
            you_might_like_qs, offset, limit
        )

        data = {
            "latest_releases": {
                "items": ShowListSerializer(
                    latest_releases_paginated["items"],
                    many=True,
                    context={"request": request},
                ).data,
                "pagination": {
                    "has_next_page": latest_releases_paginated["has_next_page"],
                    "total_count": latest_releases_paginated["total_count"],
                    "current_page": page,
                    "items_per_page": limit,
                },
            },
            "coming_soon": {
                "items": ShowListSerializer(
                    coming_soon_paginated["items"],
                    many=True,
                    context={"request": request},
                ).data,
                "pagination": {
                    "has_next_page": coming_soon_paginated["has_next_page"],
                    "total_count": coming_soon_paginated["total_count"],
                    "current_page": page,
                    "items_per_page": limit,
                },
            },
            "you_might_like": {
                "items": ShowListSerializer(
                    you_might_like_paginated["items"],
                    many=True,
                    context={"request": request},
                ).data,
                "pagination": {
                    "has_next_page": you_might_like_paginated["has_next_page"],
                    "total_count": you_might_like_paginated["total_count"],
                    "current_page": page,
                    "items_per_page": limit,
                },
            },
        }

        return etag_response(request, data)

    def _paginate_list(self, items_list, offset, limit):
        """Helper to paginate a Python list"""
        total_count = len(items_list)
        paginated_items = items_list[offset : offset + limit]
        has_next = offset + limit < total_count

        return {
            "items": paginated_items,
            "has_next_page": has_next,
            "total_count": total_count,
        }

    def _paginate_queryset(self, queryset, offset, limit):
        """Helper to paginate Django queryset"""
        total_count = queryset.count()
        items = list(queryset[offset : offset + limit])
        has_next = offset + limit < total_count

        return {"items": items, "has_next_page": has_next, "total_count": total_count}

    def _get_section_data(
        self, user, section_name, genre_filter, offset, limit, request
    ):
        """Load more data for a specific section"""

        if section_name == "latest_releases":
            # Enhanced Latest Releases with popularity scoring
            queryset = (
                _exclude_disabled_language(
                    Show.objects.filter(
                        is_active=True, is_coming_soon=False, **genre_filter
                    ),
                    user,
                )
                .select_related("genre")
                .annotate(
                    total_views=Count("episodes__watch_history"),
                    unique_viewers=Count(
                        "episodes__watch_history__user", distinct=True
                    ),
                    avg_completion_rate=Avg(
                        "episodes__watch_history__completion_percentage"
                    ),
                    recent_activity=Count(
                        "episodes__watch_history",
                        filter=Q(
                            episodes__watch_history__session_start__gte=timezone.now()
                            - timedelta(days=7)
                        ),
                    ),
                    popularity_score=Case(
                        When(
                            total_views__gt=0,
                            then=(
                                F("total_views") * 0.3
                                + F("unique_viewers") * 0.4
                                + Coalesce(F("avg_completion_rate"), 0.0) * 0.2
                                + F("recent_activity") * 0.1
                            ),
                        ),
                        default=0.0,
                        output_field=FloatField(),
                    ),
                    # Pre-calculate counts to avoid N+1 queries in serializer
                    episode_count=Count(
                        "episodes", filter=Q(episodes__is_active=True), distinct=True
                    ),
                    reserved_count=Count("reservations"),
                    total_episode_views=Sum("episodes__total_views"),
                )
                .order_by("-popularity_score", "-created_at")
            )
            paginated = self._paginate_queryset(queryset, offset, limit)

        elif section_name == "coming_soon":
            # Enhanced Coming Soon with reservation popularity
            queryset = (
                _exclude_disabled_language(
                    Show.objects.filter(
                        is_active=True, is_coming_soon=True, **genre_filter
                    ),
                    user,
                )
                .select_related("genre")
                .annotate(
                    reservation_count=Count("reservations"),
                    recent_reservations=Count(
                        "reservations",
                        filter=Q(
                            reservations__created_at__gte=timezone.now()
                            - timedelta(days=7)
                        ),
                    ),
                    anticipation_score=Case(
                        When(
                            reservation_count__gt=0,
                            then=(
                                F("reservation_count") * 2.0
                                + F("recent_reservations") * 5.0
                            ),
                        ),
                        default=0,
                        output_field=FloatField(),
                    ),
                    # Pre-calculate counts (reuse reservation_count as reserved_count)
                    episode_count=Count(
                        "episodes", filter=Q(episodes__is_active=True), distinct=True
                    ),
                    reserved_count=F("reservation_count"),
                    total_episode_views=Sum("episodes__total_views"),
                )
                .order_by("-anticipation_score", "created_at")
            )
            paginated = self._paginate_queryset(queryset, offset, limit)

        elif section_name == "you_might_like":
            # Get user's watch history for recommendations
            recent_watch_history = (
                VideoWatchHistory.objects.filter(user=user)
                .select_related("episode", "episode__show")
                .order_by("-session_start")
                .values("episode__show_id", "episode__show")
                .distinct()
            )

            recent_show_ids = [
                history["episode__show_id"] for history in recent_watch_history
            ]
            watched_genre_ids = Show.objects.filter(
                id__in=recent_show_ids, is_active=True, is_coming_soon=False
            ).values_list("genre_id", flat=True)

            queryset = (
                _exclude_disabled_language(
                    Show.objects.filter(
                        is_active=True,
                        genre_id__in=watched_genre_ids,
                        is_coming_soon=False,
                        **genre_filter,
                    ),
                    user,
                )
                .exclude(id__in=recent_show_ids)
                .select_related("genre")
                .annotate(
                    # Pre-calculate counts to avoid N+1 queries
                    episode_count=Count(
                        "episodes", filter=Q(episodes__is_active=True), distinct=True
                    ),
                    reserved_count=Count("reservations"),
                    total_episode_views=Sum("episodes__total_views"),
                )
                .distinct()
            )
            paginated = self._paginate_queryset(queryset, offset, limit)

        elif section_name == "trending":
            queryset = (
                _exclude_disabled_language(
                    Show.objects.filter(
                        is_active=True, is_coming_soon=False, **genre_filter
                    ),
                    user,
                )
                .select_related("genre")
                .annotate(
                    total_show_views=Sum("episodes__total_views"),
                    episode_count=Count(
                        "episodes", filter=Q(episodes__is_active=True), distinct=True
                    ),
                    reserved_count=Count("reservations"),
                    total_episode_views=Sum("episodes__total_views"),
                )
                .order_by("-total_show_views")
            )
            paginated = self._paginate_queryset(queryset, offset, limit)

        else:
            return Response(
                {"error": f"Unknown section: {section_name}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = {
            "section": section_name,
            "items": ShowListSerializer(
                paginated["items"], many=True, context={"request": request}
            ).data,
            "pagination": {
                "has_next_page": paginated["has_next_page"],
                "total_count": paginated["total_count"],
                "current_page": (offset // limit) + 1,
                "items_per_page": limit,
            },
        }
        return etag_response(request, data)


class ReserveShowView(APIView):
    permission_classes = [IsAuthenticated]

    @cache_user_api(ttl=CACHE_TTL_RESERVATIONS)
    def get(self, request):
        """
        - If ?show_id=<id> given: return { reserved: bool, reservation: {...}|null }
        - Else: return list of all reservations for this user
        """
        show_id = request.query_params.get("show_id")

        if show_id:
            try:
                reservation = (
                    Reservation.objects.select_related("show", "show__genre")
                    .prefetch_related("show__episodes")
                    .get(user=request.user, show_id=show_id)
                )
                data = ReservationSerializer(reservation).data
                return Response(
                    {"reserved": True, "reservation": data}, status=status.HTTP_200_OK
                )
            except Reservation.DoesNotExist:
                return Response(
                    {"reserved": False, "reservation": None}, status=status.HTTP_200_OK
                )

        # No show_id => list user's reservations
        qs = (
            Reservation.objects.filter(user=request.user)
            .select_related("show", "show__genre")
            .prefetch_related("show__episodes")
            .order_by("-created_at")
        )
        ser = ReservationSerializer(qs, many=True)
        return etag_response(request, ser.data)

    def post(self, request):
        show_id = request.data.get("show_id")
        if not show_id:
            return Response(
                {"error": "Show ID is required"}, status=status.HTTP_400_BAD_REQUEST
            )

        try:
            show = Show.objects.get(id=show_id, is_coming_soon=True)
        except Show.DoesNotExist:
            return Response(
                {"error": "Show not found or is not a coming soon title"},
                status=status.HTTP_404_NOT_FOUND,
            )

        reservation, created = Reservation.objects.get_or_create(
            user=request.user, show=show
        )

        if created:
            invalidate_user_api_cache(request.user.id)

        serializer = ReservationSerializer(reservation)
        return Response(
            serializer.data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    def delete(self, request):
        """
        Unreserve one or many shows in a single call.
        Expected request body: {"show_ids": [1, 2, 3, ...]}
        """
        show_ids = request.data.get("show_ids", [])

        if not show_ids or not isinstance(show_ids, list):
            return Response(
                {"error": "show_ids array is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # de-duplicate and validate ints
        try:
            ids = sorted({int(s) for s in show_ids})
        except (ValueError, TypeError):
            return Response(
                {"error": "show_ids must be an array of integers"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # find which exist before deleting (for per-id statuses)
        from .models import Reservation

        existing = set(
            Reservation.objects.filter(user=request.user, show_id__in=ids).values_list(
                "show_id", flat=True
            )
        )

        deleted_count, _ = Reservation.objects.filter(
            user=request.user, show_id__in=ids
        ).delete()

        if deleted_count > 0:
            cache_deleted = invalidate_user_api_cache(request.user.id)
            logger.info(
                f"User {request.user.id} deleted {deleted_count} reservations. "
                f"Cache invalidation deleted {cache_deleted} keys."
            )

        removed_ids = sorted(existing)
        not_found_ids = [i for i in ids if i not in existing]

        return Response(
            {
                "requested_ids": ids,
                "removed_ids": removed_ids,
                "not_found_ids": not_found_ids,
                "removed_count": len(removed_ids),
            },
            status=status.HTTP_200_OK,
        )


class SearchView(APIView):
    """
    Provides paginated search and discovery for shows.

    Returns search results when query is provided, or trending shows when browsing.
    Results include pagination metadata and view count statistics.
    """

    permission_classes = [IsAuthenticated]
    throttle_classes = [UserRateThrottle]

    def get(self, request):
        # Activate translation based on request language
        from utils.translation_utils import (
            activate_request_language,
            get_request_language,
        )

        language = get_request_language(request)
        activate_request_language(language)

        query = request.query_params.get("q", "").strip()
        page = int(request.query_params.get("page", 1))
        limit = int(request.query_params.get("limit", 20))

        # Calculate pagination offset
        offset = (page - 1) * limit

        if query:
            # Filter shows by title/description and rank by popularity
            shows_qs = (
                _exclude_disabled_language(
                    Show.objects.filter(
                        Q(title__icontains=query)
                        | Q(description__icontains=query)
                        | Q(genre__name__icontains=query),
                        is_active=True,
                        is_coming_soon=False,
                    ),
                    request.user,
                )
                .select_related("genre")
                .annotate(total_views=Coalesce(Sum("episodes__total_views"), 0))
                .order_by("-total_views", "title")
            )
        else:
            # Return the most-watched shows when no search is provided
            # Exclude coming soon titles to keep discovery focused on available content
            shows_qs = (
                _exclude_disabled_language(
                    Show.objects.filter(is_active=True, is_coming_soon=False),
                    request.user,
                )
                .select_related("genre")
                .annotate(total_views=Coalesce(Sum("episodes__total_views"), 0))
                .order_by(
                    "-total_views", "-created_at"
                )  # Most watched first, then newest
            )

        # Count total results for pagination metadata
        total_count = shows_qs.count()

        # Apply pagination slice
        shows = list(shows_qs[offset : offset + limit])

        # Determine if more results exist beyond current page
        has_next_page = offset + limit < total_count

        # Transform queryset results into API response format
        serialized_shows = []
        for show in shows:
            serialized_shows.append(
                {
                    "id": show.id,
                    "title": show.title,
                    "thumbnail": show.thumbnail if show.thumbnail else None,
                    "description": show.description,
                    "genre": (
                        {
                            "id": show.genre.id if show.genre else None,
                            "name": show.genre.name if show.genre else None,
                        }
                        if show.genre
                        else None
                    ),
                    "total_views": show.total_views,
                    "is_coming_soon": show.is_coming_soon,
                }
            )

        # You might like section
        serialized_recommendations = []
        if len(shows) == 0:
            recent_watch_history = (
                VideoWatchHistory.objects.filter(user=request.user)
                .select_related("episode", "episode__show", "episode__show__genre")
                .order_by("-session_start")
                .values("episode__show_id", "episode__show__genre_id")
                .distinct()[:10]
            )

            watched_show_ids = [
                history["episode__show_id"] for history in recent_watch_history
            ]
            watched_genre_ids = [
                history["episode__show__genre_id"]
                for history in recent_watch_history
                if history["episode__show__genre_id"]
            ]

            recommendations_qs = (
                _exclude_disabled_language(
                    Show.objects.filter(
                        is_active=True,
                        is_coming_soon=False,
                        genre_id__in=watched_genre_ids,
                    ),
                    request.user,
                )
                .exclude(id__in=watched_show_ids)
                .select_related("genre")
                .annotate(total_views=Count("episodes"))
                .distinct()
                .order_by("-created_at")[:10]
            )

            if not watched_genre_ids:
                recommendations_qs = (
                    _exclude_disabled_language(
                        Show.objects.filter(is_active=True, is_coming_soon=False),
                        request.user,
                    )
                    .select_related("genre")
                    .annotate(total_views=Count("episodes"))
                    .order_by("-created_at")[:10]
                )

            for rec in recommendations_qs:
                serialized_recommendations.append(
                    {
                        "id": rec.id,
                        "title": rec.title,
                        "thumbnail": rec.thumbnail or None,
                        "description": rec.description,
                        "genre": (
                            {
                                "id": rec.genre.id if rec.genre else None,
                                "name": rec.genre.name if rec.genre else None,
                            }
                            if rec.genre
                            else None
                        ),
                        "total_views": getattr(rec, "total_views", 0),
                        "is_coming_soon": rec.is_coming_soon,
                    }
                )

        response_data = {
            "results": serialized_shows,
            "pagination": {
                "has_next_page": has_next_page,
                "total_count": total_count,
                "current_page": page,
                "items_per_page": limit,
                "total_pages": (total_count + limit - 1) // limit,
            },
            "query": query,
        }

        if len(shows) == 0:
            response_data["you_might_like"] = serialized_recommendations

        return Response(response_data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@cache_user_api(ttl=CACHE_TTL_EPISODES)
def get_episodes_list(request, show_id):
    """
    Get minimal episode list for a show with locked status for current user
    """
    # Filter for active episodes, check is_streamable via Python since it's a property
    all_episodes = (
        Episode.objects.filter(show_id=show_id, is_active=True, show__is_active=True)
        .select_related("season")
        .order_by("season__number", "episode_number")
    )
    # Filter to only streamable episodes
    episodes = [
        ep
        for ep in all_episodes
        if ep.is_streamable and (not ep.season or ep.season.is_active)
    ]
    serializer = EpisodeListSerializer(
        episodes, many=True, context={"request": request}
    )
    return Response(serializer.data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@cache_user_api(ttl=CACHE_TTL_EPISODES)
def get_episodes_with_seasons(request, show_id):
    """
    Get episode list for a show grouped by season with locked status for current user.
    Returns show metadata and episodes organized by season.
    New structured format for enhanced episode modal.
    """
    from contents.models import Season, TrailerLike
    from contents.serializers import ShowSerializer

    # Optimize show query with proper select_related and prefetch_related at view level
    show = get_object_or_404(
        Show.objects.filter(id=show_id, is_active=True)
        .select_related("genre")
        .prefetch_related("trailers")
        .annotate(avg_rating=Avg("ratings__rating"), rating_count=Count("ratings"))
    )

    # Prefetch which trailers the current user has liked (single query to avoid N+1)
    liked_trailer_ids = set(
        TrailerLike.objects.filter(
            user=request.user, trailer__show_id=show_id
        ).values_list("trailer_id", flat=True)
    )

    all_episodes = (
        Episode.objects.filter(show_id=show_id, is_active=True)
        .select_related("season", "show", "show__genre")
        .order_by("season__number", "episode_number")
    )

    episodes = [ep for ep in all_episodes if ep.is_streamable]

    episodes_by_season = {}
    for episode in episodes:
        if episode.season and not episode.season.is_active:
            continue

        season_num = episode.season.number if episode.season else 1
        season_title = (
            episode.season.title if episode.season else f"Season {season_num}"
        )

        if season_num not in episodes_by_season:
            episodes_by_season[season_num] = {
                "season_number": season_num,
                "season_title": season_title,
                "episodes": [],
            }
        episodes_by_season[season_num]["episodes"].append(episode)

    seasons_data = []
    for season_num in sorted(episodes_by_season.keys()):
        season_info = episodes_by_season[season_num]
        serialized_episodes = EpisodeListSerializer(
            season_info["episodes"], many=True, context={"request": request}
        ).data

        seasons_data.append(
            {
                "season_number": season_info["season_number"],
                "season_title": season_info["season_title"],
                "episode_count": len(serialized_episodes),
                "episodes": serialized_episodes,
            }
        )

    return Response(
        {
            "show": ShowSerializer(
                show,
                context={"request": request, "liked_trailer_ids": liked_trailer_ids},
            ).data,
            "total_episodes": len(episodes),
            "total_seasons": len(seasons_data),
            "seasons": seasons_data,
        }
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@cache_user_api(ttl=CACHE_TTL_TRAILERS)
def get_trailers_list(request, show_id):
    """
    Get list of active trailers for a show.
    ONLY returns trailers that have videos in the user's preferred audio language.
    Trailers are promotional content, no access control needed.
    """
    from contents.models import Trailer
    from contents.serializers import TrailerListSerializer

    # Get user's preferred language
    user_language = _get_user_language_code(request.user)

    # Filter for active trailers
    all_trailers = Trailer.objects.filter(
        show_id=show_id,
        is_active=True,
        show__is_active=True,
    ).order_by("order")

    # Filter to only trailers that:
    # 1. Are streamable
    # 2. Have video in user's preferred language on their primary provider
    filtered_trailers = []
    for trailer in all_trailers:
        if not trailer.is_streamable:
            continue

        # Check if trailer has video in user's preferred language
        provider = trailer.primary_provider
        video_id = trailer.get_language_video_id(user_language, provider)

        if video_id:
            # Check if the video is ready on that provider
            status = trailer.get_language_status(user_language, provider)
            if status == "ready":
                filtered_trailers.append(trailer)

    serializer = TrailerListSerializer(
        filtered_trailers, many=True, context={"request": request}
    )
    return Response(serializer.data)


class FollowingShowsView(APIView):
    """
    Manage Following Shows (user's bookmarked shows)
    Base URL: /api/user_progress/following/shows/
    """

    permission_classes = [IsAuthenticated]

    # GET /following/shows/
    @cache_user_api(ttl=3600)  # 1 hour cache for following shows
    def get(self, request):
        saved_qs = (
            _exclude_disabled_language(
                SavedShow.objects.filter(
                    user=request.user, show__is_active=True, show__is_coming_soon=False
                ),
                request.user,
                show_field_prefix="show__",
            )
            .select_related("show")
            .order_by("-created_at")
        )

        following_serializer = SavedShowSerializer(
            saved_qs, many=True, context={"request": request}
        )

        trending_qs = (
            _exclude_disabled_language(
                Show.objects.filter(is_active=True, is_coming_soon=False),
                request.user,
            )
            .annotate(total_show_views=Sum("episodes__total_views"))
            .order_by("-total_show_views")[:9]
        )

        trending_serializer = ShowListSerializer(
            trending_qs, many=True, context={"request": request}
        )

        data = {
            "following": following_serializer.data,
            "trending": trending_serializer.data,
        }

        return etag_response(request, data)

    # DELETE /following/shows/ (bulk removal)
    def delete(self, request):
        show_ids = request.data.get("show_ids", [])

        if not show_ids or not isinstance(show_ids, list):
            return Response(
                {"error": "show_ids array is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            show_ids = [int(sid) for sid in show_ids]
        except (ValueError, TypeError):
            return Response(
                {"error": "show_ids must be an array of integers"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        deleted_count, _ = SavedShow.objects.filter(
            user=request.user, show_id__in=show_ids
        ).delete()

        if deleted_count > 0:
            cache_deleted = invalidate_user_api_cache(request.user.id)
            logger.info(
                f"User {request.user.id} removed {deleted_count} shows from Following. "
                f"Cache invalidation deleted {cache_deleted} keys."
            )

        return Response(
            {"message": f"Removed {len(show_ids)} shows from Following"},
            status=status.HTTP_200_OK,
        )


class FollowingShowsActionsViewSet(viewsets.GenericViewSet):
    permission_classes = [IsAuthenticated]
    queryset = SavedShow.objects.all()

    # POST /following/actions/add/
    @action(detail=False, methods=["post"], url_path="add")
    def add(self, request):
        ser = ShowBookmarkRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        show_id = ser.validated_data["show_id"]

        show = get_object_or_404(Show, id=show_id, is_active=True)
        obj, created = SavedShow.objects.get_or_create(user=request.user, show=show)

        if created:
            capture_event(
                "show_bookmarked",
                request.user.id,
                {
                    "show_id": show.id,
                    "show_title": show.title,
                    "genre": show.genre.name if show.genre else "Unknown",
                },
            )

        cache_deleted = invalidate_user_api_cache(request.user.id)
        logger.info(
            f"User {request.user.id} added show {show.id} to Following (created={created}). "
            f"Cache invalidation deleted {cache_deleted} keys."
        )

        return Response(
            {"show_id": show.id, "bookmarked": True, "created": created},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    # DELETE /following/actions/remove/<show_id>/
    @action(detail=False, methods=["delete"], url_path=r"remove/(?P<show_id>\d+)")
    def remove(self, request, show_id=None):
        show = get_object_or_404(Show, id=show_id, is_active=True)

        deleted_count, _ = SavedShow.objects.filter(
            user=request.user, show=show
        ).delete()

        if deleted_count > 0:
            capture_event(
                "show_unbookmarked",
                request.user.id,
                {
                    "show_id": show.id,
                    "show_title": show.title,
                    "genre": show.genre.name if show.genre else "Unknown",
                },
            )
            # Invalidate cache and log the result
            cache_deleted = invalidate_user_api_cache(request.user.id)
            logger.info(
                f"User {request.user.id} removed show {show.id} from Following. "
                f"Cache invalidation deleted {cache_deleted} keys."
            )
            return Response(
                {
                    "show_id": show.id,
                    "bookmarked": False,
                    "message": "Show removed from Following",
                },
                status=status.HTTP_200_OK,
            )

        return Response(
            {"error": "Show not found in Following"},
            status=status.HTTP_404_NOT_FOUND,
        )


# Continue Watching API Views


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@cache_user_api(ttl=3600)  # 1 hour cache for continue watching episodes
def continue_watching_episodes(request):
    """Returns episodes for continue watching based on: most recent episode is NOT last OR is last but NOT completed"""
    limit = int(request.GET.get("limit", 10))
    genre_id = request.GET.get("genre_id")

    from contents.models import Show

    # Build genre filter if specified
    genre_filter = {}
    if genre_id:
        try:
            from contents.models import Genre

            genre = Genre.objects.get(id=int(genre_id), is_active=True)
            genre_filter["genre"] = genre
        except (Genre.DoesNotExist, ValueError, TypeError):
            pass  # If genre doesn't exist or invalid id, ignore filter

    # Get all shows that have been watched, applying genre filter if specified
    watched_shows_qs = (
        EpisodeResumeState.objects.filter(
            user=request.user,
            watch_percentage__gt=0,
            episode__show__is_active=True,
            episode__show__is_coming_soon=False,
        )
        .values_list("episode__show", flat=True)
        .distinct()
    )

    if genre_filter:
        watched_shows_qs = watched_shows_qs.filter(
            episode__show__genre=genre_filter["genre"]
        )

    watched_shows = list(watched_shows_qs)

    # Fetch all shows in bulk to avoid N+1 queries
    shows_map = Show.objects.in_bulk(watched_shows, field_name="id")

    data = []
    timestamp_map = {}  # Separate map for sorting

    for show_id in watched_shows:
        show = shows_map.get(show_id)

        # Skip if show doesn't exist, is not active, or is coming soon
        if not show or not show.is_active or show.is_coming_soon:
            continue

        # Get the last episode in the series
        last_episode = None
        for ep in (
            show.episodes.filter(is_active=True)
            .select_related("season")
            .order_by("-episode_number")
        ):
            if not ep.season or ep.season.is_active:
                last_episode = ep
                break

        if not last_episode:
            continue

        # Check if last episode is completed
        last_episode_completed = False
        try:
            last_episode_state = EpisodeResumeState.objects.get(
                user=request.user, episode=last_episode
            )
            last_episode_completed = last_episode_state.is_completed
        except EpisodeResumeState.DoesNotExist:
            pass

        # Get the most recently watched episode for this show
        most_recent_state = None
        for state in (
            EpisodeResumeState.objects.filter(
                user=request.user,
                episode__show=show,
                watch_percentage__gt=0,
            )
            .select_related("episode", "episode__season")
            .order_by("-last_watched_at")
        ):
            if not state.episode.season or state.episode.season.is_active:
                most_recent_state = state
                break

        if not most_recent_state:
            continue

        most_recent_episode = most_recent_state.episode

        # Logic: Show in Continue Watching if:
        # 1. Most recent episode is NOT the last episode, OR
        # 2. Most recent episode IS the last episode but NOT completed
        should_show_in_continue = (
            most_recent_episode.id != last_episode.id  # Not the last episode
            or
            # Last episode but not completed
            (most_recent_episode.id == last_episode.id and not last_episode_completed)
        )

        if should_show_in_continue:
            episode_data = {
                "episode_id": most_recent_episode.id,
                "show_id": show.id,
                "show_title": show.title,
                "episode_title": most_recent_episode.title,
                "episode_number": most_recent_episode.episode_number,
                # Use show's thumbnail, fallback to None if empty
                "thumbnail_url": show.thumbnail or None,
            }
            # Store timestamp separately for sorting (avoid N+1 query during sort)
            timestamp_map[most_recent_episode.id] = most_recent_state.last_watched_at
            data.append(episode_data)

    # Sort by most recently watched (using separate timestamp map)
    data.sort(key=lambda x: timestamp_map[x["episode_id"]], reverse=True)

    return etag_response(request, {"continue_watching": data[:limit]})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@cache_user_api(ttl=3600)  # 1 hour cache for continue watching series
def continue_watching_series(request):
    """Returns series for continue watching based on: most recent episode is NOT last OR is last but NOT completed"""
    limit = int(request.GET.get("limit", 6))
    genre_id = request.GET.get("genre_id")

    from contents.models import Show

    # Build genre filter if specified
    genre_filter = {}
    if genre_id:
        try:
            from contents.models import Genre

            genre = Genre.objects.get(id=int(genre_id), is_active=True)
            genre_filter["genre"] = genre
        except (Genre.DoesNotExist, ValueError, TypeError):
            pass  # If genre doesn't exist or invalid id, ignore filter

    # Get all shows that have been watched, applying genre filter if specified
    watched_shows_qs = (
        EpisodeResumeState.objects.filter(
            user=request.user,
            watch_percentage__gt=0,
            episode__show__is_active=True,
            episode__show__is_coming_soon=False,
        )
        .values_list("episode__show", flat=True)
        .distinct()
    )

    if genre_filter:
        watched_shows_qs = watched_shows_qs.filter(
            episode__show__genre=genre_filter["genre"]
        )

    watched_shows = list(watched_shows_qs)

    data = []
    seen_shows = set()  # Track processed shows to prevent duplicates

    for show_id in watched_shows:
        # Skip if we've already processed this show
        if show_id in seen_shows:
            continue
        seen_shows.add(show_id)

        show = _exclude_disabled_language(
            Show.objects.filter(id=show_id, is_active=True, is_coming_soon=False),
            request.user,
        ).first()

        # Skip if show is not active or disabled for user's language
        if not show:
            continue

        # Get the last episode in the series
        last_episode = None
        for ep in (
            show.episodes.filter(is_active=True)
            .select_related("season")
            .order_by("-episode_number")
        ):
            if not ep.season or ep.season.is_active:
                last_episode = ep
                break
            continue

        # Check if last episode is completed
        last_episode_completed = False
        try:
            last_episode_state = EpisodeResumeState.objects.get(
                user=request.user, episode=last_episode
            )
            last_episode_completed = last_episode_state.is_completed
        except EpisodeResumeState.DoesNotExist:
            pass

        # Get the most recently watched episode for this show
        most_recent_state = None
        for state in (
            EpisodeResumeState.objects.filter(
                user=request.user,
                episode__show=show,
                watch_percentage__gt=0,
            )
            .select_related("episode", "episode__season")
            .order_by("-last_watched_at")
        ):
            if not state.episode.season or state.episode.season.is_active:
                most_recent_state = state
                break

        if not most_recent_state:
            continue

        most_recent_episode = most_recent_state.episode

        # Logic: Show in Continue Watching if:
        # 1. Most recent episode is NOT the last episode, OR
        # 2. Most recent episode IS the last episode but NOT completed
        should_show_in_continue = (
            most_recent_episode.id != last_episode.id  # Not the last episode
            or
            # Last episode but not completed
            (most_recent_episode.id == last_episode.id and not last_episode_completed)
        )

        if should_show_in_continue:
            # Show the most recent episode (from start if it's the last episode)
            next_episode = most_recent_episode

            season_count = show.seasons.filter(is_active=True).count()
            series_data = {
                "show_id": show.id,
                "show_title": show.title,
                # Use thumbnail field, fallback to None if empty
                "show_thumbnail": show.thumbnail or None,
                "season_count": season_count,
                "next_episode": {
                    "episode_id": next_episode.id,
                    "episode_number": next_episode.episode_number,
                    "episode_title": next_episode.title,
                    "season_number": (
                        next_episode.season.number if next_episode.season else None
                    ),
                },
            }
            data.append(series_data)

    # Sort by most recently watched
    data.sort(
        key=lambda x: EpisodeResumeState.objects.filter(
            user=request.user, episode_id=x["next_episode"]["episode_id"]
        )
        .first()
        .last_watched_at,
        reverse=True,
    )

    # Final deduplication by show_id (in case of any edge cases)
    seen_show_ids = set()
    deduplicated_data = []
    for item in data:
        if item["show_id"] not in seen_show_ids:
            seen_show_ids.add(item["show_id"])
            deduplicated_data.append(item)

    return etag_response(
        request, {"continue_watching_series": deduplicated_data[:limit]}
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def update_watch_progress(request):
    """Updates watch progress for an episode"""
    episode_id = request.data.get("episode_id")
    position_seconds = float(request.data.get("position_seconds", 0))
    duration_seconds = request.data.get("duration_seconds")
    device_type = request.data.get("device_type", "mobile")

    if duration_seconds:
        duration_seconds = float(duration_seconds)

    result = ContinueWatchingService.update_watch_progress(
        user=request.user,
        episode_id=episode_id,
        position_seconds=position_seconds,
        duration_seconds=duration_seconds,
        device_type=device_type,
    )

    if result["success"]:
        return Response(result)
    else:
        return Response({"error": result["error"]}, status=400)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def next_episode_to_watch(request, show_id):
    """Returns the next episode to watch in a series"""
    next_episode = ContinueWatchingService.get_next_episode_to_watch(
        user=request.user, show_id=show_id
    )

    if next_episode:
        episode_data = {
            "episode_id": next_episode.id,
            "episode_number": next_episode.episode_number,
            "episode_title": next_episode.title,
            "show_id": next_episode.show.id,
            "show_title": next_episode.show.title,
        }
        return Response({"next_episode": episode_data})
    else:
        return Response({"next_episode": None})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def watch_again_series(request):
    """Returns series for watch again based on: last episode completed at least once"""
    limit = int(request.GET.get("limit", 6))
    genre_id = request.GET.get("genre_id")

    from contents.models import Show

    # Build genre filter if specified
    genre_filter = {}
    if genre_id:
        try:
            from contents.models import Genre

            genre = Genre.objects.get(id=int(genre_id), is_active=True)
            genre_filter["genre"] = genre
        except (Genre.DoesNotExist, ValueError, TypeError):
            pass  # If genre doesn't exist or invalid id, ignore filter

    # Get all shows that have been watched, applying genre filter if specified
    watched_shows_qs = (
        EpisodeResumeState.objects.filter(
            user=request.user,
            watch_percentage__gt=0,
            episode__show__is_active=True,
            episode__show__is_coming_soon=False,
        )
        .values_list("episode__show", flat=True)
        .distinct()
    )

    if genre_filter:
        watched_shows_qs = watched_shows_qs.filter(
            episode__show__genre=genre_filter["genre"]
        )

    watched_shows = list(watched_shows_qs)

    # Check which shows have their last episode completed
    completed_series = []
    seen_shows = set()  # Track processed shows to prevent duplicates

    for show_id in watched_shows:
        # Skip if we've already processed this show
        if show_id in seen_shows:
            continue
        seen_shows.add(show_id)

        show = _exclude_disabled_language(
            Show.objects.filter(id=show_id, is_active=True, is_coming_soon=False),
            request.user,
        ).first()

        # Skip if show is not active or disabled for user's language
        if not show:
            continue

        # Get the last episode (highest episode number) in the series
        last_episode = None
        for ep in (
            show.episodes.filter(is_active=True)
            .select_related("season")
            .order_by("-episode_number")
        ):
            if not ep.season or ep.season.is_active:
                last_episode = ep
                break

        if last_episode:
            # Check if the last episode is completed
            try:
                last_episode_state = EpisodeResumeState.objects.get(
                    user=request.user, episode=last_episode
                )

                # If the last episode is completed, add to watch again
                if last_episode_state.is_completed:
                    completed_series.append(
                        {
                            "show": show,
                            "last_watched": last_episode_state.last_watched_at,
                        }
                    )

            except EpisodeResumeState.DoesNotExist:
                # Last episode not watched yet, series not completed
                continue

    # Sort by most recently completed
    completed_series.sort(key=lambda x: x["last_watched"], reverse=True)

    # Apply limit and format response
    shows_data = []
    seen_show_ids = set()  # Final deduplication by show_id

    for item in completed_series:
        show = item["show"]

        # Skip if we've already added this show
        if show.id in seen_show_ids:
            continue
        seen_show_ids.add(show.id)

        # Get the first episode for restart
        first_episode = None
        for ep in (
            show.episodes.filter(is_active=True)
            .select_related("season")
            .order_by("episode_number")
        ):
            if not ep.season or ep.season.is_active:
                first_episode = ep
                break

        if first_episode:
            season_count = show.seasons.filter(is_active=True).count()
            series_data = {
                "show_id": show.id,
                "show_title": show.title,
                # Use thumbnail field, fallback to None if empty
                "show_thumbnail": show.thumbnail or None,
                "season_count": season_count,
                "first_episode": {
                    "episode_id": first_episode.id,
                    "episode_number": first_episode.episode_number,
                    "episode_title": first_episode.title,
                    "season_number": (
                        first_episode.season.number if first_episode.season else None
                    ),
                },
                "total_episodes": len(
                    [
                        ep
                        for ep in show.episodes.filter(is_active=True).select_related(
                            "season"
                        )
                        if not ep.season or ep.season.is_active
                    ]
                ),
                "completion_status": "completed",
            }
            shows_data.append(series_data)

            # Stop if we've reached the limit
            if len(shows_data) >= limit:
                break

    return etag_response(request, {"watch_again_series": shows_data})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def watch_again_episodes(request):
    """Returns completed episodes that can be watched again"""
    limit = int(request.GET.get("limit", 10))
    genre_id = request.GET.get("genre_id")

    # Build genre filter if specified
    genre_filter = {}
    if genre_id:
        try:
            from contents.models import Genre

            genre = Genre.objects.get(id=int(genre_id), is_active=True)
            genre_filter["episode__show__genre"] = genre
        except (Genre.DoesNotExist, ValueError, TypeError):
            pass  # If genre doesn't exist or invalid id, ignore filter

    # Get completed episodes sorted by most recently completed, applying genre filter if specified
    completed_episodes_qs = EpisodeResumeState.objects.filter(
        user=request.user,
        is_completed=True,
        episode__show__is_active=True,
        episode__show__is_coming_soon=False,
    ).select_related("episode", "episode__show", "episode__season")

    if genre_filter:
        completed_episodes_qs = completed_episodes_qs.filter(**genre_filter)

    completed_episodes = completed_episodes_qs.order_by("-last_watched_at")[:limit]

    data = []
    for resume_state in completed_episodes:
        episode = resume_state.episode

        if episode.season and not episode.season.is_active:
            continue

        episode_data = {
            "episode_id": episode.id,
            "show_id": episode.show.id,
            "show_title": episode.show.title,
            "episode_title": episode.title,
            "episode_number": episode.episode_number,
            # Use show's thumbnail, fallback to None if empty
            "thumbnail_url": episode.show.thumbnail or None,
            "completed_at": resume_state.last_watched_at,
            "watch_percentage": resume_state.watch_percentage,
        }
        data.append(episode_data)

    return etag_response(request, {"watch_again_episodes": data})


def get_provider_metadata(episode):
    """
    Get video metadata based on episode's video provider.

    Returns thumbnail and poster URLs for the appropriate provider.
    Used across multiple views for consistent metadata retrieval.
    """
    if episode.primary_provider == "bunny":
        return get_bunny_metadata(episode)
    else:  # Default to Cloudflare
        from contents.cloudflare_utils import get_stream_urls

        return get_stream_urls(episode) or {}


def get_bunny_metadata(episode):
    """
    Get Bunny CDN metadata including thumbnail URLs.

    Returns standardized metadata structure with thumbnail and poster URLs.
    """
    if not episode.bunny_video_id:
        return {}

    # Use episode's built-in thumbnail method which handles provider detection
    thumbnail_url = episode.get_thumbnail_url()

    return {
        "thumbnail": thumbnail_url,
        "poster": thumbnail_url,  # Use same URL for poster
    }


# ============================================================================
# TRAILER STREAMING VIEWS
# ============================================================================


class TrailerPlaybackView(APIView):
    """
    Trailer playback metadata endpoint (public promotional content)

    Trailers are free promotional content that don't require unlock/access checks.
    This endpoint provides all metadata needed for video player initialization.
    """

    permission_classes = [IsAuthenticated]
    throttle_classes = [VideoAccessThrottle]

    @cache_public_api(ttl=CACHE_TTL_TRAILERS)
    def get(self, request, trailer_id):
        """Get comprehensive trailer playback data"""
        try:
            from contents.models import Trailer

            trailer = get_object_or_404(Trailer, id=trailer_id, is_active=True)

            # Check if trailer is streamable
            if not trailer.is_streamable:
                return Response(
                    {
                        "error": "Trailer not available for streaming",
                        "trailer_id": trailer_id,
                        "processing_status": trailer.current_processing_status,
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

            # Sync metadata if not synced
            if not trailer.metadata_synced:
                trailer.sync_metadata()
                trailer.refresh_from_db()

            # Build response data
            data = {
                "trailer_id": trailer.id,
                "show_id": trailer.show.id,
                "show_title": trailer.show.title,
                "title": trailer.show.title,
                "order": trailer.order,
                "video_duration": trailer.video_duration or 0,
                "primary_provider": trailer.primary_provider,
                "is_streamable": trailer.is_streamable,
                "available_languages": trailer.available_languages,
                "created_at": (
                    trailer.created_at.isoformat() if trailer.created_at else None
                ),
                "metadata_synced": trailer.metadata_synced,
            }

            logger.info(
                f"Trailer playback data retrieved: trailer={trailer_id}, user={request.user.id}"
            )

            return Response(data, status=status.HTTP_200_OK)

        except Exception as e:
            logger.error(f"Error fetching trailer playback data: {e}", exc_info=True)
            return Response(
                {"error": "Failed to load trailer data"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class TrailerVideoStreamView(APIView):
    """
    Generate authenticated streaming URL for trailers

    Trailers are free promotional content - no access checks required.
    Generates signed streaming URLs with appropriate token duration.
    """

    permission_classes = [IsAuthenticated]
    throttle_classes = [VideoAccessThrottle]

    def post(self, request):
        """
        Generate authenticated streaming URL for trailer

        Request body:
        {
            "trailer_id": int,
            "language_code": str (optional)
        }

        Returns:
        {
            "stream_url": str,
            "expires_in": int,
            "provider": str,
            "trailer_id": int,
            "language_code": str
        }
        """
        start_time = time.time()

        try:
            from contents.models import Trailer

            trailer_id = request.data.get("trailer_id")

            if not trailer_id:
                return Response(
                    {"error": "trailer_id is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Use user's preferred language
            language_code = _get_user_language_code(request.user)

            trailer = get_object_or_404(Trailer, id=trailer_id, is_active=True)

            # Check if trailer has video in the requested language on primary provider
            provider = trailer.primary_provider
            video_id = trailer.get_language_video_id(language_code, provider)
            video_status = trailer.get_language_status(language_code, provider)

            if not video_id or video_status != "ready":
                return Response(
                    {
                        "error": f"Trailer not available in {language_code} language",
                        "trailer_id": trailer_id,
                        "language_code": language_code,
                        "provider": provider,
                        "status": video_status or "not_uploaded",
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

            # Sync metadata if not synced
            if not trailer.metadata_synced:
                trailer.sync_metadata()
                trailer.refresh_from_db()

            video_duration = trailer.video_duration or 0

            # Determine token expiration based on video length
            if video_duration > 0:
                safe_duration = min(
                    int(video_duration + 600),  # Video length + 10 minutes buffer
                    3600,  # Maximum 1 hour
                )
            else:
                safe_duration = 1800  # 30 minutes default

            # Generate streaming URL
            stream_url = self._create_trailer_stream_url(
                trailer, safe_duration, language_code
            )

            if not stream_url:
                return Response(
                    {"error": "Failed to generate stream URL"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            duration = time.time() - start_time
            logger.info(
                f"Trailer stream URL generated: trailer={trailer_id}, "
                f"user={request.user.id}, duration={duration:.3f}s"
            )

            return Response(
                {
                    "stream_url": stream_url,
                    "expires_in": safe_duration,
                    "provider": trailer.primary_provider,
                    "trailer_id": trailer_id,
                    "language_code": language_code or "default",
                    "video_duration": video_duration,
                },
                status=status.HTTP_200_OK,
            )

        except Exception as e:
            duration = time.time() - start_time
            logger.error(
                f"Trailer stream request failed: {duration:.3f}s, error={e}",
                exc_info=True,
            )
            # Include more details in development
            error_detail = str(e) if settings.DEBUG else "Internal server error"
            return Response(
                {"error": error_detail, "detail": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def _create_trailer_stream_url(self, trailer, expires_in=1800, language_code=None):
        """
        Create signed streaming URL for trailer based on provider.
        Strictly uses the selected provider - NO fallback to other providers.
        Requires language_code to be specified.

        Args:
            trailer: Trailer instance
            expires_in: Token expiration in seconds
            language_code: REQUIRED language code for language-specific video

        Returns:
            Signed streaming URL string or None
        """
        provider = trailer.primary_provider

        # Language code is required
        if not language_code:
            logger.error(
                f"Language code is required for trailer {trailer.id} streaming"
            )
            return None

        # Get video ID for the specified language on the PRIMARY provider only
        video_id = trailer.get_language_video_id(language_code, provider)

        if not video_id:
            logger.error(
                f"No video ID found for trailer {trailer.id} "
                f"(language: {language_code}, provider: {provider})"
            )
            return None

        try:
            if provider == "bunny":
                return self._create_bunny_trailer_stream_url(video_id, expires_in)
            else:  # Cloudflare
                return self._create_cloudflare_trailer_stream_url(video_id, expires_in)
        except Exception as e:
            logger.error(
                f"Error creating stream URL for trailer {trailer.id}: {e}",
                exc_info=True,
            )
            return None

    def _create_cloudflare_trailer_stream_url(self, video_id, expires_in=1800):
        """Create signed Cloudflare Stream URL for trailer"""
        if not video_id:
            raise ValueError("No Cloudflare video ID provided")

        from contents.stream_key_manager import create_signed_token

        # Generate signed token for Cloudflare Stream
        signed_token = create_signed_token(
            video_id=video_id, expires_in=expires_in, downloadable=False
        )

        # Return manifest URL with signed token
        return f"https://videodelivery.net/{signed_token}/manifest/video.m3u8"

    def _create_bunny_trailer_stream_url(self, video_id, expires_in=1800):
        """Create signed Bunny CDN stream URL for trailer"""
        try:
            if not video_id:
                raise ValueError("No Bunny video ID provided")

            # Use BunnyStreamClient's official signed URL implementation
            client = BunnyStreamClient()
            stream_url = client.create_signed_url(
                video_id=video_id,
                expires_in=expires_in,
                downloadable=False,
            )

            return stream_url

        except Exception as e:
            logger.error(f"Error creating Bunny stream URL: {e}", exc_info=True)
            return None
