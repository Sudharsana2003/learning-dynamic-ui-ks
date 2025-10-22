"""
Views for CMS role management and access control.

Provides interfaces for Super Admin to manage user CMS roles and permissions.
"""
from django.shortcuts import render, redirect, get_object_or_404
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.paginator import Paginator
from django.db.models import Q
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods
from django.utils import timezone
import json

from user_management.models import CustomUser
from .models import CMSRole, UserCMSRole
from .permissions import requires_cms_access


@login_required
@requires_cms_access
def role_management_list(request):
    """
    Display list of all users with their CMS roles.
    Only accessible to Super Admin.
    """
    # Check if user is super admin
    if not request.user.cms_roles.filter(role__name='super_admin').exists():
        messages.error(request, 'Only Super Admin can access role management.')
        return redirect('admin_dashboard:dashboard_home')

    # Search and filter
    search_query = request.GET.get('search', '')
    role_filter = request.GET.get('role', '')
    access_filter = request.GET.get('access', '')

    users = CustomUser.objects.all().select_related().prefetch_related(
        'cms_roles__role'
    ).order_by('-date_joined')

    # Apply filters
    if search_query:
        users = users.filter(
            Q(email__icontains=search_query) |
            Q(first_name__icontains=search_query) |
            Q(last_name__icontains=search_query) |
            Q(phone_number__icontains=search_query)
        )

    if role_filter:
        users = users.filter(cms_roles__role__name=role_filter)

    if access_filter == 'allowed':
        users = users.filter(allow_cms_login=True)
    elif access_filter == 'denied':
        users = users.filter(allow_cms_login=False)

    # Pagination
    paginator = Paginator(users, 20)
    page_number = request.GET.get('page', 1)
    page_obj = paginator.get_page(page_number)

    # Get all roles for filter dropdown
    all_roles = CMSRole.objects.all().order_by('name')

    context = {
        'page_obj': page_obj,
        'all_roles': all_roles,
        'search_query': search_query,
        'role_filter': role_filter,
        'access_filter': access_filter,
    }

    return render(request, 'admin_dashboard/role_management_list.html', context)


@login_required
@requires_cms_access
def user_role_edit(request, user_id):
    """
    Edit CMS roles for a specific user.
    Only accessible to Super Admin.
    """
    # Check if user is super admin
    if not request.user.cms_roles.filter(role__name='super_admin').exists():
        messages.error(request, 'Only Super Admin can edit user roles.')
        return redirect('admin_dashboard:dashboard_home')

    target_user = get_object_or_404(CustomUser, id=user_id)

    if request.method == 'POST':
        # Toggle CMS access
        if 'toggle_access' in request.POST:
            target_user.allow_cms_login = not target_user.allow_cms_login
            target_user.save()

            status = "enabled" if target_user.allow_cms_login else "disabled"
            messages.success(
                request,
                f"CMS access {status} for {target_user.full_name or target_user.email}"
            )
            return redirect('admin_dashboard:user_role_edit', user_id=user_id)

        # Update roles
        selected_role_ids = request.POST.getlist('roles')

        # Remove all existing roles
        UserCMSRole.objects.filter(user=target_user).delete()

        # Add selected roles
        for role_id in selected_role_ids:
            role = CMSRole.objects.get(id=role_id)
            UserCMSRole.objects.create(
                user=target_user,
                role=role,
                assigned_by=request.user
            )

        messages.success(
            request,
            f"Roles updated for {target_user.full_name or target_user.email}"
        )
        return redirect('admin_dashboard:role_management_list')

    # GET request - show form
    all_roles = CMSRole.objects.all().order_by('name')
    user_role_ids = list(
        target_user.cms_roles.values_list('role_id', flat=True)
    )

    context = {
        'target_user': target_user,
        'all_roles': all_roles,
        'user_role_ids': user_role_ids,
    }

    return render(request, 'admin_dashboard/user_role_edit.html', context)


@login_required
@requires_cms_access
def role_list(request):
    """
    Display all available CMS roles and their permissions.
    Only accessible to Super Admin.
    """
    # Check if user is super admin
    if not request.user.cms_roles.filter(role__name='super_admin').exists():
        messages.error(request, 'Only Super Admin can view role details.')
        return redirect('admin_dashboard:dashboard_home')

    roles = CMSRole.objects.all().order_by('name')

    # Count users per role
    for role in roles:
        role.user_count = UserCMSRole.objects.filter(role=role).count()

    context = {
        'roles': roles,
    }

    return render(request, 'admin_dashboard/role_list.html', context)


@login_required
@requires_cms_access
@require_http_methods(["POST"])
def quick_role_assign(request):
    """
    Quick API endpoint to assign/revoke a single role.
    Returns JSON response.
    """
    # Check if user is super admin
    if not request.user.cms_roles.filter(role__name='super_admin').exists():
        return JsonResponse({'success': False, 'error': 'Permission denied'}, status=403)

    try:
        data = json.loads(request.body)
        user_id = data.get('user_id')
        role_name = data.get('role_name')  # Role identifier from CMSRole.name field
        action = data.get('action')  # Either 'assign' or 'revoke' operation

        user = get_object_or_404(CustomUser, id=user_id)
        role = get_object_or_404(CMSRole, name=role_name)

        if action == 'assign':
            UserCMSRole.objects.get_or_create(
                user=user,
                role=role,
                defaults={'assigned_by': request.user}
            )
            message = f"{role.get_name_display()} assigned to {user.full_name or user.email}"
        elif action == 'revoke':
            UserCMSRole.objects.filter(user=user, role=role).delete()
            message = f"{role.get_name_display()} revoked from {user.full_name or user.email}"
        else:
            return JsonResponse({'success': False, 'error': 'Invalid action'}, status=400)

        return JsonResponse({'success': True, 'message': message})

    except Exception as e:
        return JsonResponse({'success': False, 'error': str(e)}, status=500)
