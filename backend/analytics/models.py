from datetime import timedelta

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

from contents.models import Episode, Show
from user_management.models import CustomUser


class AnalyticsEvent(models.Model):
    """
    Core analytics events tracking user interactions
    """

    EVENT_TYPES = [
        # Content and Video Events
        ("episode_view", "Episode View"),
        ("episode_start", "Episode Started"),
        ("episode_complete", "Episode Completed"),
        ("episode_pause", "Episode Paused"),
        ("episode_resume", "Episode Resumed"),
        ("episode_seek", "Episode Seek"),
        ("episode_quality_change", "Quality Changed"),
        ("episode_audio_change", "Audio Track Changed"),
        ("video_speed_changed", "Video Speed Changed"),
        ("episode_25_percent", "25% Progress"),
        ("episode_50_percent", "50% Progress"),
        ("episode_75_percent", "75% Progress"),
        ("show_viewed", "Show Page Viewed"),
        # App Lifecycle Events
        ("app_open", "App Opened"),
        ("app_background", "App Backgrounded"),
        ("app_foreground", "App Foregrounded"),
        ("app_terminate", "App Terminated"),
        ("app_launch_performance", "App Launch Performance"),
        ("app_interactive", "App Interactive"),
        # User and Authentication Events
        ("user_registration", "User Registered"),
        ("user_login", "User Logged In"),
        ("user_logout", "User Logged Out"),
        ("login_attempt", "Login Attempt"),
        ("registration_flow_start", "Registration Flow Started"),
        ("registration_info_completed", "Registration Info Completed"),
        ("user_identified", "User Identified"),
        # Search and Navigation Events
        ("search_performed", "Search Performed"),
        ("search_pagination", "Search Pagination"),
        ("search_result_clicked", "Search Result Clicked"),
        ("screen_view", "Screen View"),
        ("screen_exit", "Screen Exit"),
        ("navigation_action", "Navigation Action"),
        # Commerce and Purchase Events
        ("coin_purchase", "Coins Purchased"),
        ("coin_purchase_initiated", "Coin Purchase Initiated"),
        ("coin_purchase_completed", "Coin Purchase Completed"),
        ("coin_purchase_failed", "Coin Purchase Failed"),
        ("episode_unlock", "Episode Unlocked"),
        ("purchase_flow_step", "Purchase Flow Step"),
        # User Interaction Events
        ("content_interaction", "Content Interaction"),
        ("user_interaction", "User Interaction"),
        ("session_action", "Session Action"),
        ("engagement_metric", "Engagement Metric"),
        # Performance and Error Events
        ("performance_metric", "Performance Metric"),
        ("screen_load_performance", "Screen Load Performance"),
        ("api_performance", "API Performance"),
        ("memory_usage", "Memory Usage"),
        ("fps_measurement", "FPS Measurement"),
        ("network_performance", "Network Performance"),
        ("app_error", "App Error"),
        ("critical_error", "Critical Error"),
        ("network_error", "Network Error"),
        ("component_error", "Component Error"),
        ("async_operation_error", "Async Operation Error"),
        ("api_call", "API Call"),
        # Analytics System Events
        ("analytics_service_init", "Analytics Service Initialized"),
        ("debug_test", "Debug Test Event"),
    ]

    DEVICE_TYPES = [
        ("mobile", "Mobile"),
        ("tablet", "Tablet"),
        ("desktop", "Desktop"),
        ("tv", "Smart TV"),
        ("unknown", "Unknown"),
    ]

    # Core fields
    event_type = models.CharField(max_length=30, choices=EVENT_TYPES)
    user = models.ForeignKey(
        CustomUser,
        on_delete=models.CASCADE,
        related_name="analytics_events",
        null=True,
        blank=True,  # Allow anonymous events
    )
    session_id = models.CharField(max_length=100, db_index=True)
    timestamp = models.DateTimeField(default=timezone.now, db_index=True)

    # Content context
    episode = models.ForeignKey(
        Episode,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="analytics_events",
    )
    show = models.ForeignKey(
        Show,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="analytics_events",
    )

    # Device and location context
    device_type = models.CharField(
        max_length=10, choices=DEVICE_TYPES, default="unknown"
    )
    user_agent = models.TextField(blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    country = models.CharField(max_length=2, blank=True)  # ISO country code

    # Event-specific data (JSON for flexibility)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-timestamp"]
        indexes = [
            models.Index(fields=["event_type", "-timestamp"]),
            models.Index(fields=["user", "-timestamp"]),
            models.Index(fields=["episode", "-timestamp"]),
            models.Index(fields=["show", "-timestamp"]),
            models.Index(fields=["session_id", "-timestamp"]),
            models.Index(fields=["timestamp"]),
        ]

    def __str__(self):
        user_info = f"{self.user.username}" if self.user else "Anonymous"
        content_info = ""
        if self.episode:
            content_info = f" on {self.episode.title}"
        elif self.show:
            content_info = f" on {self.show.title}"
        return f"{user_info} - {self.get_event_type_display()}{content_info}"


class ViewMetrics(models.Model):
    """
    Aggregated view metrics for episodes and shows
    Updated in real-time and via background tasks
    """

    # Content reference
    episode = models.OneToOneField(
        Episode,
        on_delete=models.CASCADE,
        related_name="view_metrics",
        null=True,
        blank=True,
    )
    show = models.OneToOneField(
        Show,
        on_delete=models.CASCADE,
        related_name="view_metrics",
        null=True,
        blank=True,
    )

    # View metrics
    total_views = models.PositiveIntegerField(default=0)
    unique_views = models.PositiveIntegerField(default=0)
    total_watch_time = models.PositiveIntegerField(default=0)  # in seconds

    # Engagement metrics
    completion_rate = models.FloatField(
        default=0.0,
        validators=[MinValueValidator(0.0), MaxValueValidator(100.0)],
        help_text="Percentage of views that completed (>90%)",
    )
    average_watch_percentage = models.FloatField(
        default=0.0,
        validators=[MinValueValidator(0.0), MaxValueValidator(100.0)],
        help_text="Average percentage watched per view",
    )
    bounce_rate = models.FloatField(
        default=0.0,
        validators=[MinValueValidator(0.0), MaxValueValidator(100.0)],
        help_text="Percentage of views that lasted <30 seconds",
    )

    # Time-based metrics
    last_updated = models.DateTimeField(auto_now=True)
    views_today = models.PositiveIntegerField(default=0)
    views_this_week = models.PositiveIntegerField(default=0)
    views_this_month = models.PositiveIntegerField(default=0)

    class Meta:
        indexes = [
            models.Index(fields=["-total_views"]),
            models.Index(fields=["-unique_views"]),
            models.Index(fields=["-completion_rate"]),
            models.Index(fields=["-last_updated"]),
        ]

    def __str__(self):
        content = self.episode or self.show
        return f"Metrics for {content} - {self.total_views} views"

    def update_metrics(self):
        """Recalculate metrics from analytics events"""
        if self.episode:
            content_events = AnalyticsEvent.objects.filter(episode=self.episode)
        else:
            content_events = AnalyticsEvent.objects.filter(show=self.show)

        # Calculate basic view metrics
        view_events = content_events.filter(event_type="episode_view")
        self.total_views = view_events.count()
        self.unique_views = view_events.values("user").distinct().count()

        # Calculate completion rate
        complete_events = content_events.filter(event_type="episode_complete")
        if self.total_views > 0:
            self.completion_rate = (complete_events.count() / self.total_views) * 100

        # Calculate time-based metrics
        today = timezone.now().date()
        week_ago = today - timedelta(days=7)
        month_ago = today - timedelta(days=30)

        self.views_today = view_events.filter(timestamp__date=today).count()
        self.views_this_week = view_events.filter(timestamp__date__gte=week_ago).count()
        self.views_this_month = view_events.filter(
            timestamp__date__gte=month_ago
        ).count()

        self.save()


class UserEngagementMetrics(models.Model):
    """
    Per-user engagement metrics for retention analysis
    """

    user = models.OneToOneField(
        CustomUser, on_delete=models.CASCADE, related_name="engagement_metrics"
    )

    # Activity metrics
    total_sessions = models.PositiveIntegerField(default=0)
    total_watch_time = models.PositiveIntegerField(default=0)  # in seconds
    episodes_watched = models.PositiveIntegerField(default=0)
    episodes_completed = models.PositiveIntegerField(default=0)

    # Engagement scores (0-100)
    engagement_score = models.FloatField(
        default=0.0,
        validators=[MinValueValidator(0.0), MaxValueValidator(100.0)],
        help_text="Overall engagement score based on activity",
    )

    # Retention metrics
    days_since_registration = models.PositiveIntegerField(default=0)
    days_active = models.PositiveIntegerField(default=0)
    last_active_date = models.DateField(null=True, blank=True)
    consecutive_days_active = models.PositiveIntegerField(default=0)

    # Behavioral patterns
    favorite_genre = models.CharField(max_length=100, blank=True)
    average_session_duration = models.PositiveIntegerField(default=0)  # in seconds
    preferred_watch_time = models.CharField(
        max_length=20,
        choices=[
            ("morning", "Morning (6-12)"),
            ("afternoon", "Afternoon (12-18)"),
            ("evening", "Evening (18-24)"),
            ("night", "Night (0-6)"),
        ],
        blank=True,
    )

    # Update tracking
    last_calculated = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=["-engagement_score"]),
            models.Index(fields=["-total_watch_time"]),
            models.Index(fields=["last_active_date"]),
            models.Index(fields=["-days_active"]),
        ]

    def __str__(self):
        return f"{self.user.username} - Engagement: {self.engagement_score:.1f}%"

    def calculate_engagement_score(self):
        """Calculate user engagement score based on multiple factors"""
        score = 0

        # Activity level (40% of score)
        if self.days_since_registration > 0:
            activity_ratio = min(self.days_active / self.days_since_registration, 1.0)
            score += activity_ratio * 40

        # Completion rate (30% of score)
        if self.episodes_watched > 0:
            completion_ratio = min(self.episodes_completed / self.episodes_watched, 1.0)
            score += completion_ratio * 30

        # Session frequency (20% of score)
        if self.days_since_registration > 0:
            session_frequency = (
                min(self.total_sessions / self.days_since_registration, 2.0) / 2.0
            )
            score += session_frequency * 20

        # Recent activity (10% of score)
        if self.last_active_date:
            days_since_last_active = (
                timezone.now().date() - self.last_active_date
            ).days
            recency_score = max(0, 10 - days_since_last_active) / 10
            score += recency_score * 10

        self.engagement_score = min(score, 100.0)
        return self.engagement_score

    def update_metrics(self):
        """Recalculate user engagement metrics from events"""
        user_events = AnalyticsEvent.objects.filter(user=self.user)

        # Calculate basic metrics
        self.total_sessions = user_events.filter(event_type="app_open").count()

        view_events = user_events.filter(event_type="episode_view")
        self.episodes_watched = view_events.values("episode").distinct().count()

        complete_events = user_events.filter(event_type="episode_complete")
        self.episodes_completed = complete_events.values("episode").distinct().count()

        # Calculate days since registration
        if self.user.date_joined:
            self.days_since_registration = (
                timezone.now().date() - self.user.date_joined.date()
            ).days

        # Calculate active days
        active_dates = user_events.values_list("timestamp__date", flat=True).distinct()
        self.days_active = len(active_dates)

        if active_dates:
            self.last_active_date = max(active_dates)

        # Calculate engagement score
        self.calculate_engagement_score()

        self.save()


class RetentionCohort(models.Model):
    """
    Cohort analysis for user retention tracking
    """

    # Cohort identification
    cohort_month = models.DateField(help_text="First day of the registration month")
    cohort_size = models.PositiveIntegerField(
        help_text="Number of users in this cohort"
    )

    # Retention data by period (JSON for flexibility)
    retention_data = models.JSONField(
        default=dict,
        help_text="Retention percentages by period: {1: 85.5, 7: 42.3, 30: 15.8, ...}",
    )

    # Metadata
    last_updated = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-cohort_month"]
        indexes = [
            models.Index(fields=["cohort_month"]),
            models.Index(fields=["-last_updated"]),
        ]

    def __str__(self):
        return (
            f"Cohort {self.cohort_month.strftime('%Y-%m')} - {self.cohort_size} users"
        )

    def calculate_retention(self):
        """Calculate retention rates for this cohort"""
        # Get users who registered in this cohort month
        cohort_users = CustomUser.objects.filter(
            date_joined__year=self.cohort_month.year,
            date_joined__month=self.cohort_month.month,
        )

        self.cohort_size = cohort_users.count()
        retention_data = {}

        if self.cohort_size > 0:
            # Calculate retention for different periods
            periods = [1, 3, 7, 14, 30, 60, 90, 180]

            for days in periods:
                target_date = self.cohort_month + timedelta(days=days)
                if target_date <= timezone.now().date():
                    # Count users active on or after target date
                    active_users = (
                        cohort_users.filter(
                            analytics_events__timestamp__date__gte=target_date
                        )
                        .distinct()
                        .count()
                    )

                    retention_data[days] = (active_users / self.cohort_size) * 100

        self.retention_data = retention_data
        self.save()
