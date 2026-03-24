from django.contrib import admin

from otp.models import OTPSettings


@admin.register(OTPSettings)
class OTPSettingsAdmin(admin.ModelAdmin):
    """Admin for global OTP provider toggle."""

    list_display = ("__str__", "provider", "resend_provider", "updated_at")
    readonly_fields = ("updated_at",)

    fieldsets = (
        (
            "Provider Settings",
            {
                "fields": ("provider", "resend_provider"),
                "description": (
                    "Select which SMS provider handles OTP send and resend operations. "
                    "Changes take effect immediately."
                ),
            },
        ),
        (
            "Country Codes",
            {
                "fields": ("supported_country_codes",),
                "description": (
                    "Comma-separated country codes used to parse incoming E.164 phone numbers "
                    "(e.g. <code>254,233,91,27</code>). "
                    "Put longer codes before shorter ones to avoid partial matches "
                    "(e.g. <code>254</code> before <code>25</code>). "
                    "Only affects numbers sent with a leading <code>+</code>."
                ),
            },
        ),
        (
            "Audit",
            {
                "fields": ("updated_at",),
                "classes": ("collapse",),
            },
        ),
    )

    def has_add_permission(self, request):
        """Only allow one instance."""
        return not OTPSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        """Prevent deletion."""
        return False
