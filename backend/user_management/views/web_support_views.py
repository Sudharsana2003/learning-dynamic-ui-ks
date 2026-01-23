import logging

from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from user_management.models import UserTicket
from user_management.serializers import WebSupportTicketSerializer
from user_management.throttles import WebSupportTicketThrottle

logger = logging.getLogger(__name__)


def get_client_ip(request):
    """Extract client IP address from request"""
    x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if x_forwarded_for:
        ip = x_forwarded_for.split(",")[0].strip()
    else:
        ip = request.META.get("REMOTE_ADDR")
    return ip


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
        "ticket_description": "I am having trouble with..."
    }
    """
    try:
        serializer = WebSupportTicketSerializer(data=request.data)

        if serializer.is_valid():
            # Save with IP address and source as WEB
            ip_address = get_client_ip(request)
            ticket = serializer.save(
                ip_address=ip_address,
                source=UserTicket.TicketSource.WEB,
                issue_category="Web Form Submission",  # Default category for web submissions
            )

            # Log ticket creation
            logger.info(
                f"Web support ticket created: {ticket.id} from {ticket.name} ({ip_address})"
            )

            # Optional: Send email notification to admin
            # from user_management.utils import send_admin_notification
            # send_admin_notification(ticket)

            return Response(
                {
                    "message": "Support ticket created successfully. We will get back to you soon.",
                    "ticket_id": str(ticket.id),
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
