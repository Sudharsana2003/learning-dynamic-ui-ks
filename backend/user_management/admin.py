from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import CustomUser, LoginHistory


@admin.register(CustomUser)
class CustomUserAdmin(UserAdmin):
    """Enhanced admin interface for CustomUser"""

    list_display = (
        "username",
        "email",
        "first_name",
        "last_name",
        "phone_number",
        "is_active",
        "allow_cms_login",
        "is_deleted",
        "date_joined",
    )
    list_filter = (
        "is_active",
        "is_staff",
        "is_superuser",
        "allow_cms_login",
        "is_deleted",
        "notifications_enabled",
        "date_joined",
        "last_login",
    )
    search_fields = ("username", "email", "first_name", "last_name", "phone_number")
    readonly_fields = ("deleted_at",)
    actions = ["restore_deleted_users", "soft_delete_users"]

    fieldsets = UserAdmin.fieldsets + (
        (
            "Additional Info",
            {
                "fields": (
                    "phone_number",
                    "image",
                    "full_name",
                    "audio_language",
                    "date_of_birth",
                )
            },
        ),
        (
            "Preferences",
            {
                "fields": (
                    "notifications_enabled",
                )
            },
        ),
        (
            "CMS Access Control",
            {
                "fields": (
                    "allow_cms_login",
                ),
                "description": "Note: Use the CMS Role Management system to assign specific permissions. This flag only enables/disables basic CMS login access.",
            },
        ),
        (
            "Soft Delete Status",
            {
                "fields": (
                    "is_deleted",
                    "deleted_at",
                ),
                "classes": ("collapse",),
                "description": "Soft delete information. Users marked as deleted have their data anonymized.",
            },
        ),
    )

    def get_queryset(self, request):
        """Override to show all users including soft-deleted ones in admin"""
        return self.model.all_objects.get_queryset()

    @admin.action(description="Restore selected soft-deleted users")
    def restore_deleted_users(self, request, queryset):
        """Restore soft-deleted users"""
        restored_count = 0
        for user in queryset.filter(is_deleted=True):
            user.restore()
            restored_count += 1

        self.message_user(
            request,
            f"Successfully restored {restored_count} user(s). Note: You'll need to manually update their personal information.",
        )

    @admin.action(description="Soft delete selected users")
    def soft_delete_users(self, request, queryset):
        """Soft delete selected users"""
        deleted_count = 0
        for user in queryset.filter(is_deleted=False):
            user.soft_delete()
            deleted_count += 1

        self.message_user(
            request,
            f"Successfully soft deleted {deleted_count} user(s). Their data has been anonymized.",
        )


@admin.register(LoginHistory)
class LoginHistoryAdmin(admin.ModelAdmin):
    """Admin interface for LoginHistory"""

    list_display = (
        "user",
        "login_time_ist_display",
        "ip_address",
        "device_type",
        "browser",
        "os",
        "success",
    )
    list_filter = (
        "success",
        "device_type",
        "browser",
        "os",
        "login_time",
    )
    search_fields = (
        "user__username",
        "user__email",
        "ip_address",
        "user_agent",
    )
    readonly_fields = (
        "user",
        "login_time_ist_display",
        "login_time",
        "ip_address",
        "user_agent",
        "device_type",
        "browser",
        "os",
        "location",
        "success",
    )
    date_hierarchy = "login_time"
    ordering = ("-login_time",)

    def login_time_ist_display(self, obj):
        """Display login time in IST"""
        return obj.login_time_ist.strftime('%b %d, %Y %I:%M %p IST')
    login_time_ist_display.short_description = 'Login Time (IST)'
    login_time_ist_display.admin_order_field = 'login_time'

    def has_add_permission(self, request):
        """Disable manual addition - records are created automatically"""
        return False

    def has_change_permission(self, request, obj=None):
        """Make all fields read-only"""
        return False

    def has_delete_permission(self, request, obj=None):
        """Allow deletion for cleanup"""
        return True
