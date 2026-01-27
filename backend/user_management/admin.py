from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import (
    CustomUser,
    DemoAccount,
    LoginHistory,
    UserSupportTicketImage,
    UserTicket,
)


@admin.register(CustomUser)
class CustomUserAdmin(UserAdmin):
    """Enhanced admin interface for CustomUser"""

    list_display = (
        "username",
        "email",
        "first_name",
        "last_name",
        "phone_number",
        "user_type",
        "is_active",
        "allow_cms_login",
        "is_deleted",
        "date_joined",
        "app_language",
    )
    list_filter = (
        "is_active",
        "is_staff",
        "is_superuser",
        "user_type",
        "allow_cms_login",
        "is_deleted",
        "notifications_enabled",
        "theme_preference",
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
                    "app_language",
                )
            },
        ),
        (
            "Preferences",
            {
                "fields": (
                    "notifications_enabled",
                    "theme_preference",
                )
            },
        ),
        (
            "CMS Access Control",
            {
                "fields": (
                    "user_type",
                    "allow_cms_login",
                ),
                "description": (
                    "Note: Use the CMS Role Management system to assign specific "
                    "permissions. This flag only enables/disables basic CMS login access."
                ),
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
            f"Successfully restored {restored_count} user(s). "
            "Note: You'll need to manually update their personal information.",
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
        "device_make",
        "device_model",
        "platform",
        "os",
        "app_version",
        "network_type",
        "success",
    )
    list_filter = (
        "success",
        "platform",
        "device_type",
        "device_make",
        "os",
        "network_type",
        "is_device",
        "login_time",
    )
    search_fields = (
        "user__username",
        "user__email",
        "ip_address",
        "user_agent",
        "device_make",
        "device_model",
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
        "failure_reason",
        # Device Hardware
        "device_make",
        "device_model",
        "device_model_id",
        "device_year",
        # OS Details
        "os_version",
        "os_build_id",
        # Screen Properties
        "screen_width",
        "screen_height",
        "screen_scale",
        "screen_ppi",
        "screen_density_bucket",
        # App Context
        "app_version",
        "app_build_number",
        "platform",
        # Device Capabilities
        "is_device",
        "total_memory",
        # User Preferences
        "notifications_enabled",
        "user_locale",
        "user_timezone",
        # Network Info
        "network_type",
        "cellular_generation",
        "is_connection_expensive",
    )

    fieldsets = (
        (
            "User & Time",
            {
                "fields": (
                    "user",
                    "login_time_ist_display",
                    "login_time",
                    "success",
                    "failure_reason",
                )
            },
        ),
        (
            "Network Information",
            {
                "fields": (
                    "ip_address",
                    "location",
                    "network_type",
                    "cellular_generation",
                    "is_connection_expensive",
                )
            },
        ),
        (
            "Device Hardware",
            {
                "fields": (
                    "device_make",
                    "device_model",
                    "device_model_id",
                    "device_year",
                    "is_device",
                    "total_memory",
                )
            },
        ),
        ("Operating System", {"fields": ("os", "os_version", "os_build_id")}),
        (
            "Screen Properties",
            {
                "fields": (
                    "screen_width",
                    "screen_height",
                    "screen_scale",
                    "screen_ppi",
                    "screen_density_bucket",
                )
            },
        ),
        (
            "App Context",
            {
                "fields": (
                    "platform",
                    "app_version",
                    "app_build_number",
                    "device_type",
                    "browser",
                )
            },
        ),
        (
            "User Preferences",
            {"fields": ("notifications_enabled", "user_locale", "user_timezone")},
        ),
        ("Raw Data", {"fields": ("user_agent",), "classes": ("collapse",)}),
    )

    date_hierarchy = "login_time"
    ordering = ("-login_time",)

    def login_time_ist_display(self, obj):
        """Display login time in IST"""
        return obj.login_time_ist.strftime("%b %d, %Y %I:%M %p IST")

    login_time_ist_display.short_description = "Login Time (IST)"
    login_time_ist_display.admin_order_field = "login_time"

    def has_add_permission(self, request):
        """Disable manual addition - records are created automatically"""
        return False

    def has_change_permission(self, request, obj=None):
        """Make all fields read-only"""
        return False

    def has_delete_permission(self, request, obj=None):
        """Allow deletion for cleanup"""
        return True


class UserSupportTicketImageInline(admin.TabularInline):
    """Inline admin for ticket images"""

    model = UserSupportTicketImage
    extra = 0
    readonly_fields = ("id", "created_at")
    fields = ("image", "created_at")


@admin.register(UserTicket)
class UserTicketAdmin(admin.ModelAdmin):
    """Admin interface for user support tickets"""

    list_display = (
        "id",
        "name",
        "email",
        "source",
        "status",
        "issue_category",
        "created_at",
        "resolved_at",
    )
    list_filter = (
        "status",
        "source",
        "issue_category",
        "created_at",
        "resolved_at",
    )
    search_fields = (
        "id",
        "name",
        "phone",
        "user__username",
        "user__email",
        "email",
        "ticket_description",
    )
    readonly_fields = ("id", "created_at", "updated_at", "ip_address")
    date_hierarchy = "created_at"
    ordering = ("-created_at",)
    inlines = [UserSupportTicketImageInline]

    fieldsets = (
        (
            "Contact Information",
            {"fields": ("name", "phone", "email", "user")},
        ),
        (
            "Issue Details",
            {"fields": ("ticket_description", "issue_category", "status")},
        ),
        (
            "Metadata",
            {
                "fields": ("source", "ip_address", "created_at", "updated_at"),
                "classes": ("collapse",),
            },
        ),
        ("Timeline", {"fields": ("resolved_at",)}),
    )

    def has_add_permission(self, request):
        """Allow manual ticket creation"""
        return True


@admin.register(UserSupportTicketImage)
class UserSupportTicketImageAdmin(admin.ModelAdmin):
    """Admin interface for ticket images"""

    list_display = (
        "id",
        "ticket",
        "created_at",
    )
    list_filter = ("created_at",)
    search_fields = ("ticket__id",)
    readonly_fields = ("id", "created_at")
    date_hierarchy = "created_at"
    ordering = ("-created_at",)

    fieldsets = (
        ("Ticket Association", {"fields": ("ticket",)}),
        ("Image Details", {"fields": ("image", "created_at")}),
    )


@admin.register(DemoAccount)
class DemoAccountAdmin(admin.ModelAdmin):
    """
    Admin interface for Demo Accounts.

    Demo accounts allow certain phone numbers to bypass OTP validation
    for app review, QA testing, and demonstrations.
    """

    list_display = (
        "name",
        "phone_number",
        "otp_display",
        "is_active",
        "purpose_short",
        "created_by",
        "created_at",
    )
    list_filter = (
        "is_active",
        "created_at",
    )
    search_fields = (
        "name",
        "phone_number",
        "purpose",
        "notes",
    )
    readonly_fields = (
        "id",
        "created_at",
        "updated_at",
        "created_by",
        "updated_by",
    )
    date_hierarchy = "created_at"
    ordering = ("-created_at",)

    fieldsets = (
        (
            "Demo Account Details",
            {
                "fields": (
                    "phone_number",
                    "name",
                    "is_active",
                )
            },
        ),
        (
            "OTP Configuration",
            {
                "fields": ("custom_otp",),
                "description": (
                    "Leave blank to accept any OTP code. "
                    "Set a specific 6-digit code for production demo accounts."
                ),
            },
        ),
        (
            "Documentation",
            {
                "fields": (
                    "purpose",
                    "notes",
                )
            },
        ),
        (
            "Audit Information",
            {
                "fields": (
                    "id",
                    "created_by",
                    "created_at",
                    "updated_by",
                    "updated_at",
                ),
                "classes": ("collapse",),
            },
        ),
    )

    def otp_display(self, obj):
        """Display OTP status"""
        if obj.custom_otp:
            return f"Fixed: {obj.custom_otp}"
        return "Any OTP"

    otp_display.short_description = "OTP"

    def purpose_short(self, obj):
        """Display truncated purpose"""
        if obj.purpose:
            return obj.purpose[:50] + "..." if len(obj.purpose) > 50 else obj.purpose
        return "-"

    purpose_short.short_description = "Purpose"

    def save_model(self, request, obj, form, change):
        """Set created_by and updated_by fields"""
        if not change:
            obj.created_by = request.user
        obj.updated_by = request.user
        super().save_model(request, obj, form, change)
