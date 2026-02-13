"""
Permission decorators and utilities for CMS access control
"""

from functools import wraps

from .models import CMSRole


def check_cms_access(user):
    """Check if user has CMS access enabled"""
    if not user.is_authenticated:
        return False

    # Superusers always have access
    if user.is_superuser:
        return True

    # Check if user has allow_cms_login permission
    return getattr(user, "allow_cms_login", False)


def _get_cached_user_roles(user):
    """
    Get cached user CMS roles to avoid repeated database queries.
    Caches roles on the user object for the duration of the request.

    Returns:
        List of UserCMSRole objects with prefetched role data
    """
    if not hasattr(user, "_cached_cms_roles"):
        user._cached_cms_roles = list(user.cms_roles.select_related("role").all())
    return user._cached_cms_roles


def check_role_permission(user, module, permission_type):
    """
    Check if user has specific permission for a module

    Args:
        user: User instance
        module: str - 'content', 'user', 'coin', 'revenue', 'support'
        permission_type: str - 'create', 'read', 'update', 'delete'

    Returns:
        bool: True if user has permission
    """
    if not user.is_authenticated:
        return False

    # Superusers always have full access
    if user.is_superuser:
        return True

    # Get cached roles (single query per request)
    user_roles = _get_cached_user_roles(user)

    # Check for Super Admin role
    if any(ur.role.name == CMSRole.SUPER_ADMIN for ur in user_roles):
        return True

    # Check if any role for this module has the required permission
    for user_role in user_roles:
        role = user_role.role
        # Check if role applies to this module
        if module.lower() not in role.name.lower():
            continue

        if permission_type == "create" and role.can_create:
            return True
        elif permission_type == "read" and role.can_read:
            return True
        elif permission_type == "update" and role.can_update:
            return True
        elif permission_type == "delete" and role.can_delete:
            return True

    return False


def requires_cms_access(view_func):
    """Decorator to require CMS access for a view"""

    @wraps(view_func)
    def wrapper(request, *args, **kwargs):
        if not check_cms_access(request.user):
            from django.shortcuts import render

            context = {
                "required_permission": "CMS Access - You need to be granted CMS login permission"
            }
            return render(request, "admin_dashboard/403.html", context, status=403)
        return view_func(request, *args, **kwargs)

    return wrapper


def requires_permission(module, permission_type):
    """
    Decorator to require specific permission for a view

    Usage:
        @requires_permission('content', 'create')
        def create_show_view(request):
            ...
    """

    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            from django.shortcuts import render

            # First check CMS access
            if not check_cms_access(request.user):
                context = {
                    "required_permission": "CMS Access - You need to be granted CMS login permission"
                }
                return render(request, "admin_dashboard/403.html", context, status=403)

            # Then check specific permission
            if not check_role_permission(request.user, module, permission_type):
                permission_names = {
                    "create": "Create",
                    "read": "Read",
                    "update": "Update",
                    "delete": "Delete",
                }
                perm_name = permission_names.get(
                    permission_type, permission_type
                ).title()
                context = {
                    "required_permission": f"{perm_name} permission for {module.title()} module"
                }
                return render(request, "admin_dashboard/403.html", context, status=403)

            return view_func(request, *args, **kwargs)

        return wrapper

    return decorator


def requires_content_permission(permission_type):
    """Shortcut for content module permissions"""
    return requires_permission("content", permission_type)


def requires_user_permission(permission_type):
    """Shortcut for user module permissions"""
    return requires_permission("user", permission_type)


def requires_coin_permission(permission_type):
    """Shortcut for coin module permissions"""
    return requires_permission("coin", permission_type)


def requires_revenue_permission(permission_type):
    """Shortcut for revenue module permissions"""
    return requires_permission("revenue", permission_type)


def requires_support_permission(permission_type):
    """Shortcut for support module permissions"""
    return requires_permission("support", permission_type)


# Template context processor for permissions
def user_permissions(request):
    """
    Add user permissions to template context with optimized access matrix.
    Caches user roles to avoid repeated database queries.

    Usage in templates:
    - {% if user_permissions.content.can_create %}
    - {% if is_super_admin %}
    - {% if user_roles %}
    - {{ user_role }} (display name badge)
    """
    if not request.user.is_authenticated:
        return {}

    # Import here to avoid circular dependency
    from .views import get_user_role

    # OPTIMIZATION: Use shared cache with decorator functions
    user_cms_roles = _get_cached_user_roles(request.user)

    # Check if user is Super Admin
    is_super_admin = request.user.is_superuser or any(
        role.role.name == CMSRole.SUPER_ADMIN for role in user_cms_roles
    )

    # Get role names for context
    user_role_names = [role.role.name for role in user_cms_roles]

    # Get display-friendly role name for UI badge
    user_role_display = get_user_role(request.user)

    # Super Admin has all permissions across all modules
    if is_super_admin:
        return {
            "is_super_admin": True,
            "user_roles": user_role_names,
            "user_role": user_role_display,
            "user_permissions": {
                "content": {
                    "can_create": True,
                    "can_read": True,
                    "can_update": True,
                    "can_delete": True,
                },
                "user": {
                    "can_create": True,
                    "can_read": True,
                    "can_update": True,
                    "can_delete": True,
                },
                "coin": {
                    "can_create": True,
                    "can_read": True,
                    "can_update": True,
                    "can_delete": True,
                },
                "revenue": {
                    "can_create": True,
                    "can_read": True,
                    "can_update": True,
                    "can_delete": True,
                },
                "support": {
                    "can_create": True,
                    "can_read": True,
                    "can_update": True,
                    "can_delete": True,
                },
            },
        }

    # OPTIMIZATION: Build permissions from prefetched roles (no additional queries)
    def check_permission_from_roles(module, permission_type):
        """Check permission using already-fetched roles"""
        for user_role in user_cms_roles:
            role = user_role.role
            if module.lower() not in role.name.lower():
                continue

            if permission_type == "create" and role.can_create:
                return True
            elif permission_type == "read" and role.can_read:
                return True
            elif permission_type == "update" and role.can_update:
                return True
            elif permission_type == "delete" and role.can_delete:
                return True
        return False

    # Build access matrix for non-super-admin users (using cached roles)
    return {
        "is_super_admin": False,
        "user_roles": user_role_names,
        "user_role": user_role_display,
        "user_permissions": {
            "content": {
                "can_create": check_permission_from_roles("content", "create"),
                "can_read": check_permission_from_roles("content", "read"),
                "can_update": check_permission_from_roles("content", "update"),
                "can_delete": check_permission_from_roles("content", "delete"),
            },
            "user": {
                "can_create": check_permission_from_roles("user", "create"),
                "can_read": check_permission_from_roles("user", "read"),
                "can_update": check_permission_from_roles("user", "update"),
                "can_delete": check_permission_from_roles("user", "delete"),
            },
            "coin": {
                "can_create": check_permission_from_roles("coin", "create"),
                "can_read": check_permission_from_roles("coin", "read"),
                "can_update": check_permission_from_roles("coin", "update"),
                "can_delete": check_permission_from_roles("coin", "delete"),
            },
            "revenue": {
                "can_create": check_permission_from_roles("revenue", "create"),
                "can_read": check_permission_from_roles("revenue", "read"),
                "can_update": check_permission_from_roles("revenue", "update"),
                "can_delete": check_permission_from_roles("revenue", "delete"),
            },
            "support": {
                "can_create": check_permission_from_roles("support", "create"),
                "can_read": check_permission_from_roles("support", "read"),
                "can_update": check_permission_from_roles("support", "update"),
                "can_delete": check_permission_from_roles("support", "delete"),
            },
        },
    }


# ============================================================================
# GRANULAR ROLE-SPECIFIC DECORATORS
# ============================================================================


def has_role(user, role_name):
    """
    Helper: Check if user has a specific role.
    Super Admin always returns True (has all roles).
    """
    if not user.is_authenticated:
        return False

    # Superusers have all roles
    if user.is_superuser:
        return True

    # Get cached roles (single query per request)
    user_roles = _get_cached_user_roles(user)

    # Check for Super Admin or specific role
    for user_role in user_roles:
        if user_role.role.name == CMSRole.SUPER_ADMIN:
            return True
        if user_role.role.name == role_name:
            return True

    return False


def has_any_role(user, role_names):
    """
    Helper: Check if user has any of the specified roles.
    Super Admin always returns True (has all roles).
    """
    if not user.is_authenticated:
        return False

    # Superusers have all roles
    if user.is_superuser:
        return True

    # Get cached roles (single query per request)
    user_roles = _get_cached_user_roles(user)

    # Check for Super Admin or any of the specified roles
    role_names_set = set(role_names)
    for user_role in user_roles:
        if user_role.role.name == CMSRole.SUPER_ADMIN:
            return True
        if user_role.role.name in role_names_set:
            return True

    return False


def requires_role(role_name, role_display_name=None):
    """
    Decorator to require a specific CMS role.

    Usage:
        @requires_role('super_admin')
        def admin_only_view(request):
            ...
    """

    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            from django.shortcuts import render

            if not check_cms_access(request.user):
                context = {
                    "required_permission": "CMS Access - You need to be granted CMS login permission"
                }
                return render(request, "admin_dashboard/403.html", context, status=403)

            if not has_role(request.user, role_name):
                display_name = role_display_name or role_name.replace("_", " ").title()
                context = {"required_permission": f"{display_name} role required"}
                return render(request, "admin_dashboard/403.html", context, status=403)

            return view_func(request, *args, **kwargs)

        return wrapper

    return decorator


def requires_any_role(role_names, role_group_name=None):
    """
    Decorator to require any one of multiple roles.

    Usage:
        @requires_any_role(['super_admin', 'content_admin', 'content_manager'])
        def content_management_view(request):
            ...
    """

    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            from django.shortcuts import render

            if not check_cms_access(request.user):
                context = {
                    "required_permission": "CMS Access - You need to be granted CMS login permission"
                }
                return render(request, "admin_dashboard/403.html", context, status=403)

            if not has_any_role(request.user, role_names):
                if role_group_name:
                    context = {
                        "required_permission": f"{role_group_name} - One of the required roles"
                    }
                else:
                    role_list = ", ".join(
                        [r.replace("_", " ").title() for r in role_names]
                    )
                    context = {
                        "required_permission": f"One of these roles required: {role_list}"
                    }
                return render(request, "admin_dashboard/403.html", context, status=403)

            return view_func(request, *args, **kwargs)

        return wrapper

    return decorator


# ----------------------------------------------------------------------------
# SUPER ADMIN DECORATORS
# ----------------------------------------------------------------------------


def requires_super_admin(view_func):
    """
    Decorator to require Super Admin role.
    Super Admin has full access to all CMS features.

    Usage:
        @requires_super_admin
        def critical_admin_view(request):
            ...
    """
    return requires_role("super_admin", "Super Admin (Full Access)")(view_func)


# ----------------------------------------------------------------------------
# CONTENT MODULE DECORATORS
# ----------------------------------------------------------------------------


def requires_content_admin(view_func):
    """
    Decorator to require Content Admin role.
    Content Admin has full CRUD access to content management.

    Usage:
        @requires_content_admin
        def manage_all_content(request):
            ...
    """
    return requires_role("content_admin", "Content Admin (Full CRUD)")(view_func)


def requires_content_manager(view_func):
    """
    Decorator to require Content Manager role or higher.
    Content Manager has Create and Read access (no Update/Delete).

    Usage:
        @requires_content_manager
        def create_content(request):
            ...
    """
    return requires_any_role(
        ["super_admin", "content_admin", "content_manager"], "Content Manager or higher"
    )(view_func)


def requires_content_reader(view_func):
    """
    Decorator to require Content Reader role or higher.
    Content Reader has Read-only access to content.

    Usage:
        @requires_content_reader
        def view_content(request):
            ...
    """
    return requires_any_role(
        ["super_admin", "content_admin", "content_manager", "content_reader"],
        "Content Reader or higher",
    )(view_func)


# ----------------------------------------------------------------------------
# USER MODULE DECORATORS
# ----------------------------------------------------------------------------


def requires_user_admin(view_func):
    """
    Decorator to require User Admin role.
    User Admin has full CRUD access to user management.

    Usage:
        @requires_user_admin
        def manage_all_users(request):
            ...
    """
    return requires_role("user_admin", "User Admin (Full CRUD)")(view_func)


def requires_user_manager(view_func):
    """
    Decorator to require User Manager role or higher.
    User Manager has Create and Read access (no Update/Delete).

    Usage:
        @requires_user_manager
        def create_user(request):
            ...
    """
    return requires_any_role(
        ["super_admin", "user_admin", "user_manager"], "User Manager or higher"
    )(view_func)


def requires_user_reader(view_func):
    """
    Decorator to require User Reader role or higher.
    User Reader has Read-only access to user information.

    Usage:
        @requires_user_reader
        def view_users(request):
            ...
    """
    return requires_any_role(
        ["super_admin", "user_admin", "user_manager", "user_reader"],
        "User Reader or higher",
    )(view_func)


# ----------------------------------------------------------------------------
# COIN MODULE DECORATORS
# ----------------------------------------------------------------------------


def requires_coin_admin(view_func):
    """
    Decorator to require Coin Admin role.
    Coin Admin has full CRUD access to coin package management.

    Usage:
        @requires_coin_admin
        def manage_coin_packages(request):
            ...
    """
    return requires_role("coin_admin", "Coin Admin (Full CRUD)")(view_func)


def requires_coin_manager(view_func):
    """
    Decorator to require Coin Manager role or higher.
    Coin Manager has Create and Read access (no Update/Delete).

    Usage:
        @requires_coin_manager
        def create_coin_package(request):
            ...
    """
    return requires_any_role(
        ["super_admin", "coin_admin", "coin_manager"], "Coin Manager or higher"
    )(view_func)


def requires_coin_reader(view_func):
    """
    Decorator to require Coin Reader role or higher.
    Coin Reader has Read-only access to coin packages.

    Usage:
        @requires_coin_reader
        def view_coin_packages(request):
            ...
    """
    return requires_any_role(
        ["super_admin", "coin_admin", "coin_manager", "coin_reader"],
        "Coin Reader or higher",
    )(view_func)


# ----------------------------------------------------------------------------
# REVENUE MODULE DECORATORS
# ----------------------------------------------------------------------------


def requires_revenue_admin(view_func):
    """
    Decorator to require Revenue Admin role.
    Revenue Admin has full CRUD access to revenue and analytics.

    Usage:
        @requires_revenue_admin
        def manage_revenue_settings(request):
            ...
    """
    return requires_role("revenue_admin", "Revenue Admin (Full CRUD)")(view_func)


def requires_revenue_manager(view_func):
    """
    Decorator to require Revenue Manager role or higher.
    Revenue Manager has Create and Read access (no Update/Delete).

    Usage:
        @requires_revenue_manager
        def export_revenue_report(request):
            ...
    """
    return requires_any_role(
        ["super_admin", "revenue_admin", "revenue_manager"], "Revenue Manager or higher"
    )(view_func)


def requires_revenue_reader(view_func):
    """
    Decorator to require Revenue Reader role or higher.
    Revenue Reader has Read-only access to revenue and analytics.

    Usage:
        @requires_revenue_reader
        def view_revenue_dashboard(request):
            ...
    """
    return requires_any_role(
        ["super_admin", "revenue_admin", "revenue_manager", "revenue_reader"],
        "Revenue Reader or higher",
    )(view_func)


# ----------------------------------------------------------------------------
# SUPPORT MODULE DECORATORS
# ----------------------------------------------------------------------------


def requires_support_admin(view_func):
    """
    Decorator to require Support Admin role.
    Support Admin has full CRUD access to support ticket management.

    Usage:
        @requires_support_admin
        def manage_all_tickets(request):
            ...
    """
    return requires_role("support_admin", "Support Admin (Full CRUD)")(view_func)


def requires_support_manager(view_func):
    """
    Decorator to require Support Manager role or higher.
    Support Manager has Create and Read access (no Update/Delete).

    Usage:
        @requires_support_manager
        def create_ticket_reply(request):
            ...
    """
    return requires_any_role(
        ["super_admin", "support_admin", "support_manager"], "Support Manager or higher"
    )(view_func)


def requires_support_reader(view_func):
    """
    Decorator to require Support Reader role or higher.
    Support Reader has Read-only access to support tickets.

    Usage:
        @requires_support_reader
        def view_tickets(request):
            ...
    """
    return requires_any_role(
        ["super_admin", "support_admin", "support_manager", "support_reader"],
        "Support Reader or higher",
    )(view_func)


# ============================================================================
# CONVENIENCE DECORATORS FOR COMMON PATTERNS
# ============================================================================


def requires_admin_role(view_func):
    """
    Decorator to require any Admin-level role (Super Admin or any module Admin).
    Useful for views that need any administrative privileges.

    Usage:
        @requires_admin_role
        def admin_dashboard(request):
            ...
    """
    return requires_any_role(
        [
            "super_admin",
            "content_admin",
            "user_admin",
            "coin_admin",
            "revenue_admin",
            "support_admin",
        ],
        "Admin Role (Any Module Admin or Super Admin)",
    )(view_func)


def requires_manager_role(view_func):
    """
    Decorator to require any Manager-level role or higher.
    Useful for views that need management-level access to any module.

    Usage:
        @requires_manager_role
        def management_dashboard(request):
            ...
    """
    return requires_any_role(
        [
            "super_admin",
            "content_admin",
            "content_manager",
            "user_admin",
            "user_manager",
            "coin_admin",
            "coin_manager",
            "revenue_admin",
            "revenue_manager",
            "support_admin",
            "support_manager",
        ],
        "Manager Role or higher (Any Module)",
    )(view_func)


def requires_any_cms_role(view_func):
    """
    Decorator to require any CMS role.
    Useful for general CMS pages accessible to all CMS users.

    Usage:
        @requires_any_cms_role
        def general_cms_dashboard(request):
            ...
    """
    return requires_cms_access(view_func)
