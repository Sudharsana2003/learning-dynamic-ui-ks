from rest_framework import serializers
from .models import FCMDeviceToken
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


class SendReservedUserNotificationSerializer(serializers.Serializer):
    """Serializer for sending notifications to users who reserved a show"""

    show_id = serializers.IntegerField(min_value=1)

    def validate_show_id(self, value):
        """Validate that the show exists"""
        if not Show.objects.filter(id=value).exists():
            raise serializers.ValidationError("Show with this ID does not exist.")
        return value
