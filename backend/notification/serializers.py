from rest_framework import serializers

from django.utils import timezone

from contents.models import Episode, Show

from .models import ExpoDeviceToken, FCMDeviceToken


class FCMTokenSerializer(serializers.ModelSerializer):
    class Meta:
        model = FCMDeviceToken
        fields = ["token", "platform"]
        # Disable automatic unique validator so we can perform manual upsert logic.
        extra_kwargs = {
            "token": {"validators": []},
        }

    def create(self, validated_data):
        """
        Upsert semantics:
        - If token exists: reassign user (if different), update platform, reactivate, refresh last_seen_at.
        - Else: create a new token row.
        """
        request = self.context.get("request")
        user = getattr(request, "user", None)
        token = validated_data["token"]
        platform = validated_data.get("platform")

        try:
            obj = FCMDeviceToken.objects.get(token=token)
            changed = False
            if obj.user != user:
                obj.user = user
                changed = True
            if obj.platform != platform:
                obj.platform = platform
                changed = True
            if not obj.is_active:
                obj.is_active = True
                changed = True

            # Always refresh last_seen_at
            obj.last_seen_at = timezone.now()
            if changed:
                obj.save(
                    update_fields=[
                        "user",
                        "platform",
                        "is_active",
                        "last_seen_at",
                        "updated_at",
                    ]
                )
            else:
                obj.save(update_fields=["last_seen_at", "updated_at"])
            return obj
        except FCMDeviceToken.DoesNotExist:
            return FCMDeviceToken.objects.create(
                user=user,
                token=token,
                platform=platform,
                is_active=True,
                last_seen_at=timezone.now(),
            )


class ExpoTokenSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExpoDeviceToken
        fields = ["token", "platform"]

    def validate_token(self, value):
        """Validate that the token is a proper Expo push token format"""
        if not (value.startswith("ExponentPushToken[") and value.endswith("]")):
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


class SendGeneralNotificationSerializer(serializers.Serializer):
    """General notification: title (required), optional subtitle, image_link, episode_id (adds deeplink_path)."""

    title = serializers.CharField(max_length=255)
    subtitle = serializers.CharField(max_length=500, required=False, allow_blank=True)
    image_link = serializers.URLField(required=False, allow_blank=True)
    episode_id = serializers.IntegerField(min_value=1, required=False)

    def validate_episode_id(self, value):
        if value in (None, ""):
            return None
        if not Episode.objects.filter(id=value).exists():
            raise serializers.ValidationError("Episode with this ID does not exist.")
        return value

    def to_fcm_payload(self):
        """Return FCM payload (string values) incl. optional episode deeplink_path."""
        data = {
            "type": "general",
            "title": self.validated_data["title"],
        }

        subtitle = self.validated_data.get("subtitle")
        if subtitle:
            data["subtitle"] = subtitle

        image_link = self.validated_data.get("image_link")
        if image_link:
            data["image_link"] = image_link

        episode_id = self.validated_data.get("episode_id")
        if episode_id:
            # Add episode deeplink
            data["episode_id"] = str(episode_id)
            data["deeplink_path"] = f"video/{episode_id}"

        return data


class BulkNotificationSerializer(serializers.Serializer):
    """Serializer for sending bulk notifications to all users"""

    title = serializers.CharField(max_length=100)
    body = serializers.CharField(max_length=200)
    data = serializers.JSONField(
        required=False, help_text="Optional custom data payload"
    )
    notification_type = serializers.ChoiceField(
        choices=[("fcm", "FCM"), ("expo", "Expo Push API")],
        default="expo",
        help_text="Which notification service to use",
    )
