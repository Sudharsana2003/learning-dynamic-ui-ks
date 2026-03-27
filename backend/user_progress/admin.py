from django.contrib import admin

from .models import (
    EpisodeResumeState,
    Reservation,
    SavedShow,
    UserEpisodeUnlock,
    VideoWatchHistory,
)


@admin.register(UserEpisodeUnlock)
class UserEpisodeUnlockAdmin(admin.ModelAdmin):
    list_display = ["user", "episode", "coins_spent", "unlock_method", "unlocked_at"]
    list_filter = ["unlock_method", "unlocked_at", "coins_spent"]
    search_fields = ["user__username", "episode__title", "episode__show__title"]
    readonly_fields = ["unlocked_at"]

    fieldsets = (
        (None, {"fields": ("user", "episode", "coins_spent", "unlock_method")}),
        ("Timestamps", {"fields": ("unlocked_at",), "classes": ("collapse",)}),
    )


@admin.register(SavedShow)
class SavedShowAdmin(admin.ModelAdmin):
    list_display = ["user", "show", "created_at"]
    list_filter = ["created_at"]
    search_fields = ["user__username", "show__title"]
    readonly_fields = ["created_at"]


@admin.register(Reservation)
class ReservationAdmin(admin.ModelAdmin):
    list_display = ["user", "show", "created_at"]
    list_filter = ["created_at", "show"]
    search_fields = ["user__username", "show__title"]
    readonly_fields = ["created_at"]

    fieldsets = (
        (None, {"fields": ("user", "show")}),
        ("Timestamps", {"fields": ("created_at",), "classes": ("collapse",)}),
    )


@admin.register(VideoWatchHistory)
class VideoWatchHistoryAdmin(admin.ModelAdmin):
    list_display = [
        "user",
        "episode",
        "completion_percentage",
        "session_start",
        "session_end",
    ]
    list_filter = ["session_start", "device_type", "quality_watched"]
    search_fields = ["user__username", "episode__title", "episode__show__title"]
    readonly_fields = ["session_start"]

    fieldsets = (
        (None, {"fields": ("user", "episode")}),
        ("Session", {"fields": ("session_start", "session_end", "session_id")}),
        (
            "Progress",
            {
                "fields": (
                    "position_reached",
                    "total_video_duration",
                    "completion_percentage",
                    "watch_duration_seconds",
                )
            },
        ),
        ("Device", {"fields": ("device_type", "device_id")}),
        ("Quality", {"fields": ("quality_watched", "bandwidth_used_mb")}),
    )


@admin.register(EpisodeResumeState)
class EpisodeResumeStateAdmin(admin.ModelAdmin):
    list_display = [
        "user",
        "episode",
        "watch_percentage",
        "is_completed",
        "last_watched_at",
    ]
    list_editable = ["watch_percentage", "is_completed"]
    list_filter = ["is_completed", "last_watched_at", "watch_percentage"]
    search_fields = ["user__username", "episode__title", "episode__show__title"]
    readonly_fields = ["last_watched_at", "first_watched_at"]

    fieldsets = (
        (None, {"fields": ("user", "episode")}),
        (
            "Resume State",
            {"fields": ("resume_position_seconds", "watch_percentage", "is_completed")},
        ),
        ("Metadata", {"fields": ("total_watch_count", "total_duration_seconds")}),
        ("Device Info", {"fields": ("last_device_type", "last_device_id")}),
        (
            "Timestamps",
            {
                "fields": ("last_watched_at", "first_watched_at"),
                "classes": ("collapse",),
            },
        ),
    )
