from rest_framework import serializers

from django.contrib.auth import get_user_model

from .models import (
    FAQ,
    FAQCategory,
    IssueCategory,
    SupportTicket,
    TicketImage,
    TicketMessage,
    TicketStatusHistory,
)

User = get_user_model()


class IssueCategorySerializer(serializers.ModelSerializer):
    """Serializer for issue categories."""

    class Meta:
        model = IssueCategory
        fields = ["id", "name", "display_order", "is_active"]
        read_only_fields = ["id"]


class TicketImageSerializer(serializers.ModelSerializer):
    """Serializer for ticket images."""

    image_url = serializers.SerializerMethodField()

    class Meta:
        model = TicketImage
        fields = ["id", "image_url", "uploaded_at"]
        read_only_fields = ["id", "uploaded_at"]

    def get_image_url(self, obj):
        """Return the full URL for the image."""
        if obj.image:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.image.url)
            return obj.image.url
        return None


class TicketMessageSerializer(serializers.ModelSerializer):
    """Serializer for ticket messages/chat."""

    image_url = serializers.SerializerMethodField()
    sender_name = serializers.SerializerMethodField()

    class Meta:
        model = TicketMessage
        fields = [
            "id",
            "ticket",
            "sender",
            "sender_type",
            "sender_name",
            "message",
            "image",
            "image_url",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def get_image_url(self, obj):
        """Return the full URL for the image."""
        if obj.image:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.image.url)
            return obj.image.url
        return None

    def get_sender_name(self, obj):
        """Return the sender's name."""
        if obj.sender:
            return obj.sender.get_full_name() or obj.sender.username
        return "Support"


class TicketStatusHistorySerializer(serializers.ModelSerializer):
    """Serializer for ticket status history/timeline."""

    changed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = TicketStatusHistory
        fields = [
            "id",
            "status",
            "description",
            "changed_by",
            "changed_by_name",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def get_changed_by_name(self, obj):
        """Return the name of the user who changed the status."""
        if obj.changed_by:
            return obj.changed_by.get_full_name() or obj.changed_by.username
        return "System"


class SupportTicketListSerializer(serializers.ModelSerializer):
    """Serializer for listing support tickets (minimal fields)."""

    issue_category_name = serializers.CharField(
        source="issue_category.name", read_only=True, allow_null=True
    )

    class Meta:
        model = SupportTicket
        fields = [
            "id",
            "feedback_id",
            "name",
            "email",
            "issue_category",
            "issue_category_name",
            "ticket_description",
            "status",
            "source",
            "created_at",
            "resolved_at",
        ]
        read_only_fields = [
            "id",
            "feedback_id",
            "created_at",
            "resolved_at",
            "issue_category_name",
        ]


class SupportTicketDetailSerializer(serializers.ModelSerializer):
    """Serializer for detailed support ticket view."""

    images = TicketImageSerializer(many=True, read_only=True)
    status_history = TicketStatusHistorySerializer(many=True, read_only=True)
    user_name = serializers.SerializerMethodField()
    assigned_agent_name = serializers.SerializerMethodField()
    issue_category_name = serializers.CharField(
        source="issue_category.name", read_only=True, allow_null=True
    )

    class Meta:
        model = SupportTicket
        fields = [
            "id",
            "feedback_id",
            "user",
            "user_name",
            "name",
            "phone",
            "email",
            "source",
            "issue_category",
            "issue_category_name",
            "ticket_description",
            "status",
            "assigned_agent",
            "assigned_agent_name",
            "created_at",
            "updated_at",
            "resolved_at",
            "images",
            "status_history",
        ]
        read_only_fields = [
            "id",
            "feedback_id",
            "user",
            "created_at",
            "updated_at",
            "resolved_at",
            "issue_category_name",
        ]

    def get_user_name(self, obj):
        """Return the user's full name."""
        if obj.user:
            return obj.user.get_full_name() or obj.user.username
        return obj.name or "Anonymous"

    def get_assigned_agent_name(self, obj):
        """Return the assigned agent's name."""
        if obj.assigned_agent:
            return obj.assigned_agent.get_full_name() or obj.assigned_agent.username
        return "Unassigned"


class SupportTicketCreateSerializer(serializers.ModelSerializer):
    """Serializer for creating support tickets from the app (authenticated users)."""

    email = serializers.EmailField(required=True)

    images = serializers.ListField(
        child=serializers.ImageField(),
        write_only=True,
        required=False,
        max_length=3,
    )

    class Meta:
        model = SupportTicket
        fields = [
            "email",
            "issue_category",
            "ticket_description",
            "images",
        ]

    def create(self, validated_data):
        """Create ticket and associated images."""
        images_data = validated_data.pop("images", [])
        user = self.context.get("request").user if self.context.get("request") else None

        # Set source as APP and user
        ticket = SupportTicket.objects.create(user=user, source="APP", **validated_data)

        # Create ticket images
        for image in images_data:
            TicketImage.objects.create(ticket=ticket, image=image)

        # Create initial status history entry
        TicketStatusHistory.objects.create(
            ticket=ticket,
            status="OPEN",
            description="Ticket Submitted",
            changed_by=user,
        )

        return ticket


class WebSupportTicketSerializer(serializers.ModelSerializer):
    """Serializer for creating support tickets from web (anonymous submissions)."""

    email = serializers.EmailField(required=True)
    images = serializers.ListField(
        child=serializers.ImageField(),
        write_only=True,
        required=False,
        max_length=3,
    )

    class Meta:
        model = SupportTicket
        fields = [
            "name",
            "phone",
            "email",
            "issue_category",
            "ticket_description",
            "images",
        ]
        extra_kwargs = {
            "issue_category": {"required": False, "allow_null": True},
        }

    def validate_phone(self, value):
        """Validate phone number format."""
        import re

        if not value:
            return value

        # Basic validation for international phone numbers
        phone_pattern = re.compile(r"^\+?1?\d{9,15}$")
        cleaned_phone = value.replace(" ", "").replace("-", "")
        if not phone_pattern.match(cleaned_phone):
            raise serializers.ValidationError("Invalid phone number format")
        return value

    def validate_ticket_description(self, value):
        """Ensure message has minimum length."""
        if len(value.strip()) < 10:
            raise serializers.ValidationError(
                "Message must be at least 10 characters long"
            )
        return value.strip()

    def validate_name(self, value):
        """Ensure name is provided."""
        if not value or not value.strip():
            raise serializers.ValidationError("Name is required")
        return value.strip()

    def create(self, validated_data):
        """Create ticket from web form."""
        images_data = validated_data.pop("images", [])

        # Set source as WEB (no user)
        ticket = SupportTicket.objects.create(source="WEB", **validated_data)

        # Create ticket images
        for image in images_data:
            TicketImage.objects.create(ticket=ticket, image=image)

        # Create initial status history entry
        TicketStatusHistory.objects.create(
            ticket=ticket,
            status="OPEN",
            description="Web Form Submitted",
            changed_by=None,
        )

        return ticket


class TicketMessageCreateSerializer(serializers.ModelSerializer):
    """Serializer for creating ticket messages."""

    class Meta:
        model = TicketMessage
        fields = ["ticket", "message", "image", "sender_type"]

    def create(self, validated_data):
        """Create message and set sender."""
        request = self.context.get("request")
        if request and request.user and request.user.is_authenticated:
            validated_data["sender"] = request.user
        return super().create(validated_data)


class FAQSerializer(serializers.ModelSerializer):
    """Serializer for FAQs with multi-language question and answer support."""

    class Meta:
        model = FAQ
        fields = [
            "id",
            "category",
            "question",
            "answer",
        ]
        read_only_fields = ["id"]


class FAQListSerializer(serializers.ModelSerializer):
    """Serializer for listing FAQs grouped by category."""

    faqs = FAQSerializer(many=True, read_only=True)

    class Meta:
        model = FAQCategory
        fields = ["id", "name", "display_order", "faqs"]
        read_only_fields = ["id"]
