"""
Views for CMS Access Management.

Provides comprehensive interface for managing user CMS access and role assignments.
Accessible to users with User Reader role or higher.
"""
from django.shortcuts import render, redirect, get_object_or_404
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.paginator import Paginator
from django.db.models import Q, Prefetch, Count
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods
from django.utils import timezone
import json

from user_management.models import CustomUser
from .models import CMSRole, UserCMSRole
from .permissions import (
    requires_cms_access,
    requires_user_reader,
    requires_user_manager,
    requires_user_admin,
)


@login_required
@requires_user_reader
def access_management(request):
    """
    Comprehensive CMS access management page with matrix view.
    Requires User Reader role or higher.
    """
    # Check permissions - Django superuser or User Reader or higher can access
    is_superuser = request.user.is_superuser
    user_roles = request.user.cms_roles.values_list('role__name', flat=True)
    has_permission = is_superuser or any(
        role in user_roles
        for role in ['super_admin', 'user_admin', 'user_manager', 'user_reader']
    )

    if not has_permission:
        context = {
            'required_permission': 'User Reader role or higher (Super Admin, User Admin, User Manager, or User Reader)'
        }
        return render(request, 'admin_dashboard/403.html', context, status=403)

    # Get filter parameters
    search_query = request.GET.get('search', '')
    access_filter = request.GET.get('access', 'enabled')  # Default to CMS enabled users
    category_filter = request.GET.get('category', 'all')

    # Base queryset - only CMS users by default
    users = CustomUser.objects.prefetch_related(
        Prefetch('cms_roles', queryset=UserCMSRole.objects.select_related('role'))
    ).order_by('-date_joined')

    # Apply CMS access filter
    if access_filter == 'enabled':
        users = users.filter(allow_cms_login=True)
    elif access_filter == 'disabled':
        users = users.filter(allow_cms_login=False)

    # Apply search filter
    if search_query:
        users = users.filter(
            Q(email__icontains=search_query) |
            Q(first_name__icontains=search_query) |
            Q(last_name__icontains=search_query) |
            Q(phone_number__icontains=search_query) |
            Q(username__icontains=search_query)
        )

    # Apply category filter
    if category_filter != 'all':
        if category_filter == 'super_admin':
            users = users.filter(cms_roles__role__name='super_admin')
        else:
            # Filter by role name starting with category (e.g., 'content_')
            users = users.filter(cms_roles__role__name__startswith=category_filter)

    users = users.distinct()

    # Add role flags for each user
    for user in users:
        user.has_role = {}

        # Django superuser is treated as Super Admin
        if user.is_superuser:
            user.has_role['super_admin'] = True

        for user_cms_role in user.cms_roles.all():
            role_name = user_cms_role.role.name
            user.has_role[role_name] = True

            # Also add is_super_admin flag
            if role_name == 'super_admin':
                user.has_role['super_admin'] = True

    # Pagination
    paginator = Paginator(users, 20)
    page_number = request.GET.get('page')
    page_obj = paginator.get_page(page_number)

    # Get statistics
    total_cms_users = CustomUser.objects.filter(allow_cms_login=True).count()
    # Count both Django superusers and CMS super_admin role holders
    super_admins_count = CustomUser.objects.filter(
        Q(is_superuser=True) | Q(cms_roles__role__name='super_admin')
    ).distinct().count()
    admin_count = CustomUser.objects.filter(
        cms_roles__role__name__endswith='_admin',
        allow_cms_login=True
    ).exclude(cms_roles__role__name='super_admin').distinct().count()
    active_users_count = CustomUser.objects.filter(
        allow_cms_login=True,
        is_active=True
    ).count()

    context = {
        'users': page_obj,
        'page_obj': page_obj,
        'search_query': search_query,
        'access_filter': access_filter,
        'category_filter': category_filter,
        'total_cms_users': total_cms_users,
        'super_admins_count': super_admins_count,
        'admin_count': admin_count,
        'active_users_count': active_users_count,
    }

    return render(request, 'admin_dashboard/access_management.html', context)


@login_required
@requires_user_manager
@require_http_methods(["POST"])
def toggle_cms_access(request):
    """
    Toggle CMS access for a user.
    Requires User Manager role or higher.
    """
    try:
        data = json.loads(request.body)
        user_id = data.get('user_id')
        enabled = data.get('enabled')

        user = get_object_or_404(CustomUser, id=user_id)

        # Check permissions - Django superuser or User Manager+
        if not (request.user.is_superuser or request.user.cms_roles.filter(
            role__name__in=['super_admin', 'user_admin', 'user_manager']
        ).exists()):
            return JsonResponse({
                'success': False,
                'message': 'You do not have permission to modify CMS access'
            })

        user.allow_cms_login = enabled
        user.save()

        # If disabling, remove all roles
        if not enabled:
            UserCMSRole.objects.filter(user=user).delete()

        return JsonResponse({
            'success': True,
            'message': f'CMS access {"enabled" if enabled else "disabled"} for {user.email}'
        })

    except Exception as e:
        return JsonResponse({
            'success': False,
            'message': str(e)
        })


@login_required
@requires_user_manager
@require_http_methods(["POST"])
def assign_role(request):
    """
    Assign a role to a user in a specific category.
    Requires User Manager role or higher.
    """
    try:
        data = json.loads(request.body)
        user_id = data.get('user_id')
        category = data.get('category')
        role_name = data.get('role')

        user = get_object_or_404(CustomUser, id=user_id)

        # Check permissions - Django superuser or User Manager+
        if not (request.user.is_superuser or request.user.cms_roles.filter(
            role__name__in=['super_admin', 'user_admin', 'user_manager']
        ).exists()):
            return JsonResponse({
                'success': False,
                'message': 'You do not have permission to assign roles'
            })

        # Remove existing roles in this category
        UserCMSRole.objects.filter(
            user=user,
            role__name__startswith=f'{category}_'
        ).delete()

        # If a new role is specified, add it
        if role_name:
            role = get_object_or_404(CMSRole, name=role_name)
            UserCMSRole.objects.create(user=user, role=role)

        return JsonResponse({
            'success': True,
            'message': f'Role updated for {user.email}'
        })

    except Exception as e:
        return JsonResponse({
            'success': False,
            'message': str(e)
        })


@login_required
@requires_user_admin
@require_http_methods(["POST"])
def remove_cms_access(request):
    """
    Remove all CMS access and roles for a user.
    Requires User Admin role (highest permission level).
    """
    try:
        data = json.loads(request.body)
        user_id = data.get('user_id')

        user = get_object_or_404(CustomUser, id=user_id)

        # Check permissions - Django superuser or User Admin+
        if not (request.user.is_superuser or request.user.cms_roles.filter(
            role__name__in=['super_admin', 'user_admin']
        ).exists()):
            return JsonResponse({
                'success': False,
                'message': 'Only Super Admin or User Admin can remove CMS access'
            })

        # Cannot remove Django superuser or super admin's access
        if user.is_superuser or user.cms_roles.filter(role__name='super_admin').exists():
            return JsonResponse({
                'success': False,
                'message': 'Cannot remove access from Super Admin'
            })

        user.allow_cms_login = False
        user.save()
        UserCMSRole.objects.filter(user=user).delete()

        return JsonResponse({
            'success': True,
            'message': f'CMS access removed for {user.email}'
        })

    except Exception as e:
        return JsonResponse({
            'success': False,
            'message': str(e)
        })


@login_required
@requires_user_reader
def search_non_cms_users(request):
    """
    Search for users who don't have CMS access yet.
    Requires User Reader role or higher.
    """
    query = request.GET.get('q', '')

    if len(query) < 2:
        return JsonResponse({'users': []})

    users = CustomUser.objects.filter(
        Q(email__icontains=query) |
        Q(phone_number__icontains=query) |
        Q(first_name__icontains=query) |
        Q(last_name__icontains=query)
    ).filter(allow_cms_login=False)[:10]

    results = []
    for user in users:
        results.append({
            'id': user.id,
            'name': user.full_name or user.username,
            'email': user.email,
            'phone_number': user.phone_number or 'N/A'
        })

    return JsonResponse({'users': results})


@login_required
@requires_user_manager
@require_http_methods(["POST"])
def add_user_to_cms(request):
    """
    Add CMS access for a user.
    Requires User Manager role or higher.
    """
    try:
        data = json.loads(request.body)
        user_id = data.get('user_id')

        user = get_object_or_404(CustomUser, id=user_id)

        # Check permissions - Django superuser or User Manager+
        if not (request.user.is_superuser or request.user.cms_roles.filter(
            role__name__in=['super_admin', 'user_admin', 'user_manager']
        ).exists()):
            return JsonResponse({
                'success': False,
                'message': 'You do not have permission to add users to CMS'
            })

        user.allow_cms_login = True
        user.save()

        return JsonResponse({
            'success': True,
            'message': f'{user.email} has been added to CMS. Assign roles now.'
        })

    except Exception as e:
        return JsonResponse({
            'success': False,
            'message': str(e)
        })
