"""
Analytics admin interface with comprehensive dashboard and analytics views
"""

from django.contrib import admin
from django.urls import reverse
from django.utils import timezone
from django.utils.html import format_html

from .models import AnalyticsEvent, RetentionCohort, UserEngagementMetrics, ViewMetrics


@admin.register(AnalyticsEvent)
class AnalyticsEventAdmin(admin.ModelAdmin):
    """Analytics events administration"""

    list_display = (
        "event_type_display",
        "user_link",
        "content_link",
        "device_type",
        "timestamp_short",
        "session_id_short",
    )
    list_filter = ("event_type", "device_type", "timestamp", "episode__show")
    search_fields = (
        "user__username",
        "episode__title",
        "show__title",
        "session_id",
        "ip_address",
    )
    date_hierarchy = "timestamp"
    readonly_fields = ("timestamp", "ip_address", "user_agent")

    fieldsets = (
        ("Event Information", {"fields": ("event_type", "timestamp", "session_id")}),
        ("User Context", {"fields": ("user", "device_type")}),
        ("Content Context", {"fields": ("episode", "show")}),
        (
            "Technical Details",
            {
                "fields": ("user_agent", "ip_address", "country", "metadata"),
                "classes": ("collapse",),
            },
        ),
    )

    def event_type_display(self, obj):
        """Display event type with icon"""
        icons = {
            "episode_view": "👀",
            "episode_start": "▶️",
            "episode_complete": "✅",
            "episode_pause": "⏸️",
            "user_login": "🔑",
            "app_open": "📱",
        }
        icon = icons.get(obj.event_type, "📊")
        return format_html("{} {}", icon, obj.get_event_type_display())

    event_type_display.short_description = "Event"

    def user_link(self, obj):
        """Display user with link to user admin"""
        if obj.user:
            url = reverse("admin:user_management_customuser_change", args=[obj.user.id])
            return format_html('<a href="{}">{}</a>', url, obj.user.username)
        return "Anonymous"

    user_link.short_description = "User"

    def content_link(self, obj):
        """Display content with admin link"""
        if obj.episode:
            url = reverse("admin:contents_episode_change", args=[obj.episode.id])
            return format_html('<a href="{}">📺 {}</a>', url, obj.episode.title[:30])
        elif obj.show:
            url = reverse("admin:contents_show_change", args=[obj.show.id])
            return format_html('<a href="{}">📚 {}</a>', url, obj.show.title[:30])
        return "-"

    content_link.short_description = "Content"

    def timestamp_short(self, obj):
        """Display shortened timestamp"""
        return obj.timestamp.strftime("%m/%d %H:%M")

    timestamp_short.short_description = "Time"

    def session_id_short(self, obj):
        """Display shortened session ID"""
        return obj.session_id[:8] if obj.session_id else "-"

    session_id_short.short_description = "Session"


@admin.register(ViewMetrics)
class ViewMetricsAdmin(admin.ModelAdmin):
    """View metrics administration"""

    list_display = (
        "content_display",
        "total_views",
        "unique_views",
        "completion_rate_display",
        "engagement_score",
        "last_updated_short",
    )
    list_filter = ("last_updated",)
    search_fields = ("episode__title", "show__title")
    readonly_fields = ("last_updated",)

    fieldsets = (
        ("Content", {"fields": ("episode", "show")}),
        (
            "View Metrics",
            {"fields": ("total_views", "unique_views", "total_watch_time")},
        ),
        (
            "Engagement Metrics",
            {"fields": ("completion_rate", "average_watch_percentage", "bounce_rate")},
        ),
        (
            "Time-based Metrics",
            {
                "fields": (
                    "views_today",
                    "views_this_week",
                    "views_this_month",
                    "last_updated",
                )
            },
        ),
    )

    actions = ["update_metrics"]

    def content_display(self, obj):
        """Display content with type"""
        if obj.episode:
            return f"📺 {obj.episode.title}"
        elif obj.show:
            return f"📚 {obj.show.title}"
        return "Unknown"

    content_display.short_description = "Content"

    def completion_rate_display(self, obj):
        """Display completion rate with color coding"""
        rate = obj.completion_rate
        if rate >= 70:
            color = "green"
        elif rate >= 40:
            color = "orange"
        else:
            color = "red"

        return format_html('<span style="color: {}">{:.1f}%</span>', color, rate)

    completion_rate_display.short_description = "Completion"

    def engagement_score(self, obj):
        """Calculate and display engagement score"""
        if obj.total_views > 0:
            score = (
                obj.completion_rate * 0.5
                + obj.average_watch_percentage * 0.3
                + (100 - obj.bounce_rate) * 0.2
            )
            return f"{score:.1f}%"
        return "0%"

    engagement_score.short_description = "Engagement"

    def last_updated_short(self, obj):
        """Display last updated time"""
        return obj.last_updated.strftime("%m/%d %H:%M")

    last_updated_short.short_description = "Updated"

    def update_metrics(self, request, queryset):
        """Action to update metrics for selected items"""
        updated = 0
        for metrics in queryset:
            try:
                metrics.update_metrics()
                updated += 1
            except Exception as e:
                self.message_user(request, f"Failed to update {metrics}: {e}")

        self.message_user(request, f"Successfully updated {updated} metrics")

    update_metrics.short_description = "Update selected metrics"


@admin.register(UserEngagementMetrics)
class UserEngagementMetricsAdmin(admin.ModelAdmin):
    """User engagement metrics administration"""

    list_display = (
        "user_link",
        "engagement_score_display",
        "activity_summary",
        "retention_info",
        "last_active_display",
    )
    list_filter = (
        "engagement_score",
        "days_active",
        "last_active_date",
        "favorite_genre",
        "preferred_watch_time",
    )
    search_fields = ("user__username", "user__email")
    readonly_fields = ("last_calculated", "days_since_registration")

    fieldsets = (
        ("User", {"fields": ("user",)}),
        (
            "Activity Metrics",
            {
                "fields": (
                    "total_sessions",
                    "total_watch_time",
                    "episodes_watched",
                    "episodes_completed",
                    "average_session_duration",
                )
            },
        ),
        ("Engagement", {"fields": ("engagement_score",)}),
        (
            "Retention",
            {
                "fields": (
                    "days_since_registration",
                    "days_active",
                    "last_active_date",
                    "consecutive_days_active",
                )
            },
        ),
        ("Behavioral Patterns", {"fields": ("favorite_genre", "preferred_watch_time")}),
        ("System", {"fields": ("last_calculated",), "classes": ("collapse",)}),
    )

    actions = ["update_user_metrics", "calculate_engagement_scores"]

    def user_link(self, obj):
        """Display user with link"""
        url = reverse("admin:user_management_customuser_change", args=[obj.user.id])
        return format_html('<a href="{}">{}</a>', url, obj.user.username)

    user_link.short_description = "User"

    def engagement_score_display(self, obj):
        """Display engagement score with visual indicator"""
        score = obj.engagement_score
        if score >= 80:
            color = "green"
            emoji = "🔥"
        elif score >= 60:
            color = "blue"
            emoji = "👍"
        elif score >= 40:
            color = "orange"
            emoji = "👌"
        else:
            color = "red"
            emoji = "😴"

        return format_html(
            '<span style="color: {}">{} {:.1f}%</span>', color, emoji, score
        )

    engagement_score_display.short_description = "Engagement"

    def activity_summary(self, obj):
        """Display activity summary"""
        return format_html(
            "📺 {} episodes<br>⏱️ {}h watched<br>📱 {} sessions",
            obj.episodes_watched,
            obj.total_watch_time // 3600,
            obj.total_sessions,
        )

    activity_summary.short_description = "Activity"

    def retention_info(self, obj):
        """Display retention information"""
        active_ratio = (obj.days_active / max(obj.days_since_registration, 1)) * 100
        return format_html(
            "📅 {} days active<br>📈 {:.1f}% retention<br>🔥 {} consecutive",
            obj.days_active,
            active_ratio,
            obj.consecutive_days_active,
        )

    retention_info.short_description = "Retention"

    def last_active_display(self, obj):
        """Display last active date"""
        if obj.last_active_date:
            days_ago = (timezone.now().date() - obj.last_active_date).days
            if days_ago == 0:
                return format_html('<span style="color: green;">Today</span>')
            elif days_ago == 1:
                return format_html('<span style="color: blue;">Yesterday</span>')
            elif days_ago <= 7:
                return format_html(
                    '<span style="color: orange;">{} days ago</span>', days_ago
                )
            else:
                return format_html(
                    '<span style="color: red;">{} days ago</span>', days_ago
                )
        return "Never"

    last_active_display.short_description = "Last Active"

    def update_user_metrics(self, request, queryset):
        """Action to update metrics for selected users"""
        updated = 0
        for metrics in queryset:
            try:
                metrics.update_metrics()
                updated += 1
            except Exception as e:
                self.message_user(
                    request, f"Failed to update {metrics.user.username}: {e}"
                )

        self.message_user(request, f"Successfully updated {updated} user metrics")

    update_user_metrics.short_description = "Update selected user metrics"

    def calculate_engagement_scores(self, request, queryset):
        """Action to recalculate engagement scores"""
        updated = 0
        for metrics in queryset:
            try:
                old_score = metrics.engagement_score
                new_score = metrics.calculate_engagement_score()
                metrics.save()
                updated += 1
            except Exception as e:
                self.message_user(
                    request, f"Failed to update {metrics.user.username}: {e}"
                )

        self.message_user(
            request, f"Recalculated engagement scores for {updated} users"
        )

    calculate_engagement_scores.short_description = "Recalculate engagement scores"


@admin.register(RetentionCohort)
class RetentionCohortAdmin(admin.ModelAdmin):
    """Retention cohort administration"""

    list_display = (
        "cohort_month_display",
        "cohort_size",
        "retention_summary",
        "last_updated_short",
    )
    list_filter = ("cohort_month", "last_updated")
    readonly_fields = ("last_updated",)

    fieldsets = (
        ("Cohort Information", {"fields": ("cohort_month", "cohort_size")}),
        ("Retention Data", {"fields": ("retention_data",)}),
        ("System", {"fields": ("last_updated",)}),
    )

    actions = ["recalculate_retention"]

    def cohort_month_display(self, obj):
        """Display cohort month with formatting"""
        return obj.cohort_month.strftime("%B %Y")

    cohort_month_display.short_description = "Cohort"

    def retention_summary(self, obj):
        """Display key retention metrics"""
        data = obj.retention_data
        if data:
            day_1 = data.get(1, 0)
            day_7 = data.get(7, 0)
            day_30 = data.get(30, 0)
            return format_html(
                "D1: {:.1f}%<br>D7: {:.1f}%<br>D30: {:.1f}%", day_1, day_7, day_30
            )
        return "No data"

    retention_summary.short_description = "Key Metrics"

    def last_updated_short(self, obj):
        """Display last updated time"""
        return obj.last_updated.strftime("%m/%d %H:%M")

    last_updated_short.short_description = "Updated"

    def recalculate_retention(self, request, queryset):
        """Action to recalculate retention for selected cohorts"""
        updated = 0
        for cohort in queryset:
            try:
                cohort.calculate_retention()
                updated += 1
            except Exception as e:
                self.message_user(request, f"Failed to update {cohort}: {e}")

        self.message_user(request, f"Recalculated retention for {updated} cohorts")

    recalculate_retention.short_description = "Recalculate retention data"


# Custom admin site configuration for analytics dashboard
admin.site.site_header = "KathaiShorts Analytics Admin"
admin.site.site_title = "Analytics Admin"
admin.site.index_title = "Analytics Dashboard"
