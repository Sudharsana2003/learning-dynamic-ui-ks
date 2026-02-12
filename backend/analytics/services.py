"""
Analytics service layer for tracking user interactions and calculating metrics.
Provides a clean interface for logging events and retrieving analytics data.
"""

import logging

# from user_agent import parse  # Optional: pip install user-agents for better detection
from datetime import timedelta
from typing import Dict, Optional

from django.contrib.auth import get_user_model
from django.db.models import Count, Max, Min
from django.utils import timezone

from contents.models import Episode, Show
from user_management.models import CustomUser
from utils.request_utils import get_client_ip

from .models import AnalyticsEvent, RetentionCohort, UserEngagementMetrics, ViewMetrics

logger = logging.getLogger(__name__)

User = get_user_model()


class AnalyticsService:
    """
    Main service class for analytics operations
    """

    @staticmethod
    def log_event(
        event_type: str,
        user: Optional[CustomUser] = None,
        session_id: str = "",
        episode: Optional[Episode] = None,
        show: Optional[Show] = None,
        request=None,
        metadata: Optional[Dict] = None,
    ) -> AnalyticsEvent:
        """
        Log an analytics event with context information

        Args:
            event_type: Type of event (from AnalyticsEvent.EVENT_TYPES)
            user: User performing the action (optional for anonymous events)
            session_id: Session identifier for grouping events
            episode: Related episode (if applicable)
            show: Related show (if applicable)
            request: HTTP request object for extracting context
            metadata: Additional event-specific data

        Returns:
            Created AnalyticsEvent instance
        """
        try:
            event_data = {
                "event_type": event_type,
                "user": user,
                "session_id": session_id or "anonymous",
                "episode": episode,
                "show": show,
                "metadata": metadata or {},
            }

            # Extract device and location context from request
            if request:
                user_agent_string = request.META.get("HTTP_USER_AGENT", "")
                event_data["user_agent"] = user_agent_string
                event_data["ip_address"] = get_client_ip(request)
                event_data["device_type"] = AnalyticsService._detect_device_type(
                    user_agent_string
                )

            event = AnalyticsEvent.objects.create(**event_data)

            # Update real-time metrics if this is a view event
            if event_type == "episode_view" and episode:
                AnalyticsService._update_view_metrics(episode)

            logger.info(f"Analytics event logged: {event_type} by {user}")
            return event

        except Exception as e:
            logger.error(f"Failed to log analytics event: {e}")
            # Don't fail the main request if analytics logging fails
            return None

    @staticmethod
    def bulk_log_events(events_data: list, request=None) -> tuple:
        """
        Bulk log multiple analytics events efficiently with a single database query.

        Args:
            events_data: List of event dictionaries with keys:
                - event_type (required)
                - user_id (optional)
                - session_id (optional)
                - episode_id (optional)
                - show_id (optional)
                - metadata (optional)
            request: HTTP request object for extracting context

        Returns:
            Tuple of (created_events, failed_count)
        """
        try:
            if not events_data:
                return [], 0

            # Collect all IDs to prefetch related objects
            user_ids = {e.get("user_id") for e in events_data if e.get("user_id")}
            episode_ids = {
                e.get("episode_id") for e in events_data if e.get("episode_id")
            }
            show_ids = {e.get("show_id") for e in events_data if e.get("show_id")}

            # Prefetch all related objects in bulk
            users_map = User.objects.in_bulk(user_ids) if user_ids else {}
            episodes_map = Episode.objects.in_bulk(episode_ids) if episode_ids else {}
            shows_map = Show.objects.in_bulk(show_ids) if show_ids else {}

            # Extract common request context
            user_agent_string = ""
            ip_address = ""
            device_type = "unknown"
            if request:
                user_agent_string = request.META.get("HTTP_USER_AGENT", "")
                ip_address = get_client_ip(request)
                device_type = AnalyticsService._detect_device_type(user_agent_string)

            # Prepare event objects for bulk creation
            events_to_create = []
            failed_count = 0
            episode_views = set()

            for event_data in events_data:
                try:
                    event_type = event_data.get("event_type")
                    if not event_type:
                        failed_count += 1
                        continue

                    user = users_map.get(event_data.get("user_id"))
                    episode = episodes_map.get(event_data.get("episode_id"))
                    show = shows_map.get(event_data.get("show_id"))

                    event = AnalyticsEvent(
                        event_type=event_type,
                        user=user,
                        session_id=event_data.get("session_id", "anonymous"),
                        episode=episode,
                        show=show,
                        metadata=event_data.get("metadata", {}),
                        user_agent=user_agent_string,
                        ip_address=ip_address,
                        device_type=device_type,
                    )
                    events_to_create.append(event)

                    # Track episodes for metrics update
                    if event_type == "episode_view" and episode:
                        episode_views.add(episode.id)

                except Exception as e:
                    logger.error(f"Error preparing event for bulk creation: {e}")
                    failed_count += 1

            # Bulk create all events in a single query
            created_events = AnalyticsEvent.objects.bulk_create(
                events_to_create, ignore_conflicts=True
            )

            # Update view metrics for affected episodes (async if possible)
            for episode_id in episode_views:
                try:
                    episode = episodes_map[episode_id]
                    AnalyticsService._update_view_metrics(episode)
                except Exception as e:
                    logger.error(
                        f"Failed to update metrics for episode {episode_id}: {e}"
                    )

            logger.info(
                f"Bulk logged {len(created_events)} analytics events "
                f"({failed_count} failed)"
            )
            return created_events, failed_count

        except Exception as e:
            logger.error(f"Failed to bulk log analytics events: {e}")
            return [], len(events_data)

    @staticmethod
    def _detect_device_type(user_agent_string: str) -> str:
        """Detect device type from user agent string"""
        try:
            user_agent_lower = user_agent_string.lower()

            # Basic mobile detection
            mobile_patterns = ["mobile", "android", "iphone", "ipod"]
            if any(pattern in user_agent_lower for pattern in mobile_patterns):
                return "mobile"

            # Basic tablet detection
            tablet_patterns = ["ipad", "tablet"]
            if any(pattern in user_agent_lower for pattern in tablet_patterns):
                return "tablet"

            # Basic TV detection
            tv_patterns = ["smart-tv", "smarttv", "television"]
            if any(pattern in user_agent_lower for pattern in tv_patterns):
                return "tv"

            # Assume desktop for everything else
            return "desktop"

        except Exception:
            return "unknown"

    @staticmethod
    def _update_view_metrics(episode: Episode):
        """Update view metrics for an episode in real-time"""
        try:
            metrics, created = ViewMetrics.objects.get_or_create(episode=episode)
            metrics.update_metrics()
        except Exception as e:
            logger.error(f"Failed to update view metrics for episode {episode.id}: {e}")

    @staticmethod
    def get_dashboard_metrics(days: int = 30) -> Dict:
        """
        Get comprehensive dashboard metrics for the specified period

        Args:
            days: Number of days to look back for metrics

        Returns:
            Dictionary containing dashboard metrics
        """
        end_date = timezone.now()
        start_date = end_date - timedelta(days=days)

        # Base queryset for the period
        events_qs = AnalyticsEvent.objects.filter(
            timestamp__gte=start_date, timestamp__lte=end_date
        )

        # User metrics
        total_users = User.objects.count()
        new_users = User.objects.filter(date_joined__gte=start_date).count()
        active_users = events_qs.values("user").distinct().count()

        # Content metrics
        total_views = events_qs.filter(event_type="episode_view").count()
        unique_views = (
            events_qs.filter(event_type="episode_view")
            .values("episode", "user")
            .distinct()
            .count()
        )
        total_episodes = Episode.objects.filter(is_active=True).count()

        # Engagement metrics
        completion_events = events_qs.filter(event_type="episode_complete").count()
        completion_rate = (
            (completion_events / total_views * 100) if total_views > 0 else 0
        )

        # Top content
        top_episodes = (
            events_qs.filter(event_type="episode_view")
            .values("episode__title", "episode__id")
            .annotate(view_count=Count("id"))
            .order_by("-view_count")[:10]
        )

        # Daily trends (last 7 days) - optimized with single query
        from django.db.models.functions import TruncDate

        seven_days_ago = timezone.now().date() - timedelta(days=6)
        daily_counts = (
            events_qs.filter(
                event_type="episode_view", timestamp__date__gte=seven_days_ago
            )
            .annotate(date=TruncDate("timestamp"))
            .values("date")
            .annotate(view_count=Count("id"))
            .order_by("date")
        )

        # Create lookup dictionary
        counts_dict = {item["date"]: item["view_count"] for item in daily_counts}

        # Build daily views with all 7 days (including zeros)
        daily_views = []
        for i in range(7):
            date = (timezone.now() - timedelta(days=i)).date()
            views = counts_dict.get(date, 0)
            daily_views.append({"date": date.strftime("%Y-%m-%d"), "views": views})
        daily_views.reverse()

        return {
            "period_days": days,
            "users": {
                "total": total_users,
                "new": new_users,
                "active": active_users,
                "retention_rate": (
                    (active_users / total_users * 100) if total_users > 0 else 0
                ),
            },
            "content": {
                "total_views": total_views,
                "unique_views": unique_views,
                "total_episodes": total_episodes,
                "completion_rate": completion_rate,
            },
            "engagement": {
                "completion_rate": completion_rate,
                "avg_session_duration": AnalyticsService._calculate_avg_session_duration(
                    events_qs
                ),
            },
            "top_episodes": list(top_episodes),
            "daily_views": daily_views,
        }

    @staticmethod
    def _calculate_avg_session_duration(events_qs) -> float:
        """Calculate average session duration from events"""
        try:
            # Group events by session and calculate duration
            sessions = (
                events_qs.values("session_id")
                .annotate(
                    first_event=Min("timestamp"),
                    last_event=Max("timestamp"),
                    event_count=Count("id"),
                )
                .filter(event_count__gt=1)
            )

            total_duration = 0
            session_count = 0

            for session in sessions:
                duration = (
                    session["last_event"] - session["first_event"]
                ).total_seconds()
                if duration > 0:  # Only count sessions with actual duration
                    total_duration += duration
                    session_count += 1

            return (total_duration / session_count) if session_count > 0 else 0

        except Exception as e:
            logger.error(f"Failed to calculate avg session duration: {e}")
            return 0

    @staticmethod
    def get_episode_analytics(episode_id: int, days: int = 30) -> Dict:
        """
        Get detailed analytics for a specific episode

        Args:
            episode_id: Episode ID to analyze
            days: Number of days to look back

        Returns:
            Dictionary containing episode analytics
        """
        try:
            episode = Episode.objects.get(id=episode_id)
        except Episode.DoesNotExist:
            return {"error": "Episode not found"}

        end_date = timezone.now()
        start_date = end_date - timedelta(days=days)

        events_qs = AnalyticsEvent.objects.filter(
            episode=episode, timestamp__gte=start_date, timestamp__lte=end_date
        )

        # Basic metrics
        total_views = events_qs.filter(event_type="episode_view").count()
        unique_viewers = (
            events_qs.filter(event_type="episode_view")
            .values("user")
            .distinct()
            .count()
        )
        completions = events_qs.filter(event_type="episode_complete").count()

        # Engagement patterns
        hourly_views = []
        for hour in range(24):
            views = events_qs.filter(
                event_type="episode_view", timestamp__hour=hour
            ).count()
            hourly_views.append({"hour": hour, "views": views})

        # Device breakdown
        device_breakdown = (
            events_qs.filter(event_type="episode_view")
            .values("device_type")
            .annotate(count=Count("id"))
            .order_by("-count")
        )

        return {
            "episode": {
                "id": episode.id,
                "title": episode.title,
                "duration": getattr(episode, "duration", 0),
            },
            "metrics": {
                "total_views": total_views,
                "unique_viewers": unique_viewers,
                "completions": completions,
                "completion_rate": (
                    (completions / total_views * 100) if total_views > 0 else 0
                ),
            },
            "patterns": {
                "hourly_views": hourly_views,
                "device_breakdown": list(device_breakdown),
            },
        }

    @staticmethod
    def get_user_analytics(user_id: int) -> Dict:
        """
        Get detailed analytics for a specific user

        Args:
            user_id: User ID to analyze

        Returns:
            Dictionary containing user analytics
        """
        try:
            user = User.objects.get(id=user_id)
        except User.DoesNotExist:
            return {"error": "User not found"}

        # Get or create user engagement metrics
        metrics, created = UserEngagementMetrics.objects.get_or_create(user=user)
        if (
            created
            or not metrics.last_calculated
            or (timezone.now() - metrics.last_calculated).days >= 1
        ):
            metrics.update_metrics()

        # Recent activity
        recent_events = AnalyticsEvent.objects.filter(user=user).order_by("-timestamp")[
            :20
        ]

        # Viewing history
        viewed_episodes = (
            AnalyticsEvent.objects.filter(user=user, event_type="episode_view")
            .values("episode__title", "episode__id", "episode__show__title")
            .annotate(
                first_viewed=Min("timestamp"),
                last_viewed=Max("timestamp"),
                view_count=Count("id"),
            )
            .order_by("-last_viewed")
        )

        return {
            "user": {
                "id": user.id,
                "username": user.username,
                "date_joined": user.date_joined,
            },
            "engagement": {
                "score": metrics.engagement_score,
                "total_sessions": metrics.total_sessions,
                "episodes_watched": metrics.episodes_watched,
                "episodes_completed": metrics.episodes_completed,
                "total_watch_time": metrics.total_watch_time,
                "days_active": metrics.days_active,
                "last_active": metrics.last_active_date,
            },
            "recent_activity": [
                {
                    "event_type": event.event_type,
                    "timestamp": event.timestamp,
                    "episode_title": event.episode.title if event.episode else None,
                }
                for event in recent_events
            ],
            "viewed_episodes": list(viewed_episodes),
        }

    @staticmethod
    def update_retention_cohorts():
        """
        Update retention cohort data for all months
        Should be run as a background task
        """
        try:
            # Get first user registration date
            first_user = User.objects.order_by("date_joined").first()
            if not first_user:
                return

            start_date = first_user.date_joined.replace(day=1).date()
            current_date = timezone.now().date().replace(day=1)

            # Process each month from first registration to current month
            current_month = start_date
            while current_month <= current_date:
                cohort, created = RetentionCohort.objects.get_or_create(
                    cohort_month=current_month
                )
                cohort.calculate_retention()

                # Move to next month
                if current_month.month == 12:
                    current_month = current_month.replace(
                        year=current_month.year + 1, month=1
                    )
                else:
                    current_month = current_month.replace(month=current_month.month + 1)

            logger.info("Retention cohorts updated successfully")

        except Exception as e:
            logger.error(f"Failed to update retention cohorts: {e}")


class AnalyticsMiddleware:
    """
    Middleware to automatically track page views and user sessions
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # Process request
        response = self.get_response(request)

        # Track analytics for successful responses
        if response.status_code == 200 and request.user.is_authenticated:
            self._track_page_view(request)

        return response

    def _track_page_view(self, request):
        """Track page views automatically"""
        try:
            # Get or create session ID
            session_id = request.session.session_key
            if not session_id:
                request.session.create()
                session_id = request.session.session_key

            # Determine event type based on URL
            path = request.path
            event_type = "app_open"  # default
            episode = None
            show = None

            # Parse URL to determine content context
            if "/episodes/" in path:
                try:
                    episode_id = path.split("/episodes/")[-1].split("/")[0]
                    episode = Episode.objects.get(id=episode_id)
                    event_type = "episode_view"
                except (ValueError, Episode.DoesNotExist):
                    pass
            elif "/shows/" in path:
                try:
                    show_id = path.split("/shows/")[-1].split("/")[0]
                    show = Show.objects.get(id=show_id)
                    event_type = "show_viewed"
                except (ValueError, Show.DoesNotExist):
                    pass

            # Log the event
            AnalyticsService.log_event(
                event_type=event_type,
                user=request.user,
                session_id=session_id,
                episode=episode,
                show=show,
                request=request,
            )

        except Exception as e:
            logger.error(f"Analytics middleware error: {e}")
            # Don't fail the request if analytics tracking fails
