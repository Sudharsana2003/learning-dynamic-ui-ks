"""
Support Ticket Management Views for Admin Dashboard
Handles both APP (chat-based) and WEB (email-based) tickets
"""

from django.contrib import messages
from django.core.paginator import Paginator
from django.db.models import Count, Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.http import require_http_methods, require_POST

from support_tickets.models import (
    IssueCategory,
    SupportTicket,
    TicketMessage,
    TicketStatusHistory,
)

from .permissions import requires_cms_access, requires_permission


@requires_cms_access
@requires_permission("user", "read")
def ticket_list(request):
    """
    Display list of all support tickets with filtering
    Accessible by user readers and above
    """
    # Get query parameters
    search_query = request.GET.get("search", "")
    source_filter = request.GET.get("source", "")
    status_filter = request.GET.get("status", "")
    category_filter = request.GET.get("category", "")
    page = request.GET.get("page", 1)

    # Base queryset
    tickets = SupportTicket.objects.select_related(
        "user", "issue_category", "assigned_agent"
    ).annotate(message_count=Count("messages"))

    # Apply filters
    if search_query:
        tickets = tickets.filter(
            Q(feedback_id__icontains=search_query)
            | Q(name__icontains=search_query)
            | Q(email__icontains=search_query)
            | Q(phone__icontains=search_query)
            | Q(ticket_description__icontains=search_query)
        )

    if source_filter:
        tickets = tickets.filter(source=source_filter)

    if status_filter:
        tickets = tickets.filter(status=status_filter)

    if category_filter:
        tickets = tickets.filter(issue_category_id=category_filter)

    # Order by creation date (newest first)
    tickets = tickets.order_by("-created_at")

    # Pagination
    paginator = Paginator(tickets, 25)  # 25 tickets per page
    tickets_page = paginator.get_page(page)

    # Get categories for filter dropdown
    categories = IssueCategory.objects.filter(is_active=True).order_by("display_order")

    # Statistics
    stats = {
        "total": SupportTicket.objects.count(),
        "app_tickets": SupportTicket.objects.filter(source="APP").count(),
        "web_tickets": SupportTicket.objects.filter(source="WEB").count(),
        "open": SupportTicket.objects.filter(status="OPEN").count(),
        "in_progress": SupportTicket.objects.filter(status="IN_PROGRESS").count(),
        "resolved": SupportTicket.objects.filter(status="RESOLVED").count(),
    }

    context = {
        "tickets": tickets_page,
        "categories": categories,
        "search_query": search_query,
        "source_filter": source_filter,
        "status_filter": status_filter,
        "category_filter": category_filter,
        "stats": stats,
        "page_title": "Support Tickets",
    }

    return render(request, "admin_dashboard/support/ticket_list.html", context)


@requires_cms_access
@requires_permission("user", "read")
def ticket_detail(request, ticket_id):
    """
    Display detailed ticket information
    Shows different interface for APP (chat) vs WEB (email) tickets
    """
    ticket = get_object_or_404(
        SupportTicket.objects.select_related(
            "user", "issue_category", "assigned_agent"
        ),
        id=ticket_id,
    )

    # Get all messages ordered by creation time
    ticket_messages = ticket.messages.select_related("sender").order_by("created_at")

    # Get status history
    status_history = ticket.status_history.select_related("changed_by").order_by(
        "-created_at"
    )

    # Get attached images
    images = ticket.images.all()

    context = {
        "ticket": ticket,
        "messages": ticket_messages,
        "status_history": status_history,
        "images": images,
        "page_title": f"Ticket {ticket.feedback_id}",
        "can_update": requires_permission("user", "update"),
    }

    return render(request, "admin_dashboard/support/ticket_detail.html", context)


@requires_cms_access
@requires_permission("user", "update")
@require_POST
def send_ticket_reply(request, ticket_id):
    """
    Send a reply to APP source ticket (chat-based)
    Only available for APP tickets
    """
    ticket = get_object_or_404(SupportTicket, id=ticket_id)

    # Check if ticket is from APP (chat-enabled)
    if ticket.source != "APP":
        messages.error(
            request, "Cannot send chat replies to web tickets. Please use email."
        )
        return redirect("admin_dashboard:ticket_detail", ticket_id=ticket_id)

    # Check if ticket is resolved or closed
    if ticket.status in ["RESOLVED", "CLOSED"]:
        messages.error(
            request,
            "Cannot send replies to resolved or closed tickets. Please reopen the ticket first.",
        )
        return redirect("admin_dashboard:ticket_detail", ticket_id=ticket_id)

    message_text = request.POST.get("message", "").strip()
    image = request.FILES.get("image")

    if not message_text and not image:
        messages.error(request, "Please provide a message or image.")
        return redirect("admin_dashboard:ticket_detail", ticket_id=ticket_id)

    try:
        # Auto-assign ticket to agent if not already assigned
        if not ticket.assigned_agent:
            ticket.assigned_agent = request.user
            ticket.save(update_fields=["assigned_agent"])

        # Auto-update status to IN_PROGRESS if ticket is still OPEN
        if ticket.status == "OPEN":
            ticket.status = "IN_PROGRESS"
            ticket.save(update_fields=["status"])

            # Create status history entry
            TicketStatusHistory.objects.create(
                ticket=ticket,
                status="IN_PROGRESS",
                description="Support agent started conversation",
                changed_by=request.user,
            )

        # Create message from support
        TicketMessage.objects.create(
            ticket=ticket,
            sender=request.user,
            sender_type="SUPPORT",
            message=message_text,
            image=image,
        )

        messages.success(
            request, "✅ Reply sent successfully! User will see it in their mobile app."
        )
    except Exception as e:
        messages.error(request, f"Failed to send reply: {str(e)}")

    return redirect("admin_dashboard:ticket_detail", ticket_id=ticket_id)


@requires_cms_access
@requires_permission("user", "update")
@require_POST
def update_ticket_status(request, ticket_id):
    """
    Update ticket status
    Available for both APP and WEB tickets
    """
    ticket = get_object_or_404(SupportTicket, id=ticket_id)
    new_status = request.POST.get("status")

    if new_status not in dict(SupportTicket.STATUS_CHOICES):
        messages.error(request, "Invalid status")
        return redirect("admin_dashboard:ticket_detail", ticket_id=ticket_id)

    try:
        ticket.status = new_status

        # Set resolved_at if status is RESOLVED or CLOSED
        if new_status in ["RESOLVED", "CLOSED"] and not ticket.resolved_at:
            ticket.resolved_at = timezone.now()

        ticket.save()

        # Create status history
        new_status_display = dict(SupportTicket.STATUS_CHOICES)[new_status]
        TicketStatusHistory.objects.create(
            ticket=ticket,
            status=new_status,
            description=f"Status changed to {new_status_display}",
            changed_by=request.user,
        )

        messages.success(request, f"Ticket status updated to {new_status_display}")
    except Exception as e:
        messages.error(request, f"Failed to update status: {str(e)}")

    return redirect("admin_dashboard:ticket_detail", ticket_id=ticket_id)


@requires_cms_access
@requires_permission("user", "update")
@require_POST
def assign_ticket(request, ticket_id):
    """
    Assign ticket to an agent
    """
    ticket = get_object_or_404(SupportTicket, id=ticket_id)
    agent_id = request.POST.get("agent_id")

    try:
        if agent_id == "unassign":
            ticket.assigned_agent = None
            messages.success(request, "Ticket unassigned successfully")
        else:
            from user_management.models import CustomUser

            agent = get_object_or_404(CustomUser, id=agent_id, allow_cms_login=True)
            ticket.assigned_agent = agent
            messages.success(request, f"Ticket assigned to {agent.get_full_name()}")

        ticket.save()
    except Exception as e:
        messages.error(request, f"Failed to assign ticket: {str(e)}")

    return redirect("admin_dashboard:ticket_detail", ticket_id=ticket_id)


@requires_cms_access
@requires_permission("user", "update")
@require_POST
def assign_to_self(request, ticket_id):
    """
    Assign ticket to current user
    """
    ticket = get_object_or_404(SupportTicket, id=ticket_id)

    try:
        ticket.assigned_agent = request.user
        ticket.save()
        messages.success(request, "Ticket assigned to you")
    except Exception as e:
        messages.error(request, f"Failed to assign ticket: {str(e)}")

    return redirect("admin_dashboard:ticket_detail", ticket_id=ticket_id)


@requires_cms_access
@requires_permission("user", "update")
@require_http_methods(["POST"])
def bulk_ticket_actions(request):
    """
    Perform bulk actions on selected tickets
    """
    ticket_ids = request.POST.getlist("ticket_ids[]")
    action = request.POST.get("action")

    if not ticket_ids:
        return JsonResponse({"success": False, "message": "No tickets selected"})

    try:
        tickets = SupportTicket.objects.filter(id__in=ticket_ids)

        if action == "mark_in_progress":
            tickets.update(status="IN_PROGRESS", updated_at=timezone.now())
            # Create status history for each ticket
            for ticket in tickets:
                TicketStatusHistory.objects.create(
                    ticket=ticket,
                    status="IN_PROGRESS",
                    description="Bulk status update: Marked as In Progress",
                    changed_by=request.user,
                )
            message = f"{tickets.count()} ticket(s) marked as in progress"

        elif action == "mark_resolved":
            now = timezone.now()
            tickets.update(status="RESOLVED", resolved_at=now, updated_at=now)
            for ticket in tickets:
                TicketStatusHistory.objects.create(
                    ticket=ticket,
                    status="RESOLVED",
                    description="Bulk status update: Marked as Resolved",
                    changed_by=request.user,
                )
            message = f"{tickets.count()} ticket(s) marked as resolved"

        elif action == "mark_closed":
            now = timezone.now()
            tickets.update(status="CLOSED", resolved_at=now, updated_at=now)
            for ticket in tickets:
                TicketStatusHistory.objects.create(
                    ticket=ticket,
                    status="CLOSED",
                    description="Bulk status update: Marked as Closed",
                    changed_by=request.user,
                )
            message = f"{tickets.count()} ticket(s) marked as closed"

        elif action == "assign_to_me":
            tickets.update(assigned_agent=request.user)
            message = f"{tickets.count()} ticket(s) assigned to you"

        else:
            return JsonResponse({"success": False, "message": "Invalid action"})

        return JsonResponse({"success": True, "message": message})

    except Exception as e:
        return JsonResponse({"success": False, "message": str(e)})


@requires_cms_access
@requires_permission("user", "read")
def ticket_categories(request):
    """
    Manage issue categories
    """
    categories = IssueCategory.objects.all().order_by("display_order")

    context = {
        "categories": categories,
        "page_title": "Issue Categories",
    }

    return render(request, "admin_dashboard/support/categories.html", context)


@requires_cms_access
@requires_permission("user", "create")
@require_POST
def create_category(request):
    """
    Create new issue category
    """
    name = request.POST.get("name", "").strip()
    display_order = request.POST.get("display_order", 0)

    if not name:
        messages.error(request, "Category name is required")
        return redirect("admin_dashboard:ticket_categories")

    try:
        IssueCategory.objects.create(name=name, display_order=display_order)
        messages.success(request, f"Category '{name}' created successfully")
    except Exception as e:
        messages.error(request, f"Failed to create category: {str(e)}")

    return redirect("admin_dashboard:ticket_categories")


@requires_cms_access
@requires_permission("user", "update")
@require_POST
def edit_category(request, category_id):
    """
    Edit existing issue category
    """
    category = get_object_or_404(IssueCategory, id=category_id)
    name = request.POST.get("name", "").strip()
    display_order = request.POST.get("display_order", 0)

    if not name:
        messages.error(request, "Category name is required")
        return redirect("admin_dashboard:ticket_categories")

    try:
        category.name = name
        category.display_order = display_order
        category.save()
        messages.success(request, f"Category '{name}' updated successfully")
    except Exception as e:
        messages.error(request, f"Failed to update category: {str(e)}")

    return redirect("admin_dashboard:ticket_categories")


@requires_cms_access
@requires_permission("user", "update")
@require_POST
def toggle_category_status(request, category_id):
    """
    Toggle category active status
    """
    category = get_object_or_404(IssueCategory, id=category_id)

    try:
        category.is_active = not category.is_active
        category.save()
        status = "activated" if category.is_active else "deactivated"
        messages.success(request, f"Category '{category.name}' {status}")
    except Exception as e:
        messages.error(request, f"Failed to toggle category status: {str(e)}")

    return redirect("admin_dashboard:ticket_categories")


@requires_cms_access
@requires_permission("user", "delete")
@require_POST
def delete_category(request, category_id):
    """
    Delete issue category
    Removes category from all associated tickets
    """
    category = get_object_or_404(IssueCategory, id=category_id)
    category_name = category.name

    try:
        # Remove category from all associated tickets
        SupportTicket.objects.filter(issue_category=category).update(
            issue_category=None
        )

        # Delete the category
        category.delete()

        messages.success(request, f"Category '{category_name}' deleted successfully")
    except Exception as e:
        messages.error(request, f"Failed to delete category: {str(e)}")

    return redirect("admin_dashboard:ticket_categories")


@requires_cms_access
@requires_permission("user", "read")
def get_available_agents(request):
    """
    API endpoint to get available CMS users for ticket assignment
    """
    from user_management.models import CustomUser

    agents = CustomUser.objects.filter(allow_cms_login=True).values(
        "id", "username", "first_name", "last_name"
    )

    agents_list = [
        {
            "id": agent["id"],
            "name": (
                f"{agent['first_name']} {agent['last_name']}"
                if agent["first_name"]
                else agent["username"]
            ),
        }
        for agent in agents
    ]

    return JsonResponse({"agents": agents_list})
