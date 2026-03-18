from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from core.history_admin import RestrictedHistoryAdmin

from .models import (
    AppleAuthProfile,
    AppVersionConfig,
    CustomUser,
    DemoAccount,
    GoogleAuthProfile,
    LoginHistory,
    UserPreference,
)


class UserPreferenceInline(admin.StackedInline):
    model = UserPreference
    can_delete = False
    verbose_name = "Preferences"
    verbose_name_plural = "Preferences"


class AppleAuthProfileInline(admin.StackedInline):
    model = AppleAuthProfile
    can_delete = False
    verbose_name = "Apple Auth Profile"
    readonly_fields = (
        "apple_id",
        "email",
        "full_name",
        "real_user_status",
        "created_at",
        "updated_at",
    )
    extra = 0

    def has_add_permission(self, request, obj=None):
        return False


class GoogleAuthProfileInline(admin.StackedInline):
    model = GoogleAuthProfile
    can_delete = False
    verbose_name = "Google Auth Profile"
    readonly_fields = (
        "google_id",
        "email",
        "full_name",
        "picture_url",
        "created_at",
        "updated_at",
    )
    extra = 0

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(CustomUser)
class CustomUserAdmin(RestrictedHistoryAdmin, UserAdmin):
    """Enhanced admin interface for CustomUser"""

    inlines = [UserPreferenceInline, AppleAuthProfileInline, GoogleAuthProfileInline]

    history_list_display = [
        "username",
        "email",
        "phone_number",
        "user_type",
        "is_active",
    ]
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
    )
    list_filter = (
        "is_active",
        "is_staff",
        "is_superuser",
        "user_type",
        "allow_cms_login",
        "is_deleted",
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
                    "date_of_birth",
                    "login_by",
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

    def history_view(self, request, object_id, extra_context=None):
        extra_context = extra_context or {}
        try:
            user = CustomUser.all_objects.get(pk=object_id)
            if hasattr(user, "preference"):
                pref_records = list(
                    user.preference.history.all().order_by("-history_date")
                )
                for i, record in enumerate(pref_records):
                    if i + 1 < len(pref_records):
                        delta = record.diff_against(
                            pref_records[i + 1], foreign_keys_are_objs=True
                        )
                        record.history_delta_changes = delta.changes if delta else []
                    else:
                        record.history_delta_changes = []
                extra_context["preference_history"] = pref_records
            else:
                extra_context["preference_history"] = []
        except (CustomUser.DoesNotExist, AttributeError):
            extra_context["preference_history"] = []
        return super().history_view(request, object_id, extra_context)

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


@admin.register(AppVersionConfig)
class AppVersionConfigAdmin(admin.ModelAdmin):
    """Admin interface for app version configurations"""

    list_display = (
        "platform",
        "latest_version",
        "min_dismissable_version",
        "min_force_update_version",
        "is_active",
        "updated_at",
        "updated_by",
    )
    list_filter = ("platform", "is_active", "created_at", "updated_at")
    search_fields = ("platform", "latest_version")
    readonly_fields = ("created_at", "updated_at", "updated_by")
    ordering = ("platform",)

    fieldsets = (
        (
            "Platform",
            {
                "fields": ("platform", "is_active"),
            },
        ),
        (
            "Version Thresholds",
            {
                "fields": (
                    "latest_version",
                    "min_dismissable_version",
                    "min_force_update_version",
                ),
                "description": "Configure version thresholds for update prompts",
            },
        ),
        (
            "Metadata",
            {
                "fields": ("created_at", "updated_at", "updated_by"),
                "classes": ("collapse",),
            },
        ),
    )

    def save_model(self, request, obj, form, change):
        """Automatically set updated_by to current user"""
        obj.updated_by = request.user
        super().save_model(request, obj, form, change)
