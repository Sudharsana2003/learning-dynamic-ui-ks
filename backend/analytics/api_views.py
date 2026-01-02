"""
Analytics API views for receiving and processing analytics events from frontend
"""

import logging

from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from django.contrib.auth import get_user_model
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt

from contents.models import Episode, Show

from .models import AnalyticsEvent
from .services import AnalyticsService

logger = logging.getLogger(__name__)

User = get_user_model()


@method_decorator(csrf_exempt, name="dispatch")
class AnalyticsEventAPIView(APIView):
    """
    API endpoint for receiving analytics events from frontend applications
    Handles both single events and batched events
    """

    permission_classes = [AllowAny]  # Allow anonymous analytics

    def post(self, request):
        """
        Process analytics events from frontend

        Accepts both single events and batched events:
        - Single event: {"event_type": "...", "metadata": {...}}
        - Batched events: {"events": [{"event_type": "...", ...}, ...]}
        """
        try:
            data = request.data

            # Handle batched events
            if "events" in data:
                return self._process_batch_events(request, data["events"])

            # Handle single event
            else:
                return self._process_single_event(request, data)

        except Exception as e:
            logger.error(f"Error processing analytics event: {e}")
            return Response(
                {"error": "Failed to process analytics event"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def _process_single_event(self, request, event_data):
        """Process a single analytics event"""
        try:
            # Extract event data
            event_type = event_data.get("event_type")
            user_id = event_data.get("user_id")
            session_id = event_data.get("session_id", "anonymous")
            episode_id = event_data.get("episode_id")
            show_id = event_data.get("show_id")
            metadata = event_data.get("metadata", {})

            # Validate required fields
            if not event_type:
                return Response(
                    {"error": "event_type is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Get user object if user_id provided
            user = None
            if user_id:
                try:
                    user = User.objects.get(id=user_id)
                except User.DoesNotExist:
                    logger.warning(f"User {user_id} not found for analytics event")

            # Get episode object if episode_id provided
            episode = None
            if episode_id:
                try:
                    episode = Episode.objects.get(id=episode_id)
                except Episode.DoesNotExist:
                    logger.warning(
                        f"Episode {episode_id} not found for analytics event"
                    )

            # Get show object if show_id provided
            show = None
            if show_id:
                try:
                    show = Show.objects.get(id=show_id)
                except Show.DoesNotExist:
                    logger.warning(f"Show {show_id} not found for analytics event")

            # Log the event using AnalyticsService
            event = AnalyticsService.log_event(
                event_type=event_type,
                user=user,
                session_id=session_id,
                episode=episode,
                show=show,
                request=request,
                metadata=metadata,
            )

            if event:
                return Response(
                    {"success": True, "event_id": event.id},
                    status=status.HTTP_201_CREATED,
                )
            else:
                return Response(
                    {"error": "Failed to create analytics event"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

        except Exception as e:
            logger.error(f"Error processing single analytics event: {e}")
            return Response(
                {"error": "Failed to process analytics event"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def _process_batch_events(self, request, events_data):
        """Process multiple analytics events in batch"""
        try:
            processed_events = []
            failed_events = []

            for i, event_data in enumerate(events_data):
                try:
                    # Extract event data (similar to single event)
                    event_type = event_data.get("event_type")
                    user_id = event_data.get("user_id")
                    session_id = event_data.get("session_id", "anonymous")
                    episode_id = event_data.get("episode_id")
                    show_id = event_data.get("show_id")
                    metadata = event_data.get("metadata", {})

                    if not event_type:
                        failed_events.append(
                            {"index": i, "error": "event_type is required"}
                        )
                        continue

                    # Get related objects
                    user = None
                    if user_id:
                        try:
                            user = User.objects.get(id=user_id)
                        except User.DoesNotExist:
                            pass

                    episode = None
                    if episode_id:
                        try:
                            episode = Episode.objects.get(id=episode_id)
                        except Episode.DoesNotExist:
                            pass

                    show = None
                    if show_id:
                        try:
                            show = Show.objects.get(id=show_id)
                        except Show.DoesNotExist:
                            pass

                    # Log the event
                    event = AnalyticsService.log_event(
                        event_type=event_type,
                        user=user,
                        session_id=session_id,
                        episode=episode,
                        show=show,
                        request=request,
                        metadata=metadata,
                    )

                    if event:
                        processed_events.append({"index": i, "event_id": event.id})
                    else:
                        failed_events.append(
                            {"index": i, "error": "Failed to create event"}
                        )

                except Exception as e:
                    logger.error(f"Error processing batch event {i}: {e}")
                    failed_events.append({"index": i, "error": str(e)})

            return Response(
                {
                    "success": True,
                    "processed": len(processed_events),
                    "failed": len(failed_events),
                    "processed_events": processed_events,
                    "failed_events": failed_events,
                },
                status=status.HTTP_201_CREATED,
            )

        except Exception as e:
            logger.error(f"Error processing batch analytics events: {e}")
            return Response(
                {"error": "Failed to process batch analytics events"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class DashboardMetricsAPIView(APIView):
    """
    API endpoint for retrieving dashboard metrics
    """

    permission_classes = [AllowAny]  # Can be restricted based on requirements

    def get(self, request):
        """Get dashboard metrics for specified time period"""
        try:
            days = int(request.GET.get("days", 30))

            # Get dashboard metrics using AnalyticsService
            metrics = AnalyticsService.get_dashboard_metrics(days)

            return Response({"success": True, "metrics": metrics})

        except Exception as e:
            logger.error(f"Error fetching dashboard metrics: {e}")
            return Response(
                {"error": "Failed to fetch dashboard metrics"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class RealtimeStatsAPIView(APIView):
    """
    API endpoint for retrieving real-time analytics stats
    """

    permission_classes = [AllowAny]

    def get(self, request):
        """Get real-time analytics statistics"""
        try:
            from datetime import timedelta

            # Get today's stats
            today = timezone.now().date()

            # Views today
            views_today = AnalyticsEvent.objects.filter(
                event_type="episode_view", timestamp__date=today
            ).count()

            # Active users (last 30 minutes)
            thirty_mins_ago = timezone.now() - timedelta(minutes=30)
            online_users = (
                AnalyticsEvent.objects.filter(timestamp__gte=thirty_mins_ago)
                .values("user")
                .distinct()
                .count()
            )

            # Completion events today
            completions_today = AnalyticsEvent.objects.filter(
                event_type="episode_complete", timestamp__date=today
            ).count()

            # Calculate completion rate
            completion_rate = (
                (completions_today / views_today * 100) if views_today > 0 else 0
            )

            # Active users this week
            week_ago = timezone.now() - timedelta(days=7)
            active_users = (
                AnalyticsEvent.objects.filter(timestamp__gte=week_ago)
                .values("user")
                .distinct()
                .count()
            )

            # Recent events (last 10)
            recent_events = AnalyticsEvent.objects.select_related(
                "user", "episode"
            ).order_by("-timestamp")[:10]
            recent_events_data = []

            for event in recent_events:
                recent_events_data.append(
                    {
                        "event_type": event.get_event_type_display(),
                        "user": event.user.username if event.user else "Anonymous",
                        "content": (
                            event.episode.title
                            if event.episode
                            else (event.show.title if event.show else "-")
                        ),
                        "timestamp": event.timestamp.strftime("%H:%M:%S"),
                    }
                )

            return Response(
                {
                    "success": True,
                    "data": {
                        "views_today": views_today,
                        "active_users": active_users,
                        "completion_rate": f"{completion_rate:.1f}%",
                        "online_users": online_users,
                        "recent_events": recent_events_data,
                    },
                }
            )

        except Exception as e:
            logger.error(f"Error fetching realtime stats: {e}")
            return Response(
                {"error": "Failed to fetch realtime stats"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class TopContentAPIView(APIView):
    """
    API endpoint for retrieving top performing content
    """

    permission_classes = [AllowAny]

    def get(self, request):
        """Get top performing episodes and shows"""
        try:
            from datetime import timedelta

            from django.db.models import Count

            days = int(request.GET.get("days", 7))
            start_date = timezone.now() - timedelta(days=days)

            # Top episodes by views
            top_episodes = (
                AnalyticsEvent.objects.filter(
                    event_type="episode_view",
                    timestamp__gte=start_date,
                    episode__isnull=False,
                )
                .values("episode__id", "episode__title", "episode__show__title")
                .annotate(view_count=Count("id"))
                .order_by("-view_count")[:10]
            )

            # Top shows by views
            top_shows = (
                AnalyticsEvent.objects.filter(
                    event_type__in=["show_viewed", "episode_view"],
                    timestamp__gte=start_date,
                    show__isnull=False,
                )
                .values("show__id", "show__title")
                .annotate(view_count=Count("id"))
                .order_by("-view_count")[:10]
            )

            return Response(
                {
                    "success": True,
                    "data": {
                        "top_episodes": list(top_episodes),
                        "top_shows": list(top_shows),
                        "period_days": days,
                    },
                }
            )

        except Exception as e:
            logger.error(f"Error fetching top content: {e}")
            return Response(
                {"error": "Failed to fetch top content"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


@method_decorator(csrf_exempt, name="dispatch")
class QualityChoiceAnalyticsView(APIView):
    """
    Records analytics for user video quality selections.
    Frontend determines quality and bandwidth hints, this endpoint logs the choices.
    """

    permission_classes = [AllowAny]  # Allow anonymous users for analytics

    def post(self, request):
        """
        Records user quality preference and bandwidth analytics.

        Request body:
            episode_id (int): Episode identifier
            quality_chosen (str): Selected quality (e.g., "720p", "auto")
            bandwidth_hint (float, optional): Associated bandwidth in Mbps
            user_agent (str, optional): Client user agent string
            network_type (str, optional): Network connection type

        Returns:
            JSON response with success status
        """
        try:
            data = request.data

            # Basic validation
            episode_id = data.get("episode_id")
            quality_chosen = data.get("quality_chosen")
            bandwidth_hint = data.get("bandwidth_hint")

            if not episode_id or not quality_chosen:
                return Response(
                    {"error": "episode_id and quality_chosen are required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Validate episode exists
            episode = None
            try:
                episode = Episode.objects.get(id=episode_id, is_active=True)
            except Episode.DoesNotExist:
                return Response(
                    {"error": "Episode not found"}, status=status.HTTP_404_NOT_FOUND
                )
            except Exception as e:
                logger.error(f"Error validating episode {episode_id}: {e}")
                return Response(
                    {"error": "Episode validation failed"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Create analytics event
            event_data = {
                "episode_id": episode_id,
                "quality_chosen": quality_chosen,
                "bandwidth_hint": bandwidth_hint,
                "user_agent": data.get("user_agent", ""),
                "network_type": data.get("network_type", ""),
                "timestamp": timezone.now().isoformat(),
            }

            AnalyticsService.log_event(
                event_type="video_quality_choice",
                user=request.user if request.user.is_authenticated else None,
                episode=episode,
                metadata=event_data,
                request=request,
            )

            logger.info(
                f"Quality choice analytics recorded: {quality_chosen} for episode {episode_id}"
            )

            return Response(
                {"success": True, "message": "Quality choice analytics recorded"}
            )

        except Exception as e:
            logger.error(
                f"Error recording quality choice analytics: {e}", exc_info=True
            )
            return Response(
                {"error": "Failed to record analytics", "detail": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
