from rest_framework import serializers

from language.models import Language
from language.serializers import LanguageSerializer

from .models import CustomUser, UserSupportTicketImage, UserTicket


class ThemeUpdateSerializer(serializers.Serializer):
    """Serializer for updating user theme preference.

    Validates theme value is one of: system, light, dark
    """

    theme_preference = serializers.ChoiceField(
        choices=["system", "light", "dark"], required=True
    )


class LanguageUpdateSerializer(serializers.Serializer):
    """Serializer for updating user language preferences.

    Supports updating one or both of:
    - language_code:    Audio playback language
    - app_language_code: UI / interface language (use 'system_default' or empty for system default)
    """

    language_code = serializers.CharField(
        max_length=5, required=False, allow_null=True, allow_blank=True
    )
    app_language_code = serializers.CharField(
        max_length=20, required=False, allow_null=True, allow_blank=True
    )

    def validate(self, attrs):
        # Ensure at least one field provided
        if not attrs.get("language_code") and "app_language_code" not in attrs:
            raise serializers.ValidationError(
                "Provide at least one of language_code or app_language_code"
            )

        # Validate language_code existence
        lang_code = attrs.get("language_code")
        if lang_code and lang_code.strip():
            if not Language.objects.filter(code=lang_code).exists():
                raise serializers.ValidationError(
                    {"language_code": f"Invalid language code: {lang_code}"}
                )

        # Validate app_language_code (allow 'system_default' or empty string for null)
        app_code = attrs.get("app_language_code")
        if app_code and app_code not in ["system_default", ""]:
            if not Language.objects.filter(
                code=app_code, is_translation_supported=True
            ).exists():
                raise serializers.ValidationError(
                    {
                        "app_language_code": f"Invalid or unsupported translation language code: {app_code}"
                    }
                )

        return attrs


class UserProfileSerializer(serializers.ModelSerializer):
    coin_balance = serializers.SerializerMethodField()
    image = serializers.ImageField(allow_null=True, required=False)
    audio_language = LanguageSerializer(read_only=True)
    app_language = LanguageSerializer(read_only=True)

    class Meta:
        model = CustomUser
        fields = [
            "id",
            "full_name",
            "phone_number",
            "image",
            "coin_balance",
            "audio_language",
            "app_language",
            "theme_preference",
        ]
        read_only_fields = ["id", "phone_number", "coin_balance"]

    def get_coin_balance(self, obj):
        """Get user's current coin balance"""
        try:
            return obj.coin_account.balance
        except Exception:
            return 0


# ============= Support Ticket Serializers =============


class WebSupportTicketSerializer(serializers.ModelSerializer):
    """Serializer for anonymous web form support ticket submissions"""

    class Meta:
        model = UserTicket
        fields = ["id", "name", "phone", "email", "ticket_description", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate_phone(self, value):
        """Validate phone number format"""
        import re

        # Basic validation for international phone numbers
        phone_pattern = re.compile(r"^\+?1?\d{9,15}$")
        cleaned_phone = value.replace(" ", "").replace("-", "")
        if not phone_pattern.match(cleaned_phone):
            raise serializers.ValidationError("Invalid phone number format")
        return value

    def validate_ticket_description(self, value):
        """Ensure message has minimum length"""
        if len(value.strip()) < 10:
            raise serializers.ValidationError(
                "Message must be at least 10 characters long"
            )
        return value.strip()

    def validate_name(self, value):
        """Ensure name is provided"""
        if not value or not value.strip():
            raise serializers.ValidationError("Name is required")
        return value.strip()


class TicketImageSerializer(serializers.ModelSerializer):
    """Serializer for ticket image attachments"""

    class Meta:
        model = UserSupportTicketImage
        fields = ["id", "image", "created_at"]
        read_only_fields = ["id", "created_at"]


class UserTicketDetailSerializer(serializers.ModelSerializer):
    """Detailed serializer for viewing ticket information (read operations)"""

    images = TicketImageSerializer(many=True, read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)
    user_email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = UserTicket
        fields = [
            "id",
            "user",
            "user_name",
            "user_email",
            "email",
            "ticket_description",
            "issue_category",
            "status",
            "created_at",
            "resolved_at",
            "images",
        ]
        read_only_fields = [
            "id",
            "user",
            "user_name",
            "user_email",
            "created_at",
            "resolved_at",
        ]


class UserTicketSerializer(serializers.ModelSerializer):
    """Combined serializer for creating and updating tickets"""

    images = serializers.ListField(
        child=serializers.ImageField(max_length=1000000, allow_empty_file=False),
        required=False,
        allow_empty=True,
        allow_null=True,
        write_only=True,
        help_text="Upload screenshots (PNG, JPG up to 10MB each)",
    )

    class Meta:
        model = UserTicket
        fields = [
            "id",
            "email",
            "ticket_description",
            "issue_category",
            "status",
            "images",
        ]
        read_only_fields = ["id"]

    def validate_images(self, value):
        """Validate uploaded images"""
        if not value:
            return value

        # Maximum 10MB per image
        max_size = 10 * 1024 * 1024
        allowed_types = ["image/png", "image/jpeg", "image/jpg"]

        for image in value:
            if image.size > max_size:
                raise serializers.ValidationError(
                    f"Image {image.name} exceeds 10MB size limit"
                )

            if image.content_type not in allowed_types:
                raise serializers.ValidationError(
                    f"Image {image.name} must be PNG or JPG format"
                )

        return value

    def validate_ticket_description(self, value):
        """Validate ticket description"""
        if not value or not value.strip():
            raise serializers.ValidationError("Description cannot be empty")

        if len(value) > 1000:
            raise serializers.ValidationError(
                "Description cannot exceed 1000 characters"
            )

        return value.strip()

    def validate_email(self, value):
        """Validate email format"""
        if not value or not value.strip():
            raise serializers.ValidationError("Email address is required")

        return value.strip()

    def validate_issue_category(self, value):
        """Validate issue category"""
        if not value or not value.strip():
            raise serializers.ValidationError("Issue category is required")

        return value.strip()

    def create(self, validated_data):
        """Create ticket with optional images"""
        # Images are optional - extract if provided, otherwise empty list
        images_data = validated_data.pop("images", [])
        user = self.context["request"].user

        # Create ticket without images first
        ticket = UserTicket.objects.create(user=user, **validated_data)

        # Create associated images only if provided
        if images_data:
            for image_data in images_data:
                UserSupportTicketImage.objects.create(ticket=ticket, image=image_data)

        return ticket

    def update(self, instance, validated_data):
        """Update ticket with optional image management"""
        # Check if images field was explicitly provided in the request
        images_data = validated_data.pop("images", "NOT_PROVIDED")

        # Update ticket fields
        instance.email = validated_data.get("email", instance.email)
        instance.ticket_description = validated_data.get(
            "ticket_description", instance.ticket_description
        )
        instance.issue_category = validated_data.get(
            "issue_category", instance.issue_category
        )
        instance.status = validated_data.get("status", instance.status)
        instance.save()

        # Handle images based on what was sent:
        # - Not sent (NOT_PROVIDED): Keep existing images unchanged
        # - Empty list [] or null: User wants to remove all images
        # - List with files: Delete old images and add new ones
        if images_data != "NOT_PROVIDED":
            # Delete all existing images first
            instance.images.all().delete()

            # Add new images if provided
            if images_data:  # Not empty and not None
                for image_data in images_data:
                    UserSupportTicketImage.objects.create(
                        ticket=instance, image=image_data
                    )

        return instance
