from django.conf import settings
from django.db import models
from django.utils import timezone


class NotificationSettings(models.Model):
    """
    Singleton model for global notification provider configuration.
    Controls which push provider (Expo / FCM) is used for all notification sends.
    """

    PROVIDER_EXPO = "expo"
    PROVIDER_FCM = "fcm"
    PROVIDER_CHOICES = [
        (PROVIDER_EXPO, "Expo Push API"),
        (PROVIDER_FCM, "Firebase Cloud Messaging (FCM)"),
    ]

    provider = models.CharField(
        max_length=20,
        choices=PROVIDER_CHOICES,
        default=PROVIDER_EXPO,
        help_text="Active push notification provider for all send operations",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Notification Settings"
        verbose_name_plural = "Notification Settings"

    def __str__(self):
        return f"Notification Settings (Provider: {self.get_provider_display()})"

    @classmethod
    def get_provider(cls) -> str:
        """Return the currently configured notification provider name."""
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj.provider

    def save(self, *args, **kwargs):
        """Enforce singleton — only one row ever exists."""
        self.pk = 1
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        """Prevent deletion of the singleton."""
        pass


class FCMDeviceToken(models.Model):
    """Store FCM device tokens for push notifications"""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
    )
    token = models.CharField(max_length=512, unique=True)
    platform = models.CharField(max_length=20)
    is_active = models.BooleanField(default=True)
    last_seen_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def touch(self):
        """Update last_seen_at timestamp."""
        self.last_seen_at = timezone.now()
        self.save(update_fields=["last_seen_at", "updated_at"])

    def __str__(self):
        return f"FCM Token for {self.user} ({self.platform})"


# Shared choices reused by both models
_TYPE_CHOICES = [("broadcast", "Broadcast"), ("conditional", "Conditional")]
_CONDITION_CHOICES = [
    ("watched_show", "Watched a Show"),
    ("completed_show", "Completed a Show"),
    ("following_show", "Following a Show"),
    ("user_list", "Specific Users"),
]


class NotificationQueue(models.Model):
    """
    Active scheduled notifications waiting in Azure Queue.
    Deleted when the notification is delivered OR cancelled.
    """

    TYPE_BROADCAST = "broadcast"
    TYPE_CONDITIONAL = "conditional"
    TYPE_CHOICES = _TYPE_CHOICES
    CONDITION_CHOICES = _CONDITION_CHOICES

    notification_type = models.CharField(max_length=20, choices=TYPE_CHOICES)
    condition_type = models.CharField(
        max_length=20, choices=CONDITION_CHOICES, null=True, blank=True
    )

    title = models.CharField(max_length=255)
    body = models.TextField()
    image_link = models.URLField(null=True, blank=True)

    show_id = models.IntegerField(null=True, blank=True)
    show_title = models.CharField(max_length=255, null=True, blank=True)
    target_user_count = models.IntegerField(default=0)

    # Azure Queue handles — [{message_id, pop_receipt}, ...] — one per batch
    queue_handles = models.JSONField(default=list)

    scheduled_at = models.DateTimeField()
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="notification_queues",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["scheduled_at"]
        indexes = [
            models.Index(fields=["scheduled_at"]),
        ]

    def __str__(self):
        return f"[Queued] {self.title} → {self.scheduled_at:%Y-%m-%d %H:%M}"


class NotificationLog(models.Model):
    """
    Completed notification history — sent, failed, or cancelled.
    Immediate sends are logged directly; scheduled ones move here after processing.
    """

    TYPE_BROADCAST = "broadcast"
    TYPE_CONDITIONAL = "conditional"
    TYPE_CHOICES = _TYPE_CHOICES
    CONDITION_CHOICES = _CONDITION_CHOICES

    STATUS_SENT = "sent"
    STATUS_FAILED = "failed"
    STATUS_CANCELLED = "cancelled"
    STATUS_CHOICES = [
        (STATUS_SENT, "Sent"),
        (STATUS_FAILED, "Failed"),
        (STATUS_CANCELLED, "Cancelled"),
    ]

    notification_type = models.CharField(max_length=20, choices=TYPE_CHOICES)
    condition_type = models.CharField(
        max_length=20, choices=CONDITION_CHOICES, null=True, blank=True
    )

    title = models.CharField(max_length=255)
    body = models.TextField()
    image_link = models.URLField(null=True, blank=True)

    show_id = models.IntegerField(null=True, blank=True)
    show_title = models.CharField(max_length=255, null=True, blank=True)
    target_user_count = models.IntegerField(default=0)
    sent_count = models.IntegerField(null=True, blank=True)

    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_SENT
    )

    # Populated if this was originally scheduled
    scheduled_at = models.DateTimeField(null=True, blank=True)

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="notification_logs",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["-created_at"]),
            models.Index(fields=["status"]),
            models.Index(fields=["notification_type"]),
        ]

    def __str__(self):
        return f"[{self.get_status_display()}] {self.title} ({self.created_at:%Y-%m-%d %H:%M})"


class ExpoDeviceToken(models.Model):
    """Store Expo push tokens for push notifications via Expo Push API"""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    token = models.TextField(
        help_text="Expo push token starting with ExponentPushToken[...]"
    )
    platform = models.CharField(
        max_length=20, choices=[("ios", "iOS"), ("android", "Android")]
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("user", "token")
        indexes = [
            models.Index(fields=["is_active"]),
            models.Index(fields=["user", "is_active"]),
        ]

    def __str__(self):
        return f"Expo Token for {self.user} ({self.platform})"

    def is_valid_expo_token(self):
        """Validate that the token is a proper Expo push token format"""
        return self.token.startswith("ExponentPushToken[") and self.token.endswith("]")
