import logging

from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView
from rest_framework.decorators import api_view, permission_classes

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import F, Sum, Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone

from coin_management.services import CoinAccountService
from contents.cloudflare_utils import CloudflareStreamClient, create_authenticated_stream_url
from contents.models import Episode, Show
from contents.serializers import ShowListSerializer

from .models import Reservation, UserEpisodeUnlock, SavedEpisode, VideoWatchHistory
from .serializers import (
    EpisodeAccessStatusSerializer,
    EpisodePlaybackSerializer,
    EpisodeUnlockRequestSerializer,
    ReservationSerializer,
    UserEpisodeUnlockSerializer,
    UserProgressStatsSerializer,
    VideoAccessRequestSerializer,
    EpisodeListSerializer,
    EpisodeInListStatusSerializer,
    UserEpisodeListItemSerializer,
    EpisodeListFollowRequestSerializer,
    VideoStreamSerializer,
    VideoWatchHistorySerializer
)
from .services import EpisodeUnlockService

# Set up logging for video access tracking
logger = logging.getLogger("video_access")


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
        serializer = EpisodeUnlockRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        episode_id = serializer.validated_data["episode_id"]
        unlock_method = serializer.validated_data.get("unlock_method", "coins")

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

            # Check if already unlocked
            existing_unlock = UserEpisodeUnlock.objects.filter(
                user=request.user, episode=episode
            ).first()

            if existing_unlock:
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
    rate = "30/min"  # 30 video access requests per minute max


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
        5. Generate signed streaming URL
        6. Log access attempt
        7. Return streaming data
        """
        serializer = VideoAccessRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        episode_id = serializer.validated_data["episode_id"]
        quality = serializer.validated_data.get("quality", "auto")

        return self._handle_stream_request(
            request, episode_id, quality
        )

    def _handle_stream_request(self, request, episode_id, quality="auto"):
        """Handle the actual stream request with performance tracking and quality support"""

        try:
            episode = get_object_or_404(Episode, id=episode_id, is_active=True)

            # Access logging with user context
            user_agent = request.META.get("HTTP_USER_AGENT", "")
            client_ip = self._get_client_ip(request)

            logger.info(
                f"Video stream request: user={request.user.id}, "
                f"episode={episode_id}, user_agent={user_agent[:100]}, ip={client_ip}",
                extra={
                    "user_id": request.user.id,
                    "episode_id": episode_id,
                    "client_ip": client_ip,
                    "user_agent": user_agent[:100]
                }
            )

            # Check if episode is streamable
            if not episode.is_streamable:
                return Response(
                    {
                        "error": "Episode not available for streaming",
                        "episode_id": episode_id,
                        "processing_status": episode.processing_status,
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

            # On first stream, sync metadata and cache it
            if not episode.metadata_synced:

                episode.sync_metadata_from_cloudflare()
                episode.refresh_from_db()

            video_duration = episode.video_duration or 0

            # SECURITY: Determine safe token expiration time based on video length
            if video_duration > 0:
                # Token expires after video length plus reasonable buffer (10 minutes)
                safe_duration = min(
                    int(video_duration + 600),  # Video length + 10 minutes buffer
                    3600  # Maximum 1 hour regardless
                )
            else:
                # Conservative duration when video length is unknown
                safe_duration = 1800  # 30 minutes default
                logger.warning(
                    f"Using fallback duration for episode {episode_id} - video length unknown")

            # Log duration determination for debugging
            logger.info(
                f"Token duration determined: user={request.user.id}, "
                f"episode={episode_id}, granted={safe_duration}, "
                f"video_length={video_duration}"
            )

            # Perform entitlement check
            unlock_service = EpisodeUnlockService()
            try:
                access_check = unlock_service.check_episode_access(
                    request.user, episode_id)
            except Exception as e:
                logger.error(
                    f"Failed to check episode access: user={request.user.id}, "
                    f"episode={episode_id}, error={str(e)}"
                )
                return Response(
                    {"error": "Access verification failed",
                        "detail": "Please try again later"},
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

            # Generate authenticated streaming URL with validated duration and quality
            try:
                stream_url = create_authenticated_stream_url(
                    episode=episode,
                    expires_in=safe_duration,
                    quality=quality
                )
            except Exception as e:
                logger.error(
                    f"Failed to create stream URL: user={request.user.id}, "
                    f"episode={episode_id}, error={str(e)}"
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
                from contents.cloudflare_utils import get_stream_urls
                video_metadata = get_stream_urls(episode) or {}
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
                logger.error(
                    f"Failed to calculate expiration time: {str(e)}"
                )
                expires_at = None

            response_stream_data = {
                "stream_url": stream_url,
                "thumbnail_url": video_metadata.get("thumbnail"),
                "poster_url": video_metadata.get("poster"),
                "expires_at": expires_at,
                "duration_seconds": safe_duration,  # Return validated duration
                "video_duration_seconds": video_duration,  # Actual video length
                "quality": quality,  # Include quality in response
                "is_authenticated": True,
                "requires_entitlement": True,
                "ip_restricted": True,
            }

            # Log successful access with security details
            logger.info(
                f"Video access granted: user={request.user.id}, "
                f"episode={episode_id}, "
                f"token_duration={safe_duration}, video_duration={video_duration}"
            )
            # Increment view count atomically only after successful stream URL generation
            try:
                with transaction.atomic():
                    Episode.objects.filter(id=episode_id).update(
                        total_views=F('total_views') + 1
                    )
                    logger.info(
                        f"View count incremented: user={request.user.id}, "
                        f"episode={episode_id}, total_views={episode.total_views + 1}"
                    )
            except Exception as e:
                logger.warning(
                    f"Failed to increment view count: user={request.user.id}, "
                    f"episode={episode_id}, error={str(e)}"
                )
                # Don't fail the entire request if view count update fails

            try:
                return Response(
                    {
                        "episode_id": episode_id,
                        "stream_data": response_stream_data,
                        "access_granted_at": timezone.now(),
                        "message": "Streaming URL generated successfully",
                        "security_notes": {
                            "duration_validated": True,
                            "duration_source": "database" if episode.video_duration else "cloudflare_api",
                            "token_expires_in": safe_duration,
                            "quality_requested": quality,
                        }
                    }
                )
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
            logger.error(
                f"Episode not found: user={request.user.id}, "
                f"episode_id={episode_id}"
            )
            return Response(
                {"error": "Episode not found", "episode_id": episode_id},
                status=status.HTTP_404_NOT_FOUND,
            )
        except ValidationError as e:
            logger.error(
                f"Validation error: user={request.user.id}, "
                f"episode={episode_id}, error={str(e)}"
            )
            return Response(
                {"error": "Invalid request data", "detail": str(e)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except Exception as e:
            logger.error(
                f"Video streaming error: user={request.user.id}, "
                f"episode={episode_id}, error={str(e)}"
            )
            return Response(
                {"error": "Internal server error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def _get_client_ip(self, request):
        """Get the real client IP address"""
        x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
        if x_forwarded_for:
            ip = x_forwarded_for.split(',')[0]
        else:
            ip = request.META.get('REMOTE_ADDR')
        return ip


class EpisodePlaybackView(APIView):
    """
    Complete episode playback data including metadata and access control

    User Journey: Episode Detail → Playback Request → Video Player Initialization

    Returns:
    - Episode metadata
    - Access control status
    - Streaming data (if accessible)
    - User unlock information
    """

    permission_classes = [IsAuthenticated]
    throttle_classes = [VideoAccessThrottle]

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
                from contents.cloudflare_utils import get_stream_urls

                video_metadata = get_stream_urls(episode) or {}

                # Use cached metadata if available, otherwise sync from Cloudflare
                if not episode.metadata_synced:
                    logger.info(
                        f"Syncing metadata for playback view - episode {episode_id}")
                    episode.sync_metadata_from_cloudflare()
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
                }

            # Get unlock information if exists
            unlock_info = UserEpisodeUnlock.objects.filter(
                user=request.user, episode=episode
            ).first()

            # Prepare comprehensive response
            playback_data = {
                "episode_id": episode.id,
                "episode_title": episode.title,
                "show_title": episode.show.title,
                "has_access": has_access,
                "access_reason": access_check.get("access_reason"),
                "stream_data": stream_data,
                "description": getattr(episode, "description", ""),
                "duration": getattr(episode, "duration", None),
                "episode_number": episode.episode_number,
                "season_number": getattr(episode, "season_number", 1),
                "coin_cost": episode.coin_cost or 0,
                "user_balance": access_check.get("user_balance", 0),
                "can_afford": access_check.get("can_afford", False),
                "already_unlocked": bool(unlock_info),
                "unlock_method": unlock_info.unlock_method if unlock_info else None,
                "unlocked_at": unlock_info.unlocked_at if unlock_info else None,
            }

            serializer = EpisodePlaybackSerializer(playback_data)
            return Response(serializer.data)

        except Episode.DoesNotExist:
            return Response(
                {"error": "Episode not found"}, status=status.HTTP_404_NOT_FOUND
            )


class VideoProgressTrackingView(APIView):
    """
    Track video viewing progress for analytics and resume functionality

    User Journey: Video Player → Progress Updates → Analytics
    """

    permission_classes = [IsAuthenticated]

    def post(self, request, episode_id):
        """
        Track video viewing progress

        Expected data:
        - current_time: Current playback position in seconds
        - total_duration: Total video duration in seconds
        - percentage_watched: Percentage of video watched
        - session_id: Unique session identifier
        """
        try:
            episode = get_object_or_404(Episode, id=episode_id, is_active=True)

            # Verify user has access to this episode using the service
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

            current_time = request.data.get("current_time", 0)
            total_duration = request.data.get("total_duration", 0)
            percentage_watched = request.data.get("percentage_watched", 0)
            session_id = request.data.get("session_id")

            # Log viewing progress
            logger.info(
                f"Video progress: user={request.user.id}, episode={episode_id}, "
                f"time={current_time}, duration={total_duration}, "
                f"percentage={percentage_watched}, session={session_id}"
            )

            # Get the most recent watch history for this user-episode (if any)
            try:
                watch_history = VideoWatchHistory.objects.filter(
                    user=request.user,
                    episode=episode
                ).latest('watched_at')

                # If previous watch was completed and user is starting fresh (repeat watch),
                # create a new watch history record
                if watch_history.completed and current_time < 10 and percentage_watched < 10:
                    logger.info(
                        f"Creating new watch history for repeat watch: "
                        f"user={request.user.id}, episode={episode_id}"
                    )
                    watch_history = VideoWatchHistory.objects.create(
                        user=request.user,
                        episode=episode,
                        last_position=current_time,
                        total_duration=total_duration,
                        watch_percentage=percentage_watched,
                        completed=False
                    )
                else:
                    # Update existing record with latest progress (don't go backwards)
                    watch_history.last_position = current_time
                    watch_history.total_duration = total_duration
                    watch_history.watch_percentage = max(
                        watch_history.watch_percentage, percentage_watched)
                    watch_history.completed = watch_history.watch_percentage >= 90.0
                    watch_history.watched_at = timezone.now()  # Update timestamp
                    watch_history.save()

            except VideoWatchHistory.DoesNotExist:
                # Create first watch history record for this episode
                watch_history = VideoWatchHistory.objects.create(
                    user=request.user,
                    episode=episode,
                    last_position=current_time,
                    total_duration=total_duration,
                    watch_percentage=percentage_watched,
                    completed=percentage_watched >= 90.0
                )

            return Response(
                {
                    "message": "Progress tracked successfully",
                    "episode_id": episode_id,
                    "current_time": current_time,
                    "percentage_watched": percentage_watched,
                    "completed": watch_history.completed,
                }
            )

        except Episode.DoesNotExist:
            return Response(
                {"error": "Episode not found"}, status=status.HTTP_404_NOT_FOUND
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
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Process batch data points to find the latest/most complete state
            latest_progress = None
            max_percentage = 0
            completion_detected = False

            for data_point in progress_data:
                current_time = data_point.get("current_time", 0)
                total_duration = data_point.get("total_duration", 0)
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
                    status=status.HTTP_400_BAD_REQUEST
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
                    user=request.user,
                    episode=episode
                ).latest('watched_at')

                # Check if this is a fresh restart of completed content
                if (watch_history.completed and final_time < 10 and
                        final_percentage < 10):
                    logger.info(
                        f"Creating new watch history for repeat watch: "
                        f"user={request.user.id}, episode={episode_id}"
                    )
                    watch_history = VideoWatchHistory.objects.create(
                        user=request.user,
                        episode=episode,
                        last_position=final_time,
                        total_duration=final_duration,
                        watch_percentage=final_percentage,
                        completed=final_completed
                    )
                else:
                    # Update existing record (never decrease percentage)
                    watch_history.last_position = final_time
                    watch_history.total_duration = final_duration
                    watch_history.watch_percentage = max(
                        watch_history.watch_percentage, final_percentage
                    )
                    watch_history.completed = (
                        watch_history.completed or final_completed
                    )
                    watch_history.watched_at = timezone.now()
                    watch_history.save()

            except VideoWatchHistory.DoesNotExist:
                # Create first watch history record
                watch_history = VideoWatchHistory.objects.create(
                    user=request.user,
                    episode=episode,
                    last_position=final_time,
                    total_duration=final_duration,
                    watch_percentage=final_percentage,
                    completed=final_completed
                )

            return Response(
                {
                    "message": f"Batch progress tracked successfully ({len(progress_data)} data points)",
                    "episode_id": episode_id,
                    "processed_count": len(progress_data),
                    "final_time": final_time,
                    "final_percentage": final_percentage,
                    "completed": watch_history.completed,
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
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class UserVideoHistoryView(APIView):
    """
    User's video viewing history and analytics

    User Journey: Profile → Viewing History → Episode Re-access
    """

    permission_classes = [IsAuthenticated]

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
                w.watched_at,
                w.last_position,
                w.total_duration,
                w.watch_percentage,
                w.completed,
                LAG(w.episode_id) OVER (ORDER BY w.watched_at DESC) as prev_episode
            FROM user_progress_videowatchhistory w
            WHERE w.user_id = %s
            ORDER BY w.watched_at DESC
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
                LAG(w.episode_id) OVER (ORDER BY w.watched_at DESC) as prev_episode
            FROM user_progress_videowatchhistory w
            WHERE w.user_id = %s
            ORDER BY w.watched_at DESC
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

        # Fetch the actual records with relations
        watch_history = (
            VideoWatchHistory.objects.filter(id__in=deduplicated_ids)
            .select_related("episode", "episode__show")
            .order_by('-watched_at')
        )

        # Convert to list to preserve ordering
        watch_list = list(watch_history)

        # Calculate pagination metadata
        total_pages = (total_count + page_size - 1) // page_size
        has_next = page_number < total_pages
        has_previous = page_number > 1

        # Serialize the data
        serializer = VideoWatchHistorySerializer(watch_list, many=True)

        return Response(
            {
                "history": serializer.data,
                "pagination": {
                    "current_page": page_number,
                    "total_pages": total_pages,
                    "total_episodes": total_count,
                    "has_next": has_next,
                    "has_previous": has_previous,
                },
            }
        )

    def delete(self, request):
        """Remove episodes from watch history"""
        episode_ids = request.data.get("episode_ids", [])

        if not episode_ids or not isinstance(episode_ids, list):
            return Response(
                {"error": "episode_ids array is required"},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            # Convert to integers and validate
            episode_ids = [int(eid) for eid in episode_ids]
        except (ValueError, TypeError):
            return Response(
                {"error": "episode_ids must be an array of integers"},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Find existing history entries before deletion
        existing = set(
            VideoWatchHistory.objects.filter(
                user=request.user,
                episode_id__in=episode_ids
            ).values_list("episode_id", flat=True)
        )

        # Perform bulk deletion
        deleted_count, _ = VideoWatchHistory.objects.filter(
            user=request.user,
            episode_id__in=episode_ids
        ).delete()

        removed_ids = sorted(existing)

        return Response(
            {
                "message": f"Removed {len(removed_ids)} episodes from watch history"
            },
            status=status.HTTP_200_OK
        )


class VideoQualitiesView(APIView):
    """Get available video quality options"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Get list of available video quality levels"""
        try:
            from contents.quality_utils import VideoQualityManager
            qualities = VideoQualityManager.get_available_qualities()

            return Response({
                "qualities": qualities,
                "default": "auto"
            })

        except Exception as e:
            logger.error(f"Failed to get video qualities: {str(e)}")
            return Response(
                {"error": "Failed to get video qualities"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class EpisodeMetadataView(APIView):
    """
    Get comprehensive episode metadata including multi-language support

    User Journey: Episode Selection → Get Metadata → Show Language Options
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, episode_id):
        """
        Get episode metadata including available languages and technical details

        This endpoint provides:
        - Available audio tracks and languages
        - Technical metadata (duration, resolution, etc.)
        - Processing status
        """
        try:
            episode = get_object_or_404(Episode, id=episode_id, is_active=True)

            # Get comprehensive metadata using cloudflare utils
            from contents.cloudflare_utils import get_episode_metadata

            metadata = get_episode_metadata(episode)

            if not metadata:
                return Response(
                    {
                        "error": "Episode metadata not available",
                        "episode_id": episode_id,
                        "processing_status": episode.processing_status,
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

            # Check user access for additional security context
            unlock_service = EpisodeUnlockService()
            access_check = unlock_service.check_episode_access(request.user, episode_id)

            # Enhance metadata with user-specific information
            metadata.update(
                {
                    "user_access": {
                        "has_access": access_check.get("has_access", False),
                        "access_reason": access_check.get("access_reason"),
                        "already_unlocked": access_check.get("already_unlocked", False),
                        "coin_cost": episode.coin_cost or 0,
                        "user_balance": access_check.get("user_balance", 0),
                    }
                }
            )

            from .serializers import EpisodeMetadataSerializer

            serializer = EpisodeMetadataSerializer(metadata)
            return Response(serializer.data)

        except Episode.DoesNotExist:
            return Response(
                {"error": "Episode not found"}, status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            logger.error(f"Metadata error: episode={episode_id}, error={str(e)}")
            return Response(
                {"error": "Failed to retrieve episode metadata"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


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
            total_episodes = show.episodes.filter(is_active=True).count()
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

    def get(self, request):
        # Activate translation based on request language
        from utils.translation_utils import get_request_language, activate_request_language
        language = get_request_language(request)
        activate_request_language(language)
        user = request.user
        genre_name = request.query_params.get("genre")
        page = int(request.query_params.get("page", 1))
        limit = int(request.query_params.get("limit", 10))
        section = request.query_params.get("section")  # Load specific section

        genre_filter = {}
        if genre_name and genre_name.lower() != "new":
            from contents.models import Genre
            genre_obj = Genre.objects.filter(
                name__iexact=genre_name, is_active=True).first()
            if genre_obj:
                genre_filter = {"genre": genre_obj}

        # Calculate pagination offset
        offset = (page - 1) * limit

        # If loading specific section
        if section:
            return self._get_section_data(user, section, genre_filter, offset, limit, request)

        # Continue Watching: Shows with recent viewing history (optimized query)
        recent_watch_history = (
            VideoWatchHistory.objects.filter(user=user)
            .select_related('episode', 'episode__show', 'episode__show__genre')
            .order_by('-watched_at')
            .values('episode__show_id', 'episode__show')
            .distinct()
        )

        recent_show_ids = [history['episode__show_id']
                           for history in recent_watch_history]
        continue_watching_qs = (
            Show.objects.filter(id__in=recent_show_ids, is_coming_soon=False)
            .select_related('genre')
        )
        if genre_filter:
            continue_watching_qs = continue_watching_qs.filter(**genre_filter)

        # Sort by most recent watch activity
        continue_watching_list = list(continue_watching_qs)
        continue_watching_list.sort(
            key=lambda show: VideoWatchHistory.objects.filter(
                user=user, episode__show=show
            ).order_by('-watched_at').first().watched_at,
            reverse=True
        )

        continue_watching_paginated = self._paginate_list(
            continue_watching_list, offset, limit)

        # Latest Releases (optimized query)
        latest_releases_qs = (
            Show.objects.filter(is_coming_soon=False, **genre_filter)
            .select_related('genre')
            .order_by("-created_at")
        )
        latest_releases_paginated = self._paginate_queryset(
            latest_releases_qs, offset, limit)

        # Coming Soon (optimized query)
        coming_soon_qs = (
            Show.objects.filter(is_coming_soon=True, **genre_filter)
            .select_related('genre')
            .order_by("created_at")
        )
        coming_soon_paginated = self._paginate_queryset(coming_soon_qs, offset, limit)

        # You Might Like (optimized query)
        watched_show_ids = [
            show.id for show in continue_watching_list] + recent_show_ids
        watched_genre_ids = (
            Show.objects.filter(id__in=watched_show_ids, is_coming_soon=False)
            .values_list("genre_id", flat=True)
        )

        you_might_like_qs = (
            Show.objects.filter(
                genre_id__in=watched_genre_ids,
                is_coming_soon=False,
                **genre_filter
            )
            .exclude(id__in=watched_show_ids)
            .select_related('genre')
            .distinct()
        )
        you_might_like_paginated = self._paginate_queryset(
            you_might_like_qs, offset, limit)

        data = {
            "continue_watching": {
                "items": ShowListSerializer(
                    continue_watching_paginated['items'],
                    many=True,
                    context={"request": request}
                ).data,
                "pagination": {
                    "has_next_page": continue_watching_paginated['has_next_page'],
                    "total_count": continue_watching_paginated['total_count'],
                    "current_page": page,
                    "items_per_page": limit
                }
            },
            "latest_releases": {
                "items": ShowListSerializer(
                    latest_releases_paginated['items'],
                    many=True,
                    context={"request": request}
                ).data,
                "pagination": {
                    "has_next_page": latest_releases_paginated['has_next_page'],
                    "total_count": latest_releases_paginated['total_count'],
                    "current_page": page,
                    "items_per_page": limit
                }
            },
            "coming_soon": {
                "items": ShowListSerializer(
                    coming_soon_paginated['items'],
                    many=True,
                    context={"request": request}
                ).data,
                "pagination": {
                    "has_next_page": coming_soon_paginated['has_next_page'],
                    "total_count": coming_soon_paginated['total_count'],
                    "current_page": page,
                    "items_per_page": limit
                }
            },
            "you_might_like": {
                "items": ShowListSerializer(
                    you_might_like_paginated['items'],
                    many=True,
                    context={"request": request}
                ).data,
                "pagination": {
                    "has_next_page": you_might_like_paginated['has_next_page'],
                    "total_count": you_might_like_paginated['total_count'],
                    "current_page": page,
                    "items_per_page": limit
                }
            },
        }

        return Response(data)

    def _paginate_list(self, items_list, offset, limit):
        """Helper to paginate a Python list"""
        total_count = len(items_list)
        paginated_items = items_list[offset:offset + limit]
        has_next = offset + limit < total_count

        return {
            'items': paginated_items,
            'has_next_page': has_next,
            'total_count': total_count
        }

    def _paginate_queryset(self, queryset, offset, limit):
        """Helper to paginate Django queryset"""
        total_count = queryset.count()
        items = list(queryset[offset:offset + limit])
        has_next = offset + limit < total_count

        return {
            'items': items,
            'has_next_page': has_next,
            'total_count': total_count
        }

    def _get_section_data(self, user, section_name, genre_filter, offset, limit, request):
        """Load more data for a specific section"""

        if section_name == "continue_watching":
            recent_watch_history = (
                VideoWatchHistory.objects.filter(user=user)
                .select_related('episode', 'episode__show', 'episode__show__genre')
                .order_by('-watched_at')
                .values('episode__show_id', 'episode__show')
                .distinct()
            )

            recent_show_ids = [history['episode__show_id']
                               for history in recent_watch_history]
            queryset = (
                Show.objects.filter(id__in=recent_show_ids, is_coming_soon=False)
                .select_related('genre')
            )
            if genre_filter:
                queryset = queryset.filter(**genre_filter)

            # Sort by most recent watch activity
            shows_list = list(queryset)
            shows_list.sort(
                key=lambda show: VideoWatchHistory.objects.filter(
                    user=user, episode__show=show
                ).order_by('-watched_at').first().watched_at,
                reverse=True
            )

            paginated = self._paginate_list(shows_list, offset, limit)

        elif section_name == "latest_releases":
            queryset = (
                Show.objects.filter(is_coming_soon=False, **genre_filter)
                .select_related('genre')
                .order_by("-created_at")
            )
            paginated = self._paginate_queryset(queryset, offset, limit)

        elif section_name == "coming_soon":
            queryset = (
                Show.objects.filter(is_coming_soon=True, **genre_filter)
                .select_related('genre')
                .order_by("created_at")
            )
            paginated = self._paginate_queryset(queryset, offset, limit)

        elif section_name == "you_might_like":
            # Get user's watch history for recommendations
            recent_watch_history = (
                VideoWatchHistory.objects.filter(user=user)
                .select_related('episode', 'episode__show')
                .order_by('-watched_at')
                .values('episode__show_id', 'episode__show')
                .distinct()
            )

            recent_show_ids = [history['episode__show_id']
                               for history in recent_watch_history]
            watched_genre_ids = (
                Show.objects.filter(id__in=recent_show_ids, is_coming_soon=False)
                .values_list("genre_id", flat=True)
            )

            queryset = (
                Show.objects.filter(
                    genre_id__in=watched_genre_ids,
                    is_coming_soon=False,
                    **genre_filter
                )
                .exclude(id__in=recent_show_ids)
                .select_related('genre')
                .distinct()
            )
            paginated = self._paginate_queryset(queryset, offset, limit)

        else:
            return Response(
                {"error": f"Unknown section: {section_name}"},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response({
            "section": section_name,
            "items": ShowListSerializer(
                paginated['items'],
                many=True,
                context={"request": request}
            ).data,
            "pagination": {
                "has_next_page": paginated['has_next_page'],
                "total_count": paginated['total_count'],
                "current_page": (offset // limit) + 1,
                "items_per_page": limit
            }
        })


class ReserveShowView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        """
        - If ?show_id=<id> given: return { reserved: bool, reservation: {...}|null }
        - Else: return list of all reservations for this user
        """
        show_id = request.query_params.get("show_id")

        if show_id:
            try:
                reservation = Reservation.objects.select_related("show").get(
                    user=request.user, show_id=show_id
                )
                data = ReservationSerializer(reservation).data
                return Response({"reserved": True, "reservation": data}, status=status.HTTP_200_OK)
            except Reservation.DoesNotExist:
                return Response({"reserved": False, "reservation": None}, status=status.HTTP_200_OK)

        # No show_id => list user's reservations
        qs = (Reservation.objects
              .filter(user=request.user)
              .select_related("show")
              .order_by("-created_at"))
        ser = ReservationSerializer(qs, many=True)
        return Response(ser.data, status=status.HTTP_200_OK)

    def post(self, request):
        show_id = request.data.get("show_id")
        if not show_id:
            return Response({"error": "Show ID is required"}, status=status.HTTP_400_BAD_REQUEST)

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
        serializer = ReservationSerializer(reservation)
        return Response(serializer.data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    def delete(self, request):
        """
        Unreserve one or many shows in a single call.
        Expected request body: {"show_ids": [1, 2, 3, ...]}
        """
        show_ids = request.data.get("show_ids", [])

        if not show_ids or not isinstance(show_ids, list):
            return Response(
                {"error": "show_ids array is required"},
                status=status.HTTP_400_BAD_REQUEST
            )

        # de-duplicate and validate ints
        try:
            ids = sorted({int(s) for s in show_ids})
        except (ValueError, TypeError):
            return Response(
                {"error": "show_ids must be an array of integers"},
                status=status.HTTP_400_BAD_REQUEST
            )

        # find which exist before deleting (for per-id statuses)
        from .models import Reservation
        existing = set(
            Reservation.objects.filter(
                user=request.user, id__in=ids).values_list("id", flat=True)
        )

        deleted_count, _ = Reservation.objects.filter(
            user=request.user, id__in=ids).delete()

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
        from utils.translation_utils import get_request_language, activate_request_language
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
                Show.objects.filter(
                    Q(title__icontains=query) | Q(description__icontains=query),
                    is_coming_soon=False
                )
                .select_related('genre')
                .annotate(
                    total_views=Count('episodes__watch_history')
                )
                .order_by('-total_views', 'title')
            )
        else:
            # Return newest shows for discovery/trending section
            trending = Show.objects.order_by("-created_at")
            shows_qs = trending
            # Add episode count for consistency with search results
            shows_qs = shows_qs.select_related('genre').annotate(
                total_views=Count('episodes')
            )

        # Count total results for pagination metadata
        total_count = shows_qs.count()

        # Apply pagination slice
        shows = list(shows_qs[offset:offset + limit])

        # Determine if more results exist beyond current page
        has_next_page = offset + limit < total_count

        # Transform queryset results into API response format
        serialized_shows = []
        for show in shows:
            serialized_shows.append({
                'id': show.id,
                'title': show.title,
                'thumbnail': show.thumbnail if show.thumbnail else None,
                'description': show.description,
                'genre': {
                    'id': show.genre.id if show.genre else None,
                    'name': show.genre.name if show.genre else None,
                } if show.genre else None,
                'total_views': show.total_views,
                'is_coming_soon': show.is_coming_soon,
            })

        return Response({
            'results': serialized_shows,
            'pagination': {
                'has_next_page': has_next_page,
                'total_count': total_count,
                'current_page': page,
                'items_per_page': limit,
                'total_pages': (total_count + limit - 1) // limit
            },
            'query': query
        })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_episodes_list(request, show_id):
    """
    Get minimal episode list for a show with locked status for current user
    """
    episodes = Episode.objects.filter(
        show_id=show_id, is_active=True, processing_status="ready").order_by("episode_number")
    serializer = EpisodeListSerializer(
        episodes, many=True, context={"request": request})
    return Response(serializer.data)


class MyListView(APIView):
    """
    Manage 'My List' entries for EPISODES.
    Base URL suggestion: /api/user_progress/mylist/episodes/
    """
    permission_classes = [IsAuthenticated]

    # GET /mylist/episodes/
    def get(self, request):
        qs = (
            SavedEpisode.objects
            .filter(user=request.user)
            .select_related("episode", "episode__show")
            .order_by("-created_at")
        )
        ser = UserEpisodeListItemSerializer(qs, many=True, context={"request": request})
        return Response(ser.data)

    # DELETE /mylist/episodes/ (bulk removal)
    def delete(self, request):
        """
        Bulk remove episodes from user's list.
        Expected request body: {"episode_ids": [1, 2, 3, ...]}
        """
        episode_ids = request.data.get("episode_ids", [])

        if not episode_ids or not isinstance(episode_ids, list):
            return Response(
                {"error": "episode_ids array is required"},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            # Convert to integers and validate
            episode_ids = [int(eid) for eid in episode_ids]
        except (ValueError, TypeError):
            return Response(
                {"error": "episode_ids must be an array of integers"},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Find existing saved episodes before deletion
        existing = set(
            SavedEpisode.objects.filter(
                user=request.user,
                episode_id__in=episode_ids
            ).values_list("episode_id", flat=True)
        )

        # Perform bulk deletion
        deleted_count, _ = SavedEpisode.objects.filter(
            user=request.user,
            episode_id__in=episode_ids
        ).delete()

        removed_ids = sorted(existing)

        return Response(
            {
                "message": f"Removed {len(removed_ids)} episodes from My List"
            },
            status=status.HTTP_200_OK
        )


class MyListActionsViewSet(viewsets.ViewSet):
    """
    Action-based endpoints for MyList operations (add, remove, status)
    """
    permission_classes = [IsAuthenticated]

    # POST /mylist/episodes/add/
    @action(detail=False, methods=["post"], url_path="add")
    def add(self, request):
        ser = EpisodeListFollowRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        episode_id = ser.validated_data["episode_id"]

        episode = get_object_or_404(Episode, id=episode_id, is_active=True)
        obj, created = SavedEpisode.objects.get_or_create(
            user=request.user, episode=episode
        )
        return Response(
            {"episode_id": episode.id, "in_list": True, "created": created},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    # GET /mylist/episodes/status/<episode_id>/
    @action(detail=False, methods=["get"], url_path=r"status/(?P<episode_id>\d+)")
    def status(self, request, episode_id=None):
        in_list = SavedEpisode.objects.filter(
            user=request.user, episode_id=episode_id
        ).exists()
        ser = EpisodeInListStatusSerializer(
            {"episode_id": int(episode_id), "in_list": in_list})
        return Response(ser.data)
