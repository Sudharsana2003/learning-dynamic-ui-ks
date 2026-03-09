"""
Restricted SimpleHistoryAdmin that limits history access to Admin-level roles.

History view (viewing past versions and comparing changes) is available to
any staff user with admin-level access. Reverting to a previous version
is restricted to superusers only, and the revert itself creates a new
history entry for auditability.
"""

from simple_history.admin import SimpleHistoryAdmin

from django.contrib import messages
from django.core.exceptions import PermissionDenied


class RestrictedHistoryAdmin(SimpleHistoryAdmin):
    """
    SimpleHistoryAdmin subclass that restricts history access:
    - History list + diff comparison: superusers and users with admin-level CMS roles
    - Revert action: superusers only

    Uses a custom template (templates/simple_history/object_history.html)
    that displays field-level changes inline with old -> new styling.
    """

    object_history_template = "simple_history/object_history.html"

    def _has_admin_role(self, user):
        """Check if user has an admin-level CMS role (any *_admin or super_admin)."""
        if user.is_superuser:
            return True
        if not hasattr(user, "cms_roles"):
            return False
        return user.cms_roles.filter(role__name__contains="admin").exists()

    def history_view(self, request, object_id, extra_context=None):
        """Only allow users with admin-level roles to view history."""
        if not self._has_admin_role(request.user):
            raise PermissionDenied(
                "You need an Admin-level role to view change history."
            )
        return super().history_view(request, object_id, extra_context)

    def history_form_view(self, request, object_id, version_id, extra_context=None):
        """
        Only allow superusers to revert (POST). Admin roles can view the
        detail/diff page (GET) but cannot submit the revert form.
        """
        if not self._has_admin_role(request.user):
            raise PermissionDenied(
                "You need an Admin-level role to view change history."
            )

        if request.method == "POST" and not request.user.is_superuser:
            messages.error(
                request,
                "Only superusers can revert to a previous version.",
            )
            raise PermissionDenied("Only superusers can revert to a previous version.")

        return super().history_form_view(request, object_id, version_id, extra_context)
