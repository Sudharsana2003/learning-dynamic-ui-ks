from django.db import models


class OTPSettings(models.Model):
    """
    Singleton model for global OTP provider configuration.
    Controls which SMS provider is used for sending and verifying OTPs.
    """

    PROVIDER_CHOICES = [
        ("message_central", "Message Central"),
        ("twilio_verify", "Twilio Verify"),
    ]

    provider = models.CharField(
        max_length=50,
        choices=PROVIDER_CHOICES,
        default="message_central",
        help_text="SMS provider used for the initial OTP send",
    )
    resend_provider = models.CharField(
        max_length=50,
        choices=PROVIDER_CHOICES,
        default="message_central",
        help_text="SMS provider used when the user requests an OTP resend",
    )
    supported_country_codes = models.TextField(
        default="254,233,91,27",
        help_text=(
            "Comma-separated country codes used to parse E.164 phone numbers "
            "(e.g. '91,254,233,27'). Longer codes must come first to match correctly. "
            "Only applies when the phone number starts with '+'."
        ),
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "OTP Settings"
        verbose_name_plural = "OTP Settings"

    def __str__(self):
        return f"OTP Settings (Send: {self.get_provider_display()}, Resend: {self.get_resend_provider_display()})"

    @classmethod
    def get_provider(cls):
        """Get the configured SMS provider for initial OTP sends."""
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj.provider

    @classmethod
    def get_resend_provider(cls):
        """Get the configured SMS provider for OTP resends."""
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj.resend_provider

    @classmethod
    def get_country_codes(cls) -> list[str]:
        """Return the list of supported country codes ordered as stored."""
        obj, _ = cls.objects.get_or_create(pk=1)
        return [c.strip() for c in obj.supported_country_codes.split(",") if c.strip()]

    def save(self, *args, **kwargs):
        """Enforce singleton — only one row ever exists."""
        self.pk = 1
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        """Prevent deletion of the singleton."""
