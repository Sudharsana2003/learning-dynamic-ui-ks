from django.contrib import admin

from .models import (
    ExpoDeviceToken,
    FCMDeviceToken,
    NotificationLog,
    NotificationQueue,
    NotificationSettings,
)


@admin.register(NotificationSettings)
class NotificationSettingsAdmin(admin.ModelAdmin):
    list_display = ("provider", "updated_at")
    readonly_fields = ("updated_at",)

    def has_add_permission(self, request):
        return not NotificationSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(FCMDeviceToken)
class FCMDeviceTokenAdmin(admin.ModelAdmin):
    list_display = ("user", "platform", "is_active", "created_at")
    list_filter = ("platform", "is_active", "created_at")
    search_fields = ("user__username", "user__email", "token")
    readonly_fields = ("created_at", "updated_at")


@admin.register(ExpoDeviceToken)
class ExpoDeviceTokenAdmin(admin.ModelAdmin):
    list_display = ("user", "platform", "is_active", "is_token_valid", "created_at")
    list_filter = ("platform", "is_active", "created_at")
    search_fields = ("user__username", "user__email", "token")
    readonly_fields = ("created_at", "updated_at")

    def is_token_valid(self, obj):
        """Display whether the token format is valid"""
        return obj.is_valid_expo_token()

    is_token_valid.boolean = True
    is_token_valid.short_description = "Valid Token Format"


@admin.register(NotificationQueue)
class NotificationQueueAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "notification_type",
        "condition_type",
        "target_user_count",
        "scheduled_at",
        "created_by",
        "created_at",
    )
    list_filter = ("notification_type", "condition_type")
    search_fields = ("title", "created_by__username")
    readonly_fields = ("created_at",)


@admin.register(NotificationLog)
class NotificationLogAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "notification_type",
        "condition_type",
        "status",
        "target_user_count",
        "sent_count",
        "scheduled_at",
        "created_by",
        "created_at",
    )
    list_filter = ("notification_type", "condition_type", "status")
    search_fields = ("title", "body", "created_by__username")
    readonly_fields = ("created_at",)
