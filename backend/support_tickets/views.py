import logging

from rest_framework import generics, status, viewsets
from rest_framework.decorators import (
    action,
    api_view,
    permission_classes,
    throttle_classes,
)
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from django.shortcuts import get_object_or_404
from django.utils import timezone

from utils.request_utils import get_client_ip

from .models import (
    FAQ,
    FAQCategory,
    IssueCategory,
    SupportTicket,
    TicketMessage,
    TicketStatusHistory,
)
from .serializers import (
    FAQListSerializer,
    IssueCategorySerializer,
    SupportTicketCreateSerializer,
    SupportTicketDetailSerializer,
    SupportTicketListSerializer,
    TicketMessageCreateSerializer,
    TicketMessageSerializer,
    TicketStatusHistorySerializer,
    WebSupportTicketSerializer,
)
from .throttles import WebSupportTicketThrottle

logger = logging.getLogger(__name__)


class IssueCategoryListView(generics.ListAPIView):
    """
    Public API to list active issue categories.
    Used by both web and app to populate category dropdowns.
    """

    permission_classes = [AllowAny]
    serializer_class = IssueCategorySerializer

    def get_queryset(self):
        """Return only active categories ordered by display_order."""
        return IssueCategory.objects.filter(is_active=True).order_by("display_order")


class SupportTicketViewSet(viewsets.ModelViewSet):
    """ViewSet for managing support tickets (authenticated users only)."""

    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        """Return tickets for the current user."""
        return SupportTicket.objects.filter(
            user=self.request.user, source="APP"
        ).prefetch_related(
            "images",
            "status_history",
            "messages",
        )

    def get_serializer_class(self):
        """Return appropriate serializer based on action."""
        if self.action == "create":
            return SupportTicketCreateSerializer
        elif self.action == "retrieve":
            return SupportTicketDetailSerializer
        return SupportTicketListSerializer

    def create(self, request, *args, **kwargs):
        """Create a new support ticket from mobile app."""
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        # Set the user from request and capture IP
        ip_address = get_client_ip(request)
        ticket = serializer.save()
        ticket.ip_address = ip_address
        ticket.save(update_fields=["ip_address"])

        # Log ticket creation
        logger.info(
            f"App support ticket created: {ticket.feedback_id} by user {request.user.id} ({ip_address})"
        )

        # Return detailed response
        response_serializer = SupportTicketDetailSerializer(
            ticket, context={"request": request}
        )

        return Response(
            {
                "message": "Support ticket created successfully",
                "ticket": response_serializer.data,
            },
            status=status.HTTP_201_CREATED,
        )

    def list(self, request, *args, **kwargs):
        """List all tickets for the current user."""
        queryset = self.get_queryset()
        serializer = self.get_serializer(queryset, many=True)

        return Response(
            {
                "results": serializer.data,
                "count": queryset.count(),
            },
            status=status.HTTP_200_OK,
        )

    def retrieve(self, request, *args, **kwargs):
        """Get detailed information about a specific ticket."""
        instance = self.get_object()
        serializer = self.get_serializer(instance)
        return Response(serializer.data)

    @action(detail=True, methods=["get"])
    def messages(self, request, pk=None):
        """Get all messages/chat for a specific ticket."""
        ticket = self.get_object()
        messages = ticket.messages.all()
        serializer = TicketMessageSerializer(
            messages, many=True, context={"request": request}
        )
        return Response(
            {
                "messages": serializer.data,
                "count": messages.count(),
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"])
    def send_message(self, request, pk=None):
        """Send a message/comment on a ticket."""
        ticket = self.get_object()

        # Check if ticket is resolved or closed
        if ticket.status in ["RESOLVED", "CLOSED"]:
            return Response(
                {
                    "error": "Cannot send messages to resolved or closed tickets",
                    "message": "This ticket has been resolved. Please create a new ticket for further assistance.",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Prepare data
        data = request.data.copy()
        data["ticket"] = ticket.id
        data["sender_type"] = "USER"  # User sending message

        serializer = TicketMessageCreateSerializer(
            data=data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        message = serializer.save()

        # Update ticket's updated_at timestamp
        ticket.updated_at = timezone.now()
        ticket.save(update_fields=["updated_at"])

        # Return full message data
        response_serializer = TicketMessageSerializer(
            message, context={"request": request}
        )

        return Response(
            {
                "message": "Message sent successfully",
                "data": response_serializer.data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["get"])
    def timeline(self, request, pk=None):
        """Get status timeline/history for a ticket."""
        ticket = self.get_object()
        history = ticket.status_history.all()
        serializer = TicketStatusHistorySerializer(
            history, many=True, context={"request": request}
        )
        return Response(
            {
                "timeline": serializer.data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"])
    def resolve(self, request, pk=None):
        """Mark a ticket as resolved."""
        ticket = self.get_object()

        if ticket.status == "RESOLVED":
            return Response(
                {"message": "Ticket is already resolved"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ticket.status = "RESOLVED"
        ticket.resolved_at = timezone.now()
        ticket.save(update_fields=["status", "resolved_at", "updated_at"])

        # Add to status history
        TicketStatusHistory.objects.create(
            ticket=ticket,
            status="RESOLVED",
            description="Ticket marked as resolved by user",
            changed_by=request.user,
        )

        serializer = SupportTicketDetailSerializer(ticket, context={"request": request})
        return Response(
            {
                "message": "Ticket resolved successfully",
                "ticket": serializer.data,
            },
            status=status.HTTP_200_OK,
        )


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([WebSupportTicketThrottle])
def create_web_support_ticket(request):
    """
    Create a new support ticket from the web form (anonymous submissions).
    Rate limited to 2 requests per 10 minutes per IP.

    Expected payload:
    {
        "name": "John Doe",
        "phone": "+919840015753",
        "email": "user@example.com",
        "issue_category": 1,  // IssueCategory ID
        "ticket_description": "I am having trouble with...",
        "images": [<file1>, <file2>]  // Optional
    }
    """
    try:
        serializer = WebSupportTicketSerializer(data=request.data)

        if serializer.is_valid():
            # Save with IP address
            ip_address = get_client_ip(request)
            ticket = serializer.save()
            ticket.ip_address = ip_address
            ticket.save(update_fields=["ip_address"])

            # Log ticket creation
            logger.info(
                f"Web support ticket created: {ticket.feedback_id} from {ticket.name} ({ip_address})"
            )

            return Response(
                {
                    "message": "Support ticket created successfully. We will get back to you soon.",
                    "ticket_id": ticket.feedback_id,
                },
                status=status.HTTP_201_CREATED,
            )

        return Response(
            {"message": "Validation failed", "errors": serializer.errors},
            status=status.HTTP_400_BAD_REQUEST,
        )

    except Exception as e:
        logger.error(f"Error creating web support ticket: {str(e)}", exc_info=True)
        return Response(
            {
                "message": "An error occurred while submitting your ticket. Please try again later."
            },
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


class FAQListView(generics.ListAPIView):
    """
    Public API to list all active FAQs grouped by category.
    Returns categories with their associated FAQs, supporting multi-language content.

    The response will include translated fields based on the Accept-Language header.
    """

    permission_classes = [AllowAny]
    serializer_class = FAQListSerializer

    def get_queryset(self):
        """Return only active categories with their active FAQs."""
        return (
            FAQCategory.objects.filter(is_active=True)
            .prefetch_related("faqs")
            .order_by("display_order")
        )

    def list(self, request, *args, **kwargs):
        """Override to filter active FAQs and log access."""
        queryset = self.get_queryset()

        # Filter to only include active FAQs within each category
        for category in queryset:
            category.faqs.set(category.faqs.all().order_by("id"))

        serializer = self.get_serializer(queryset, many=True)

        logger.info(f"FAQ list accessed from IP: {get_client_ip(request)}")

        return Response(serializer.data, status=status.HTTP_200_OK)
