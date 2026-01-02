from django.contrib import admin

from .models import ExpoDeviceToken, FCMDeviceToken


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
