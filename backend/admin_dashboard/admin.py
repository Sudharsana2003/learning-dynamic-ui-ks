from django.contrib import admin
from django.utils.html import format_html

from core.history_admin import RestrictedHistoryAdmin

from .models import CMSRole, UserCMSRole


@admin.register(CMSRole)
class CMSRoleAdmin(RestrictedHistoryAdmin):
    """
    Django Admin interface for CMS Roles
    Manage role definitions and their permissions
    """

    history_list_display = [
        "name",
        "can_create",
        "can_read",
        "can_update",
        "can_delete",
    ]
    list_display = [
        "name_badge",
        "description_short",
        "permissions_icons",
        "user_count",
        "created_at",
    ]
    list_filter = ["can_create", "can_read", "can_update", "can_delete", "created_at"]
    search_fields = ["name", "description"]
    readonly_fields = ["created_at", "updated_at", "user_count", "assigned_users"]

    fieldsets = (
        ("Role Information", {"fields": ("name", "description")}),
        (
            "Permissions (Auto-set based on role type)",
            {
                "fields": ("can_create", "can_read", "can_update", "can_delete"),
                "description": "These are automatically set based on the role name (Admin/Manager/Reader)",
            },
        ),
        (
            "Usage Statistics",
            {"fields": ("user_count", "assigned_users"), "classes": ("collapse",)},
        ),
        (
            "Timestamps",
            {"fields": ("created_at", "updated_at"), "classes": ("collapse",)},
        ),
    )

    def name_badge(self, obj):
        """Display role name with color-coded badge"""
        colors = {
            "super_admin": "#f39c12",  # Gold
            "content": "#3498db",  # Blue
            "user": "#1abc9c",  # Turquoise
            "revenue": "#2ecc71",  # Green
            "coin": "#e67e22",  # Orange
        }

        # Determine color based on role type
        color = "#95a5a6"  # Default gray
        for key, value in colors.items():
            if key in obj.name:
                color = value
                break

        return format_html(
            '<span style="background: {}; color: white; padding: 5px 10px; '
            'border-radius: 4px; font-weight: 600;">{}</span>',
            color,
            obj.get_name_display(),
        )

    name_badge.short_description = "Role"

    def description_short(self, obj):
        """Truncated description"""
        if obj.description:
            return (
                obj.description[:50] + "..."
                if len(obj.description) > 50
                else obj.description
            )
        return "-"

    description_short.short_description = "Description"

    def permissions_icons(self, obj):
        """Visual representation of permissions"""
        icons = []
        if obj.can_create:
            icons.append('<span title="Create" style="color: #2ecc71;">✚</span>')
        if obj.can_read:
            icons.append('<span title="Read" style="color: #3498db;">👁</span>')
        if obj.can_update:
            icons.append('<span title="Update" style="color: #f39c12;">✎</span>')
        if obj.can_delete:
            icons.append('<span title="Delete" style="color: #e74c3c;">🗑</span>')

        return (
            format_html(" ".join(icons))
            if icons
            else format_html('<span style="color: #95a5a6;">None</span>')
        )

    permissions_icons.short_description = "Permissions"

    def user_count(self, obj):
        """Number of users with this role"""
        count = obj.user_assignments.count()
        if count > 0:
            return format_html(
                '<span style="background: #ecf0f1; padding: 3px 8px; '
                'border-radius: 3px; font-weight: 600;">{} users</span>',
                count,
            )
        return format_html('<span style="color: #95a5a6;">0 users</span>')

    user_count.short_description = "Assigned Users"

    def assigned_users(self, obj):
        """List of users with this role (for detail view)"""
        users = obj.user_assignments.select_related("user").all()[:20]
        if not users:
            return "No users assigned"

        user_list = '<ul style="margin: 0; padding-left: 20px;">'
        for assignment in users:
            full_name = assignment.user.get_full_name() or assignment.user.email
            user_list += f"<li>{assignment.user.username} ({full_name})</li>"
        user_list += "</ul>"

        if obj.user_assignments.count() > 20:
            user_list += f"<p><em>... and {obj.user_assignments.count() - 20} more users</em></p>"

        return format_html(user_list)

    assigned_users.short_description = "Users with this role"


@admin.register(UserCMSRole)
class UserCMSRoleAdmin(admin.ModelAdmin):
    """
    Django Admin interface for User-Role Assignments
    Manage which users have which CMS roles
    """

    list_display = [
        "user_info",
        "role_badge",
        "assigned_at",
        "assigned_by_info",
        "actions_column",
    ]
    list_filter = ["role", "assigned_at"]
    search_fields = ["user__username", "user__email", "user__full_name", "role__name"]
    autocomplete_fields = ["user", "role", "assigned_by"]
    readonly_fields = ["assigned_at"]
    date_hierarchy = "assigned_at"

    fieldsets = (
        ("Role Assignment", {"fields": ("user", "role")}),
        (
            "Assignment Metadata",
            {
                "fields": ("assigned_by", "assigned_at"),
            },
        ),
    )

    def user_info(self, obj):
        """Display user with avatar/icon"""
        full_name = obj.user.get_full_name() or obj.user.username
        email = obj.user.email

        return format_html(
            '<div style="display: flex; align-items: center; gap: 8px;">'
            '<span style="background: #3498db; color: white; width: 32px; height: 32px; '
            "border-radius: 50%; display: flex; align-items: center; justify-content: center; "
            'font-weight: 600;">{}</span>'
            '<div><strong>{}</strong><br><small style="color: #7f8c8d;">{}</small></div>'
            "</div>",
            full_name[0].upper(),
            full_name,
            email,
        )

    user_info.short_description = "User"

    def role_badge(self, obj):
        """Display role with color-coded badge"""
        colors = {
            "super_admin": "#f39c12",
            "content": "#3498db",
            "user": "#1abc9c",
            "revenue": "#2ecc71",
            "coin": "#e67e22",
        }

        color = "#95a5a6"
        for key, value in colors.items():
            if key in obj.role.name:
                color = value
                break

        return format_html(
            '<span style="background: {}; color: white; padding: 5px 10px; '
            'border-radius: 4px; font-weight: 600;">{}</span>',
            color,
            obj.role.get_name_display(),
        )

    role_badge.short_description = "Role"

    def assigned_by_info(self, obj):
        """Display who assigned the role"""
        if obj.assigned_by:
            return format_html(
                '<span title="{}">{}</span>',
                obj.assigned_by.email,
                obj.assigned_by.get_full_name() or obj.assigned_by.username,
            )
        return format_html('<span style="color: #95a5a6;">System</span>')

    assigned_by_info.short_description = "Assigned By"

    def actions_column(self, obj):
        """Quick action links"""
        from django.urls import reverse

        user_url = reverse(
            "admin:user_management_customuser_change", args=[obj.user.id]
        )

        return format_html(
            '<a href="{}" style="color: #3498db; text-decoration: none;" title="Edit user">👤 View User</a>',
            user_url,
        )

    actions_column.short_description = "Actions"

    def get_queryset(self, request):
        """Optimize queries"""
        qs = super().get_queryset(request)
        return qs.select_related("user", "role", "assigned_by")


# Add filter for users with multiple roles
class MultiRoleListFilter(admin.SimpleListFilter):
    title = "role count"
    parameter_name = "role_count"

    def lookups(self, request, model_admin):
        return (
            ("single", "Single role"),
            ("multiple", "Multiple roles"),
        )

    def queryset(self, request, queryset):
        from django.db.models import Count

        if self.value() == "single":
            # Users with exactly one role
            user_ids = (
                queryset.values("user")
                .annotate(role_count=Count("role"))
                .filter(role_count=1)
                .values_list("user", flat=True)
            )
            return queryset.filter(user__in=user_ids)

        elif self.value() == "multiple":
            # Users with more than one role
            user_ids = (
                queryset.values("user")
                .annotate(role_count=Count("role"))
                .filter(role_count__gt=1)
                .values_list("user", flat=True)
            )
            return queryset.filter(user__in=user_ids)


# Add the custom filter to UserCMSRoleAdmin
UserCMSRoleAdmin.list_filter = list(UserCMSRoleAdmin.list_filter) + [
    MultiRoleListFilter
]
