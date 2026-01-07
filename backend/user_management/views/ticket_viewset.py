from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from user_management.models import UserTicket
from user_management.serializers import UserTicketDetailSerializer, UserTicketSerializer


class UserTicketViewSet(viewsets.ModelViewSet):
    """
    ViewSet for managing user support tickets.

    Provides:
    - GET /tickets/           - List all user's tickets
    - GET /tickets/{id}/      - Retrieve specific ticket details
    - POST /tickets/          - Create new support ticket with optional images
    - PUT/PATCH /tickets/{id}/ - Update ticket (status, description, add images)
    - DELETE /tickets/{id}/   - Delete ticket (only OPEN tickets)
    """

    permission_classes = [IsAuthenticated]
    lookup_field = "id"

    def get_queryset(self):
        """Returns tickets for authenticated user only"""
        return UserTicket.objects.filter(user=self.request.user).prefetch_related(
            "images"
        )

    def get_serializer_class(self):
        """
        Returns appropriate serializer based on action.

        - Detail view: UserTicketDetailSerializer (with images, user info)
        - Create/Update: UserTicketCreateUpdateSerializer (with validation)
        """
        if self.action in ["retrieve", "list"]:
            return UserTicketDetailSerializer
        return UserTicketSerializer

    def create(self, request, *args, **kwargs):
        """
        Create new support ticket with optional screenshot uploads.

        Expected payload:
        {
            "email": "user@example.com",
            "issue_category": "App Issue",
            "ticket_description": "Video buffering continuously on Episode 3",
            "images": [<file1>, <file2>]  // Optional, PNG/JPG up to 10MB each
        }
        """
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ticket = serializer.save()

        # Return detailed response with created ticket
        detail_serializer = UserTicketDetailSerializer(ticket)
        return Response(
            {
                "message": "Ticket created successfully",
                "ticket": detail_serializer.data,
            },
            status=status.HTTP_201_CREATED,
        )

    def update(self, request, *args, **kwargs):
        """
        Update existing ticket.

        Allows updating:
        - email
        - ticket_description
        - issue_category
        - status
        - Adding new images (existing images are preserved)
        """
        partial = kwargs.pop("partial", False)
        instance = self.get_object()

        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        ticket = serializer.save()

        # Return detailed response
        detail_serializer = UserTicketDetailSerializer(ticket)
        return Response(
            {
                "message": "Ticket updated successfully",
                "ticket": detail_serializer.data,
            }
        )

    def destroy(self, request, *args, **kwargs):
        """
        Delete ticket (only allows deleting OPEN status tickets)
        """
        instance = self.get_object()

        # Only allow deletion of OPEN tickets
        if instance.status != UserTicket.TicketStatus.OPEN:
            return Response(
                {"error": "Only tickets with OPEN status can be deleted"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        instance.delete()
        return Response(
            {"message": "Ticket deleted successfully"},
            status=status.HTTP_204_NO_CONTENT,
        )

    @action(detail=True, methods=["patch"])
    def update_status(self, request, id=None):
        """
        Dedicated endpoint to update only ticket status.

        PATCH /tickets/{id}/update_status/
        {
            "status": "IN_PROGRESS" | "RESOLVED" | "CLOSED"
        }
        """
        ticket = self.get_object()
        new_status = request.data.get("status")

        if not new_status:
            return Response(
                {"error": "Status is required"}, status=status.HTTP_400_BAD_REQUEST
            )

        # Validate status choice
        valid_statuses = [choice[0] for choice in UserTicket.TicketStatus.choices]
        if new_status not in valid_statuses:
            return Response(
                {"error": f"Invalid status. Must be one of: {valid_statuses}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ticket.status = new_status

        # Set resolved_at when status changes to RESOLVED
        if new_status == UserTicket.TicketStatus.RESOLVED:
            from django.utils import timezone

            ticket.resolved_at = timezone.now()

        ticket.save()

        detail_serializer = UserTicketDetailSerializer(ticket)
        return Response(
            {
                "message": f"Ticket status updated to {new_status}",
                "ticket": detail_serializer.data,
            }
        )
