import uuid

from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models
from django.utils import timezone

from language.models import Language


class CustomUserManager(BaseUserManager):
    """Custom manager that excludes soft-deleted users by default"""

    def get_queryset(self):
        return super().get_queryset().filter(is_deleted=False)

    def all_with_deleted(self):
        """Get all users including soft-deleted ones"""
        return super().get_queryset()

    def deleted_only(self):
        """Get only soft-deleted users"""
        return super().get_queryset().filter(is_deleted=True)

    def create_user(self, username, password=None, **extra_fields):
        """Create and save a regular user"""
        if not username:
            raise ValueError("Username must be set")

        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)
        extra_fields.setdefault("is_active", True)

        user = self.model(username=username, **extra_fields)
        if password:
            user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, username, password=None, **extra_fields):
        """Create and save a superuser"""
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")

        return self.create_user(username, password, **extra_fields)


class CustomUser(AbstractUser):
    phone_number = models.CharField(max_length=15, unique=True, null=True, blank=True)
    image = models.ImageField(upload_to="profile_images/", blank=True, null=True)
    full_name = models.CharField(null=True, blank=True, max_length=100)
    audio_language = models.ForeignKey(
        Language,
        null=True,
        blank=True,
        related_name="preferred_by_users",
        on_delete=models.SET_NULL,
    )
    app_language = models.ForeignKey(
        Language,
        null=True,
        blank=True,
        related_name="ui_preferred_by_users",
        on_delete=models.SET_NULL,
        help_text="Preferred app interface (UI) language separate from audio playback language",
    )
    date_of_birth = models.DateField(null=True, blank=True)
    notifications_enabled = models.BooleanField(default=True)

    # User Type - distinguishes app users from CMS users
    USER_TYPE_CHOICES = [
        ("app_user", "App User"),
        ("cms_user", "CMS User"),
    ]
    user_type = models.CharField(
        max_length=20,
        choices=USER_TYPE_CHOICES,
        default="app_user",
        help_text="Type of user - App User for mobile app or CMS User for admin dashboard",
    )

    # CMS Access Control (only applies to cms_user type)
    allow_cms_login = models.BooleanField(
        default=False, help_text="Enable/disable CMS dashboard access for CMS users"
    )

    # Theme preference
    theme_preference = models.CharField(
        max_length=10,
        choices=[("system", "System"), ("light", "Light"), ("dark", "Dark")],
        default="system",
        help_text="User's preferred app theme (light/dark/system)",
    )

    # Soft delete fields
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)

    # Use custom manager
    objects = CustomUserManager()
    all_objects = models.Manager()  # Access all users including deleted

    @property
    def is_cms_user(self):
        """Check if user is a CMS user type"""
        return self.user_type == "cms_user"

    @property
    def is_app_user(self):
        """Check if user is an app user type"""
        return self.user_type == "app_user"

    @property
    def can_access_cms(self):
        """Check if user can currently access CMS.
        Superusers always have access, CMS users need allow_cms_login=True.
        """
        return self.is_superuser or (
            self.user_type == "cms_user" and self.allow_cms_login
        )

    def __str__(self):
        return self.email or self.phone_number or self.username

    def soft_delete(self):
        """Soft delete user by anonymizing data and marking as deleted"""
        # Generate unique anonymized identifiers
        anonymous_id = f"deleted_user_{uuid.uuid4().hex[:8]}"

        # Anonymize personal data
        self.username = anonymous_id
        self.email = f"{anonymous_id}@deleted.local"
        self.phone_number = None
        self.full_name = "Deleted User"
        self.first_name = ""
        self.last_name = ""
        self.image = None

        # Mark as deleted
        self.is_deleted = True
        self.deleted_at = timezone.now()
        self.is_active = False

        self.save()

    def restore(self):
        """Restore a soft-deleted user"""
        self.is_deleted = False
        self.deleted_at = None
        self.is_active = True
        self.save()


class LoginHistory(models.Model):
    """Track user login activities for security and analytics"""

    user = models.ForeignKey(
        CustomUser, on_delete=models.CASCADE, related_name="login_history"
    )
    login_time = models.DateTimeField(auto_now_add=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True)
    device_type = models.CharField(max_length=50, blank=True)  # mobile, desktop, tablet
    browser = models.CharField(max_length=100, blank=True)
    os = models.CharField(max_length=100, blank=True)
    location = models.CharField(max_length=255, blank=True)  # City, Country
    success = models.BooleanField(default=True)
    failure_reason = models.CharField(max_length=255, blank=True)

    # Extended Device Information
    device_make = models.CharField(max_length=100, blank=True)  # Apple, Samsung, Google
    device_model = models.CharField(
        max_length=100, blank=True
    )  # iPhone 14 Pro, Galaxy S23
    device_model_id = models.CharField(max_length=100, blank=True)  # Internal model ID
    device_year = models.IntegerField(null=True, blank=True)  # Device release year

    # Operating System Details
    os_version = models.CharField(max_length=50, blank=True)  # 17.1, 14, etc.
    os_build_id = models.CharField(max_length=100, blank=True)  # Build identifier

    # Screen Properties
    screen_width = models.IntegerField(null=True, blank=True)
    screen_height = models.IntegerField(null=True, blank=True)
    screen_scale = models.FloatField(null=True, blank=True)  # 1x, 2x, 3x
    screen_ppi = models.IntegerField(null=True, blank=True)  # Pixels per inch
    screen_density_bucket = models.CharField(
        max_length=20, blank=True
    )  # hdpi, xhdpi, etc.

    # App Context
    app_version = models.CharField(max_length=20, blank=True)
    app_build_number = models.CharField(max_length=20, blank=True)
    platform = models.CharField(max_length=20, blank=True)  # ios, android

    # Device Capabilities
    is_device = models.BooleanField(default=True)  # vs simulator/emulator
    total_memory = models.BigIntegerField(null=True, blank=True)  # in bytes

    # User Preferences
    notifications_enabled = models.BooleanField(null=True, blank=True)
    user_locale = models.CharField(max_length=20, blank=True)  # en-US, hi-IN
    user_timezone = models.CharField(max_length=50, blank=True)  # Asia/Kolkata

    # Network Information at Login
    network_type = models.CharField(
        max_length=20, blank=True
    )  # wifi, cellular, ethernet
    cellular_generation = models.CharField(max_length=10, blank=True)  # 4g, 5g
    is_connection_expensive = models.BooleanField(default=False)  # cellular = expensive

    class Meta:
        ordering = ["-login_time"]
        verbose_name = "Login History"
        verbose_name_plural = "Login Histories"
        indexes = [
            models.Index(fields=["user", "-login_time"]),
            models.Index(fields=["login_time"]),
            models.Index(fields=["device_make"]),
            models.Index(fields=["platform"]),
            models.Index(fields=["os"]),
        ]

    def __str__(self):
        return f"{self.user.username} - {self.login_time_ist.strftime('%Y-%m-%d %H:%M:%S IST')}"

    @property
    def login_time_ist(self):
        """Convert login time to IST (UTC+5:30)"""
        from datetime import timedelta

        from django.utils import timezone

        if timezone.is_aware(self.login_time):
            # Convert to IST (UTC+5:30)
            ist_offset = timedelta(hours=5, minutes=30)
            return self.login_time + ist_offset
        return self.login_time

    @property
    def device_full_name(self):
        """Get full device name (Make + Model)"""
        if self.device_make and self.device_model:
            return f"{self.device_make} {self.device_model}"
        return self.device_model or self.device_make or "Unknown Device"

    @property
    def os_full_version(self):
        """Get full OS with version"""
        if self.os and self.os_version:
            return f"{self.os} {self.os_version}"
        return self.os or "Unknown OS"

    @property
    def screen_resolution(self):
        """Get screen resolution string"""
        if self.screen_width and self.screen_height:
            return f"{self.screen_width}x{self.screen_height}"
        return "Unknown"


class UserTicket(models.Model):
    """User support ticket tracking system for customer service"""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    # User is optional - for web form submissions without login
    user = models.ForeignKey(
        CustomUser,
        on_delete=models.CASCADE,
        related_name="support_tickets",
        null=True,
        blank=True,
    )

    # Contact information (required for anonymous web submissions)
    name = models.CharField(max_length=255, default="Anonymous")
    phone = models.CharField(max_length=20, blank=True, default="")
    email = models.EmailField()

    ticket_description = models.CharField(max_length=1000)

    # Source tracking - web (static site) or app (mobile app)
    class TicketSource(models.TextChoices):
        WEB = "WEB", "Web"
        APP = "APP", "App"

    source = models.CharField(
        max_length=10, choices=TicketSource.choices, default=TicketSource.APP
    )

    # IP address for rate limiting and abuse prevention
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    resolved_at = models.DateTimeField(null=True, blank=True)

    class TicketStatus(models.TextChoices):
        OPEN = "OPEN", "Open"
        IN_PROGRESS = "IN_PROGRESS", "In Progress"
        RESOLVED = "RESOLVED", "Resolved"
        CLOSED = "CLOSED", "Closed"

    status = models.CharField(
        max_length=20, choices=TicketStatus.choices, default=TicketStatus.OPEN
    )

    issue_category = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "User Ticket"
        verbose_name_plural = "User Tickets"
        indexes = [
            models.Index(fields=["user", "-created_at"]),
            models.Index(fields=["status"]),
            models.Index(fields=["issue_category"]),
            models.Index(fields=["source"]),
            models.Index(fields=["email"]),
        ]

    def __str__(self):
        return f"Ticket {self.id} - {self.name} ({self.source})"


class UserSupportTicketImage(models.Model):
    """Images attached to user support tickets for issue documentation"""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    ticket = models.ForeignKey(
        UserTicket, on_delete=models.CASCADE, related_name="images"
    )

    image = models.ImageField(upload_to="ticket_images/", blank=True, null=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Ticket Image"
        verbose_name_plural = "Ticket Images"

    def __str__(self):
        return f"Image {self.id} for Ticket {self.ticket.id}"


class DemoAccount(models.Model):
    """
    Demo accounts for bypassing OTP validation.

    Used for:
    - App Store / Play Store review submissions
    - QA testing without consuming SMS credits
    - Sales demonstrations
    - Development testing
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    phone_number = models.CharField(
        max_length=20,
        unique=True,
        help_text="Phone number in E.164 format (e.g., +919876543210)",
    )
    name = models.CharField(
        max_length=100,
        help_text="Descriptive label (e.g., 'App Store Reviewer', 'QA Test Account')",
    )
    custom_otp = models.CharField(
        max_length=6,
        blank=True,
        default="",
        help_text="Fixed OTP code. If blank, any OTP is accepted.",
    )
    is_active = models.BooleanField(
        default=True,
        help_text="Toggle to enable/disable demo behavior",
    )
    purpose = models.TextField(
        blank=True,
        default="",
        help_text="Reason for creation (e.g., 'iOS App Store review Jan 2025')",
    )
    notes = models.TextField(
        blank=True,
        default="",
        help_text="Internal notes or special instructions",
    )

    # Audit fields
    created_by = models.ForeignKey(
        CustomUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_demo_accounts",
        help_text="CMS user who created this account",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_by = models.ForeignKey(
        CustomUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_demo_accounts",
        help_text="Last CMS user who modified this account",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Demo Account"
        verbose_name_plural = "Demo Accounts"
        indexes = [
            models.Index(fields=["phone_number"]),
            models.Index(fields=["is_active"]),
        ]

    def __str__(self):
        status = "Active" if self.is_active else "Inactive"
        return f"{self.name} ({self.phone_number}) - {status}"

    def should_bypass_otp(self):
        """Check if this demo account should bypass OTP validation."""
        return self.is_active

    def validate_otp(self, otp_code: str) -> bool:
        """
        Validate OTP for this demo account.

        Returns True if:
        - Account is active AND custom_otp is blank (any OTP accepted)
        - Account is active AND custom_otp matches provided code
        """
        if not self.is_active:
            return False

        if not self.custom_otp:
            # No custom OTP set - accept any OTP
            return True

        return self.custom_otp == otp_code

    @staticmethod
    def normalize_phone_number(phone_number: str) -> str:
        """
        Normalize phone number for comparison.
        Removes '+' prefix and any spaces/dashes.
        """
        if not phone_number:
            return ""
        # Remove common formatting characters
        normalized = phone_number.replace("+", "").replace(" ", "").replace("-", "")
        return normalized
