from datetime import timedelta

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


class SendGeneralNotificationSerializer(serializers.Serializer):
    """General notification: title (required), optional subtitle, image_link, episode_id (adds deeplink_path)."""

    title = serializers.CharField(max_length=255)
    subtitle = serializers.CharField(max_length=500, required=False, allow_blank=True)
    image_link = serializers.URLField(required=False, allow_blank=True)
    episode_id = serializers.IntegerField(min_value=1, required=False)
    scheduled_at = serializers.DateTimeField(required=False, allow_null=True)

    def validate_scheduled_at(self, value):
        if value is None:
            return value
        now = timezone.now()
        if value <= now:
            raise serializers.ValidationError("Scheduled time must be in the future.")
        if value > now + timedelta(days=7):
            raise serializers.ValidationError(
                "Cannot schedule more than 7 days in advance."
            )
        return value

    def validate_episode_id(self, value):
        if value in (None, ""):
            return None
        if not Episode.objects.filter(id=value).exists():
            raise serializers.ValidationError("Episode with this ID does not exist.")
        return value


class ConditionalNotificationSerializer(serializers.Serializer):
    """
    Condition-based notification.
    condition_type determines which audience to resolve:
      - watched_show    : users who watched ≥1 episode of show_id
      - completed_show  : users who completed all active episodes of show_id
      - following_show  : users who bookmarked show_id
      - user_list       : explicit list of user_ids
    """

    CONDITION_CHOICES = [
        ("watched_show", "Watched a Show"),
        ("completed_show", "Completed a Show"),
        ("following_show", "Following a Show"),
        ("user_list", "Specific Users"),
    ]

    condition_type = serializers.ChoiceField(choices=CONDITION_CHOICES)
    show_id = serializers.IntegerField(min_value=1, required=False)
    user_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        allow_empty=False,
    )
    title = serializers.CharField(max_length=255)
    subtitle = serializers.CharField(max_length=500, required=False, allow_blank=True)
    image_link = serializers.URLField(required=False, allow_blank=True)
    scheduled_at = serializers.DateTimeField(required=False, allow_null=True)

    def validate(self, data):
        condition = data.get("condition_type")
        if condition in ("watched_show", "completed_show", "following_show"):
            if not data.get("show_id"):
                raise serializers.ValidationError(
                    {"show_id": "show_id is required for this condition type."}
                )
            if not Show.objects.filter(id=data["show_id"]).exists():
                raise serializers.ValidationError({"show_id": "Show not found."})
        elif condition == "user_list":
            if not data.get("user_ids"):
                raise serializers.ValidationError(
                    {"user_ids": "user_ids is required for user_list condition."}
                )
            from django.contrib.auth import get_user_model

            User = get_user_model()
            existing_ids = set(
                User.objects.filter(id__in=data["user_ids"]).values_list(
                    "id", flat=True
                )
            )
            missing = set(data["user_ids"]) - existing_ids
            if missing:
                raise serializers.ValidationError(
                    {"user_ids": f"Users not found: {sorted(missing)}"}
                )
        return data

    def validate_scheduled_at(self, value):
        if value is None:
            return value
        now = timezone.now()
        if value <= now:
            raise serializers.ValidationError("Scheduled time must be in the future.")
        if value > now + timedelta(days=7):
            raise serializers.ValidationError(
                "Cannot schedule more than 7 days in advance."
            )
        return value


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
