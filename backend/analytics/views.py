"""
Analytics views for dashboard integration and API endpoints
"""

from datetime import datetime, timedelta
from django.shortcuts import render, get_object_or_404
from django.contrib.auth.decorators import login_required, user_passes_test
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods
from django.utils import timezone
from django.db.models import Count, Sum, Avg, Q, F, Max, Min
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework import status
import json
import logging

from contents.models import Episode, Show
from user_management.models import CustomUser
from .models import AnalyticsEvent, ViewMetrics, UserEngagementMetrics, RetentionCohort
from .services import AnalyticsService

logger = logging.getLogger(__name__)

# Permission helper


def is_admin_or_content_manager(user):
    """Check if user has admin or content management permissions"""
    return user.is_superuser or user.groups.filter(
        name__in=['Admin', 'ContentManager']
    ).exists()


# Dashboard Views

@login_required
@user_passes_test(is_admin_or_content_manager)
def analytics_dashboard(request):
    """
    Main analytics dashboard with comprehensive metrics
    """
    # Get time period from request (default 30 days)
    days = int(request.GET.get('days', 30))

    # Get dashboard metrics
    metrics = AnalyticsService.get_dashboard_metrics(days)

    # Additional real-time stats
    total_events_today = AnalyticsEvent.objects.filter(
        timestamp__date=timezone.now().date()
    ).count()

    online_users = AnalyticsEvent.objects.filter(
        timestamp__gte=timezone.now() - timedelta(minutes=30)
    ).values('user').distinct().count()

    context = {
        'metrics': metrics,
        'total_events_today': total_events_today,
        'online_users': online_users,
        'selected_period': days
    }

    return render(request, 'analytics/dashboard.html', context)


@login_required
@user_passes_test(is_admin_or_content_manager)
def episode_analytics_detail(request, episode_id):
    """
    Detailed analytics for a specific episode
    """
    days = int(request.GET.get('days', 30))
    analytics_data = AnalyticsService.get_episode_analytics(episode_id, days)

    if 'error' in analytics_data:
        return JsonResponse({'error': analytics_data['error']}, status=404)

    context = {
        'analytics': analytics_data,
        'selected_period': days
    }

    return render(request, 'analytics/episode_detail.html', context)


@login_required
@user_passes_test(is_admin_or_content_manager)
def user_analytics_detail(request, user_id):
    """
    Detailed analytics for a specific user
    """
    analytics_data = AnalyticsService.get_user_analytics(user_id)

    if 'error' in analytics_data:
        return JsonResponse({'error': analytics_data['error']}, status=404)

    context = {
        'analytics': analytics_data
    }

    return render(request, 'analytics/user_detail.html', context)


@login_required
@user_passes_test(is_admin_or_content_manager)
def retention_analysis(request):
    """
    User retention cohort analysis
    """
    # Get retention cohorts
    cohorts = RetentionCohort.objects.all().order_by('-cohort_month')[:12]

    # Prepare data for visualization
    cohort_data = []
    for cohort in cohorts:
        cohort_info = {
            'month': cohort.cohort_month.strftime('%Y-%m'),
            'size': cohort.cohort_size,
            'retention': cohort.retention_data
        }
        cohort_data.append(cohort_info)

    context = {
        'cohorts': cohort_data
    }

    return render(request, 'analytics/retention.html', context)


# API Views

class AnalyticsEventAPI(APIView):
    """
    API for logging analytics events from frontend
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        """Log a new analytics event"""
        try:
            data = request.data

            # Extract required fields
            event_type = data.get('event_type')
            if not event_type:
                return Response(
                    {'error': 'event_type is required'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Get content references
            episode = None
            show = None

            episode_id = data.get('episode_id')
            if episode_id:
                try:
                    episode = Episode.objects.get(id=episode_id)
                except Episode.DoesNotExist:
                    return Response(
                        {'error': 'Episode not found'},
                        status=status.HTTP_404_NOT_FOUND
                    )

            show_id = data.get('show_id')
            if show_id:
                try:
                    show = Show.objects.get(id=show_id)
                except Show.DoesNotExist:
                    return Response(
                        {'error': 'Show not found'},
                        status=status.HTTP_404_NOT_FOUND
                    )

            # Get session ID
            session_id = data.get('session_id', request.session.session_key)

            # Extract metadata
            metadata = data.get('metadata', {})

            # Log the event
            event = AnalyticsService.log_event(
                event_type=event_type,
                user=request.user,
                session_id=session_id,
                episode=episode,
                show=show,
                request=request,
                metadata=metadata
            )

            if event:
                return Response({'success': True, 'event_id': event.id})
            else:
                return Response(
                    {'error': 'Failed to log event'},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )

        except Exception as e:
            logger.error(f"Analytics API error: {e}")
            return Response(
                {'error': 'Internal server error'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class DashboardMetricsAPI(APIView):
    """
    API for fetching dashboard metrics
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Get dashboard metrics for specified period"""
        # Check permissions
        if not is_admin_or_content_manager(request.user):
            return Response(
                {'error': 'Insufficient permissions'},
                status=status.HTTP_403_FORBIDDEN
            )

        days = int(request.GET.get('days', 30))
        metrics = AnalyticsService.get_dashboard_metrics(days)

        return Response(metrics)


class TopContentAPI(APIView):
    """
    API for fetching top performing content
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Get top performing episodes and shows"""
        # Check permissions
        if not is_admin_or_content_manager(request.user):
            return Response(
                {'error': 'Insufficient permissions'},
                status=status.HTTP_403_FORBIDDEN
            )

        days = int(request.GET.get('days', 30))
        limit = int(request.GET.get('limit', 10))

        end_date = timezone.now()
        start_date = end_date - timedelta(days=days)

        # Top episodes by views
        top_episodes = (
            AnalyticsEvent.objects.filter(
                event_type='episode_view',
                timestamp__gte=start_date,
                episode__isnull=False
            )
            .values('episode__id', 'episode__title', 'episode__show__title')
            .annotate(
                views=Count('id'),
                unique_viewers=Count('user', distinct=True)
            )
            .order_by('-views')[:limit]
        )

        # Top shows by total episode views
        top_shows = (
            AnalyticsEvent.objects.filter(
                event_type='episode_view',
                timestamp__gte=start_date,
                episode__show__isnull=False
            )
            .values('episode__show__id', 'episode__show__title')
            .annotate(
                total_views=Count('id'),
                unique_viewers=Count('user', distinct=True),
                episodes_watched=Count('episode', distinct=True)
            )
            .order_by('-total_views')[:limit]
        )

        return Response({
            'top_episodes': list(top_episodes),
            'top_shows': list(top_shows)
        })


class UserEngagementAPI(APIView):
    """
    API for user engagement analytics
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Get user engagement metrics"""
        # Check permissions
        if not is_admin_or_content_manager(request.user):
            return Response(
                {'error': 'Insufficient permissions'},
                status=status.HTTP_403_FORBIDDEN
            )

        # Get top engaged users
        top_users = (
            UserEngagementMetrics.objects
            .select_related('user')
            .order_by('-engagement_score')[:20]
        )

        # Engagement distribution
        engagement_ranges = [
            (90, 100, 'Very High'),
            (70, 89, 'High'),
            (50, 69, 'Medium'),
            (30, 49, 'Low'),
            (0, 29, 'Very Low')
        ]

        distribution = []
        for min_score, max_score, label in engagement_ranges:
            count = UserEngagementMetrics.objects.filter(
                engagement_score__gte=min_score,
                engagement_score__lte=max_score
            ).count()

            distribution.append({
                'range': f"{min_score}-{max_score}",
                'label': label,
                'count': count
            })

        # Recent user activity summary
        recent_activity = (
            AnalyticsEvent.objects.filter(
                timestamp__gte=timezone.now() - timedelta(days=7),
                user__isnull=False
            )
            .values('user__username', 'user__id')
            .annotate(
                events_count=Count('id'),
                last_activity=Max('timestamp')
            )
            .order_by('-events_count')[:10]
        )

        return Response({
            'top_users': [
                {
                    'user_id': metrics.user.id,
                    'username': metrics.user.username,
                    'engagement_score': metrics.engagement_score,
                    'episodes_watched': metrics.episodes_watched,
                    'total_watch_time': metrics.total_watch_time,
                    'last_active': metrics.last_active_date
                }
                for metrics in top_users
            ],
            'engagement_distribution': distribution,
            'recent_activity': list(recent_activity)
        })


# AJAX endpoints for dashboard

@login_required
@user_passes_test(is_admin_or_content_manager)
@require_http_methods(["GET"])
def get_realtime_stats(request):
    """Get real-time statistics for dashboard updates"""
    try:
        # Current active users (last 5 minutes)
        active_users = AnalyticsEvent.objects.filter(
            timestamp__gte=timezone.now() - timedelta(minutes=5)
        ).values('user').distinct().count()

        # Events in last hour
        events_last_hour = AnalyticsEvent.objects.filter(
            timestamp__gte=timezone.now() - timedelta(hours=1)
        ).count()

        # Top episode right now (last 30 minutes)
        top_episode_now = (
            AnalyticsEvent.objects.filter(
                event_type='episode_view',
                timestamp__gte=timezone.now() - timedelta(minutes=30),
                episode__isnull=False
            )
            .values('episode__title')
            .annotate(views=Count('id'))
            .order_by('-views')
            .first()
        )

        return JsonResponse({
            'active_users': active_users,
            'events_last_hour': events_last_hour,
            'top_episode_now': top_episode_now['episode__title'] if top_episode_now else 'None'
        })

    except Exception as e:
        logger.error(f"Real-time stats error: {e}")
        return JsonResponse({'error': 'Failed to fetch stats'}, status=500)


@login_required
@user_passes_test(is_admin_or_content_manager)
@require_http_methods(["POST"])
def refresh_metrics(request):
    """Manually refresh analytics metrics"""
    try:
        # Update view metrics for all episodes with recent activity
        recent_episodes = (
            AnalyticsEvent.objects.filter(
                event_type='episode_view',
                timestamp__gte=timezone.now() - timedelta(days=1),
                episode__isnull=False
            )
            .values('episode')
            .distinct()
        )

        updated_count = 0
        for item in recent_episodes:
            try:
                episode = Episode.objects.get(id=item['episode'])
                metrics, created = ViewMetrics.objects.get_or_create(episode=episode)
                metrics.update_metrics()
                updated_count += 1
            except Episode.DoesNotExist:
                continue

        # Update retention cohorts
        AnalyticsService.update_retention_cohorts()

        return JsonResponse({
            'success': True,
            'episodes_updated': updated_count,
            'message': 'Metrics refreshed successfully'
        })

    except Exception as e:
        logger.error(f"Metrics refresh error: {e}")
        return JsonResponse({
            'success': False,
            'error': 'Failed to refresh metrics'
        }, status=500)
