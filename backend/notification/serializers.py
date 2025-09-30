from rest_framework import serializers
from .models import FCMDeviceToken, ExpoDeviceToken
from contents.models import Show


class FCMTokenSerializer(serializers.ModelSerializer):
    class Meta:
        model = FCMDeviceToken
        fields = ["token", "platform"]

    def create(self, validated_data):
        # Get the user from the request context
        user = self.context["request"].user
        token = validated_data["token"]

        # Use update_or_create to handle new or existing tokens gracefully
        fcm_token, created = FCMDeviceToken.objects.update_or_create(
            user=user,
            token=token,
            defaults={"platform": validated_data["platform"], "is_active": True},
        )
        return fcm_token


class ExpoTokenSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExpoDeviceToken
        fields = ["token", "platform"]

    def validate_token(self, value):
        """Validate that the token is a proper Expo push token format"""
        if not (value.startswith('ExponentPushToken[') and value.endswith(']')):
            raise serializers.ValidationError(
                "Invalid Expo push token format. Must start with 'ExponentPushToken[' and end with ']'"
            )
        return value

    def create(self, validated_data):
        # Get the user from the request context
        user = self.context["request"].user
        token = validated_data["token"]

        # Use update_or_create to handle new or existing tokens gracefully
        expo_token, created = ExpoDeviceToken.objects.update_or_create(
            user=user,
            token=token,
            defaults={"platform": validated_data["platform"], "is_active": True},
        )
        return expo_token


class SendReservedUserNotificationSerializer(serializers.Serializer):
    """Serializer for sending notifications to users who reserved a show"""

    show_id = serializers.IntegerField(min_value=1)

    def validate_show_id(self, value):
        """Validate that the show exists"""
        if not Show.objects.filter(id=value).exists():
            raise serializers.ValidationError("Show with this ID does not exist.")
        return value


class BulkNotificationSerializer(serializers.Serializer):
    """Serializer for sending bulk notifications to all users"""

    title = serializers.CharField(max_length=100)
    body = serializers.CharField(max_length=200)
    data = serializers.JSONField(
        required=False, help_text="Optional custom data payload")
    notification_type = serializers.ChoiceField(
        choices=[('fcm', 'FCM'), ('expo', 'Expo Push API')],
        default='expo',
        help_text="Which notification service to use"
    )
