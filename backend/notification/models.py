from django.db import models
from django.conf import settings


class FCMDeviceToken(models.Model):
    """Store FCM device tokens for push notifications"""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    token = models.TextField()
    platform = models.CharField(max_length=20)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ('user', 'token')

    def __str__(self):
        return f"FCM Token for {self.user} ({self.platform})"


class ExpoDeviceToken(models.Model):
    """Store Expo push tokens for push notifications via Expo Push API"""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    token = models.TextField(
        help_text="Expo push token starting with ExponentPushToken[...]")
    platform = models.CharField(max_length=20, choices=[
                                ('ios', 'iOS'), ('android', 'Android')])
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ('user', 'token')
        indexes = [
            models.Index(fields=['is_active']),
            models.Index(fields=['user', 'is_active']),
        ]

    def __str__(self):
        return f"Expo Token for {self.user} ({self.platform})"

    def is_valid_expo_token(self):
        """Validate that the token is a proper Expo push token format"""
        return self.token.startswith('ExponentPushToken[') and self.token.endswith(']')
