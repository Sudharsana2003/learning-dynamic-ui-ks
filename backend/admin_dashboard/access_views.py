"""
Views for CMS Access Management.

Provides comprehensive interface for managing user CMS access and role assignments.
Accessible to users with User Reader role or higher.
"""

import json

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.paginator import Paginator
from django.db.models import Prefetch, Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_http_methods

from user_management.models import CustomUser

from .models import CMSRole, UserCMSRole
from .permissions import (
    requires_user_admin,
    requires_user_manager,
    requires_user_reader,
)


@login_required
@requires_user_reader
def access_management(request):
    """
    Comprehensive CMS access management page with matrix view.
    User Readers can view all information but cannot perform any actions.
    User Managers can view and add CMS users but cannot toggle or update roles.
    User Admins and Super Admins can do everything.
    """
    # Check if user is read-only (user_reader without manager/admin permissions)
    is_read_only = not (
        request.user.is_superuser
        or request.user.cms_roles.filter(
            role__name__in=["super_admin", "user_admin", "user_manager"]
        ).exists()
    )

    # Get filter parameters
    search_query = request.GET.get("search", "")
    access_filter = request.GET.get("access", "enabled")  # Default to CMS enabled users
    category_filter = request.GET.get("category", "all")

    # Base queryset - CMS type users OR Django superusers (superusers always have access)
    users = (
        CustomUser.objects.filter(Q(user_type="cms_user") | Q(is_superuser=True))
        .prefetch_related(
            Prefetch("cms_roles", queryset=UserCMSRole.objects.select_related("role"))
        )
        .order_by("-date_joined")
    )

    # Apply CMS access filter (enabled/disabled within CMS users)
    # Superusers are always considered "enabled" regardless of allow_cms_login flag
    if access_filter == "enabled":
        users = users.filter(Q(allow_cms_login=True) | Q(is_superuser=True))
    elif access_filter == "disabled":
        users = users.filter(allow_cms_login=False, is_superuser=False)

    # Apply search filter
    if search_query:
        users = users.filter(
            Q(email__icontains=search_query)
            | Q(first_name__icontains=search_query)
            | Q(last_name__icontains=search_query)
            | Q(phone_number__icontains=search_query)
            | Q(username__icontains=search_query)
        )

    # Apply category filter
    if category_filter != "all":
        if category_filter == "super_admin":
            users = users.filter(cms_roles__role__name="super_admin")
        else:
            # Filter by role name starting with category (e.g., 'content_')
            users = users.filter(cms_roles__role__name__startswith=category_filter)

    users = users.distinct()

    # Add role flags for each user
    for user in users:
        user.has_role = {}

        # Django superuser is treated as Super Admin
        if user.is_superuser:
            user.has_role["super_admin"] = True

        for user_cms_role in user.cms_roles.all():
            role_name = user_cms_role.role.name
            user.has_role[role_name] = True

            # Also add is_super_admin flag
            if role_name == "super_admin":
                user.has_role["super_admin"] = True

    # Pagination
    paginator = Paginator(users, 20)
    page_number = request.GET.get("page")
    page_obj = paginator.get_page(page_number)

    # Get statistics - CMS type users + superusers
    total_cms_users = (
        CustomUser.objects.filter(Q(user_type="cms_user") | Q(is_superuser=True))
        .distinct()
        .count()
    )
    # Superusers are always considered enabled
    enabled_cms_users = (
        CustomUser.objects.filter(
            Q(user_type="cms_user", allow_cms_login=True) | Q(is_superuser=True)
        )
        .distinct()
        .count()
    )
    disabled_cms_users = CustomUser.objects.filter(
        user_type="cms_user", allow_cms_login=False, is_superuser=False
    ).count()
    # Count Django superusers and CMS super_admin role holders
    super_admins_count = (
        CustomUser.objects.filter(
            Q(is_superuser=True) | Q(cms_roles__role__name="super_admin")
        )
        .distinct()
        .count()
    )
    admin_count = (
        CustomUser.objects.filter(
            Q(cms_roles__role__name__endswith="_admin")
            & (Q(allow_cms_login=True) | Q(is_superuser=True))
        )
        .exclude(cms_roles__role__name="super_admin")
        .distinct()
        .count()
    )
    active_users_count = (
        CustomUser.objects.filter(
            Q(user_type="cms_user", allow_cms_login=True, is_active=True)
            | Q(is_superuser=True, is_active=True)
        )
        .distinct()
        .count()
    )

    context = {
        "users": page_obj,
        "page_obj": page_obj,
        "search_query": search_query,
        "access_filter": access_filter,
        "category_filter": category_filter,
        "total_cms_users": total_cms_users,
        "enabled_cms_users": enabled_cms_users,
        "disabled_cms_users": disabled_cms_users,
        "super_admins_count": super_admins_count,
        "admin_count": admin_count,
        "active_users_count": active_users_count,
        "is_read_only": is_read_only,
    }

    return render(request, "admin_dashboard/access_management.html", context)


@login_required
@requires_user_admin
@require_http_methods(["POST"])
def toggle_cms_access(request):
    """
    Toggle CMS access for a user.
    Requires User Admin role or higher (User Managers cannot toggle).
    """
    try:
        data = json.loads(request.body)
        user_id = data.get("user_id")
        enabled = data.get("enabled")

        user = get_object_or_404(CustomUser, id=user_id)

        # Permission check handled by @requires_user_admin decorator
        # No need for manual role checking - decorator already validates

        user.allow_cms_login = enabled
        user.save()

        # If disabling, remove all roles
        if not enabled:
            UserCMSRole.objects.filter(user=user).delete()

        return JsonResponse(
            {
                "success": True,
                "message": f'CMS access {"enabled" if enabled else "disabled"} for {user.email}',
            }
        )

    except Exception as e:
        return JsonResponse({"success": False, "message": str(e)})


@login_required
@requires_user_admin
@require_http_methods(["POST"])
def assign_role(request):
    """
    Assign a role to a user in a specific category.
    Requires User Admin role or higher (User Managers cannot assign roles).
    """
    try:
        data = json.loads(request.body)
        user_id = data.get("user_id")
        category = data.get("category")
        role_name = data.get("role")

        user = get_object_or_404(CustomUser, id=user_id)

        # Permission check handled by @requires_user_manager decorator
        # No need for manual role checking - decorator already validates

        # Remove existing roles in this category
        UserCMSRole.objects.filter(
            user=user, role__name__startswith=f"{category}_"
        ).delete()

        # If a new role is specified, add it
        if role_name:
            role = get_object_or_404(CMSRole, name=role_name)
            UserCMSRole.objects.create(user=user, role=role)

        return JsonResponse(
            {"success": True, "message": f"Role updated for {user.email}"}
        )

    except Exception as e:
        return JsonResponse({"success": False, "message": str(e)})


@login_required
@requires_user_admin
@require_http_methods(["POST"])
def remove_cms_access(request):
    """
    Remove all CMS access and roles for a user.
    Requires User Admin role or higher.
    """
    try:
        data = json.loads(request.body)
        user_id = data.get("user_id")

        user = get_object_or_404(CustomUser, id=user_id)

        # Permission check handled by @requires_user_admin decorator
        # No need for manual role checking - decorator already validates

        # Cannot remove Django superuser or super admin's access
        if (
            user.is_superuser
            or user.cms_roles.filter(role__name="super_admin").exists()
        ):
            return JsonResponse(
                {"success": False, "message": "Cannot remove access from Super Admin"}
            )

        user.allow_cms_login = False
        user.save()
        UserCMSRole.objects.filter(user=user).delete()

        return JsonResponse(
            {"success": True, "message": f"CMS access removed for {user.email}"}
        )

    except Exception as e:
        return JsonResponse({"success": False, "message": str(e)})


@login_required
@requires_user_reader
def search_non_cms_users(request):
    """
    Search for app users who can be converted to CMS users.
    Requires User Reader role or higher.
    """
    query = request.GET.get("q", "")

    if len(query) < 2:
        return JsonResponse({"users": []})

    # Only search app_user type (never been CMS users)
    users = CustomUser.objects.filter(
        Q(email__icontains=query)
        | Q(phone_number__icontains=query)
        | Q(first_name__icontains=query)
        | Q(last_name__icontains=query)
    ).filter(user_type="app_user")[:10]

    results = []
    for user in users:
        results.append(
            {
                "id": user.id,
                "name": user.full_name or user.username,
                "email": user.email,
                "phone_number": user.phone_number or "N/A",
            }
        )

    return JsonResponse({"users": results})


@login_required
@requires_user_manager
@require_http_methods(["POST"])
def add_user_to_cms(request):
    """
    Convert an app user to CMS user and grant access.
    Requires User Manager role or higher.
    """
    try:
        data = json.loads(request.body)
        user_id = data.get("user_id")

        user = get_object_or_404(CustomUser, id=user_id)

        # Permission check handled by @requires_user_manager decorator
        # No need for manual role checking - decorator already validates

        # Convert to CMS user type and enable access
        user.user_type = "cms_user"
        user.allow_cms_login = True
        user.save()

        return JsonResponse(
            {
                "success": True,
                "message": f"{user.email} has been added to CMS. Assign roles now.",
            }
        )

    except Exception as e:
        return JsonResponse({"success": False, "message": str(e)})


@login_required
@requires_user_manager
@require_http_methods(["POST"])
def create_cms_user(request):
    """
    Create new CMS user directly with email and password.
    Optionally assign roles during creation.
    Requires User Manager role or higher.
    """
    # Permission check handled by @requires_user_manager decorator

    try:
        data = json.loads(request.body)
        email = data.get("email", "").strip()
        password = data.get("password", "").strip()
        roles = data.get("roles", [])  # List of role names from dropdowns

        # Validation
        if not email:
            return JsonResponse({"success": False, "message": "Email is required"})

        # Validate email format
        if "@" not in email or "." not in email.split("@")[-1]:
            return JsonResponse(
                {"success": False, "message": "Please enter a valid email address"}
            )

        if not password:
            return JsonResponse({"success": False, "message": "Password is required"})

        if len(password) < 8:
            return JsonResponse(
                {
                    "success": False,
                    "message": "Password must be at least 8 characters long",
                }
            )

        # Check if email already exists
        if CustomUser.objects.filter(email=email).exists():
            return JsonResponse(
                {"success": False, "message": "A user with this email already exists"}
            )

        # Generate username from email (before @ symbol)
        username = email.split("@")[0]
        base_username = username

        # Ensure unique username
        counter = 1
        while CustomUser.objects.filter(username=username).exists():
            username = f"{base_username}{counter}"
            counter += 1

        # Create new CMS user
        user = CustomUser.objects.create_user(
            username=username,
            email=email,
            password=password,
            user_type="cms_user",  # Mark as CMS user type
            allow_cms_login=True,
            is_active=True,
        )

        # Assign roles if provided
        roles_assigned = 0
        if roles and isinstance(roles, list):
            for role_name in roles:
                if role_name:  # Skip empty strings
                    try:
                        cms_role = CMSRole.objects.get(name=role_name)
                        UserCMSRole.objects.create(
                            user=user, role=cms_role, assigned_by=request.user
                        )
                        roles_assigned += 1
                    except CMSRole.DoesNotExist:
                        pass  # Skip invalid role names
                    except Exception:
                        pass  # Skip errors, user is already created

        message = f"CMS user {email} created successfully"
        if roles_assigned > 0:
            message += f" with {roles_assigned} role(s)"
        message += "."

        return JsonResponse(
            {"success": True, "message": message, "user_id": user.id, "redirect": True}
        )

    except Exception as e:
        return JsonResponse(
            {"success": False, "message": f"Failed to create user: {str(e)}"}
        )


@login_required
@requires_user_manager
def cms_user_detail(request, user_id):
    """
    Detailed view of a CMS user with roles and permissions.
    Requires User Manager role or higher.
    """
    user = get_object_or_404(CustomUser, id=user_id)

    # Get user's CMS roles
    user_roles = UserCMSRole.objects.filter(user=user).select_related("role")

    # Build role information
    roles_by_category = {
        "super_admin": [],
        "content": [],
        "user": [],
        "coin": [],
        "revenue": [],
    }

    for user_role in user_roles:
        role_name = user_role.role.name
        role_info = {
            "name": role_name,
            "display_name": user_role.role.get_name_display(),
            "description": user_role.role.description,
            "assigned_at": user_role.assigned_at,
        }

        if role_name == "super_admin":
            roles_by_category["super_admin"].append(role_info)
        elif role_name.startswith("content_"):
            roles_by_category["content"].append(role_info)
        elif role_name.startswith("user_"):
            roles_by_category["user"].append(role_info)
        elif role_name.startswith("coin_"):
            roles_by_category["coin"].append(role_info)
        elif role_name.startswith("revenue_"):
            roles_by_category["revenue"].append(role_info)

    # Check if user is Django superuser
    is_django_superuser = user.is_superuser

    context = {
        "cms_user": user,
        "roles_by_category": roles_by_category,
        "is_django_superuser": is_django_superuser,
        "total_roles": user_roles.count(),
    }

    return render(request, "admin_dashboard/cms_user_detail.html", context)


@login_required
@requires_user_admin
def cms_user_edit(request, user_id):
    """
    Edit CMS user details (email, password, active status).
    Requires User Admin role or higher.
    """
    from admin_dashboard.validators import FormValidator

    user = get_object_or_404(CustomUser, id=user_id)

    if request.method == "POST":
        # Validate using serializer-style validator
        validator = FormValidator(request.POST, instance=user)
        validator.required("email", "Email")
        validator.email("email", "Email")
        validator.boolean("is_active")

        # Check email uniqueness (excluding current user)
        email = request.POST.get("email", "").strip()
        if email and email != user.email:
            if CustomUser.objects.filter(email=email).exclude(id=user.id).exists():
                validator.add_error("email", "Email already exists for another user.")

        # Validate password if provided (optional field)
        new_password = request.POST.get("new_password", "").strip()
        if new_password:
            validator.password("new_password", min_length=8)

        if not validator.is_valid():
            validator.render_errors(request)
            return render(
                request, "admin_dashboard/cms_user_edit.html", {"cms_user": user}
            )

        # Track which fields are modified (PATCH-style updates)
        update_fields = ["is_active"]

        try:
            # Update email if changed
            validated_email = validator.cleaned_data["email"]
            if validated_email != user.email:
                user.email = validated_email
                update_fields.append("email")

            # Update password if provided
            if new_password:
                user.set_password(new_password)
                update_fields.append("password")

            # Update active status
            user.is_active = validator.cleaned_data["is_active"]

            user.save(update_fields=update_fields)

            messages.success(request, f"CMS user {user.email} updated successfully.")

            # Handle Save & Continue vs Save & Exit
            if "save_continue" in request.POST:
                return redirect("admin_dashboard:cms_user_edit", user_id=user.id)
            return redirect("admin_dashboard:cms_user_detail", user_id=user.id)

        except Exception as e:
            messages.error(request, f"Failed to update user: {str(e)}")
            return redirect("admin_dashboard:cms_user_edit", user_id=user.id)

    context = {
        "cms_user": user,
    }

    return render(request, "admin_dashboard/cms_user_edit.html", context)


@login_required
@requires_user_admin
@require_http_methods(["POST"])
def cms_user_delete(request, user_id):
    """
    Delete/deactivate a CMS user.
    Requires User Admin role or higher.
    Cannot delete super admins or Django superusers.
    """
    try:
        user = get_object_or_404(CustomUser, id=user_id)

        # Prevent deletion of super admins
        if (
            user.is_superuser
            or user.cms_roles.filter(role__name="super_admin").exists()
        ):
            return JsonResponse(
                {"success": False, "message": "Cannot delete Super Admin users"}
            )

        # Prevent self-deletion
        if user.id == request.user.id:
            return JsonResponse(
                {"success": False, "message": "Cannot delete your own account"}
            )

        # Remove CMS access and roles
        user.allow_cms_login = False
        user.is_active = False
        user.save(update_fields=["allow_cms_login", "is_active"])

        UserCMSRole.objects.filter(user=user).delete()

        return JsonResponse(
            {"success": True, "message": f"CMS user {user.email} has been deactivated"}
        )

    except Exception as e:
        return JsonResponse({"success": False, "message": str(e)})
