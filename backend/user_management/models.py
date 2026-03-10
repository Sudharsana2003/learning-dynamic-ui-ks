import uuid

from simple_history.models import HistoricalRecords

from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import IntegrityError, models, transaction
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
    date_of_birth = models.DateField(null=True, blank=True)

    LOGIN_BY_CHOICES = [
        ("phone", "Phone Number"),
        ("apple", "Apple"),
        ("google", "Google"),
        ("email", "Email"),
    ]
    login_by = models.CharField(
        max_length=20, choices=LOGIN_BY_CHOICES, default="phone"
    )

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

    # Referral system fields
    referral_code = models.CharField(
        max_length=10,
        unique=True,
        db_index=True,
        null=True,
        help_text="User's unique referral code for sharing",
    )
    referred_by_code = models.CharField(
        max_length=10,
        blank=True,
        null=True,
        help_text="Referral code used during signup (if any)",
    )

    # Soft delete fields
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)

    # Use custom manager
    objects = CustomUserManager()
    all_objects = models.Manager()  # Access all users including deleted
    history = HistoricalRecords()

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

    @property
    def pref(self):
        """Shortcut to get or create the UserPreference instance."""
        try:
            return self.preference
        except UserPreference.DoesNotExist:
            try:
                with transaction.atomic():
                    pref, _ = UserPreference.objects.get_or_create(user=self)
                    return pref
            except IntegrityError:
                # Another request created it concurrently
                return UserPreference.objects.get(user=self)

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


class UserPreference(models.Model):
    """
    User preferences separated from the CustomUser model.
    OneToOne relationship using the user's PK as primary key.
    """

    user = models.OneToOneField(
        CustomUser,
        on_delete=models.CASCADE,
        related_name="preference",
        primary_key=True,
    )
    audio_language = models.ForeignKey(
        Language,
        null=True,
        blank=True,
        related_name="preferred_audio_by",
        on_delete=models.SET_NULL,
    )
    app_language = models.ForeignKey(
        Language,
        null=True,
        blank=True,
        related_name="preferred_ui_by",
        on_delete=models.SET_NULL,
        help_text="Preferred app interface (UI) language",
    )
    theme_preference = models.CharField(
        max_length=10,
        choices=[("system", "System"), ("light", "Light"), ("dark", "Dark")],
        default="system",
    )
    notifications_enabled = models.BooleanField(default=True)
    auto_unlock_enabled = models.BooleanField(
        default=False,
        help_text="Automatically unlock and play next locked episode during autoplay",
    )
    auto_scroll_enabled = models.BooleanField(
        default=True,
        help_text="Automatically scroll to the next episode when the current one ends",
    )

    history = HistoricalRecords()

    class Meta:
        verbose_name = "User Preference"
        verbose_name_plural = "User Preferences"

    def __str__(self):
        return f"Preferences for {self.user}"


class AppleAuthProfile(models.Model):
    """Stores Apple Sign-In specific data for a user."""

    user = models.OneToOneField(
        CustomUser, on_delete=models.CASCADE, related_name="apple_profile"
    )
    apple_id = models.CharField(max_length=255, unique=True)
    email = models.CharField(max_length=255, blank=True)
    full_name = models.CharField(max_length=100, blank=True)
    real_user_status = models.CharField(max_length=20, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Apple Auth Profile"
        verbose_name_plural = "Apple Auth Profiles"

    def __str__(self):
        return f"Apple profile for {self.user}"


class GoogleAuthProfile(models.Model):
    """Stores Google Sign-In specific data for a user."""

    user = models.OneToOneField(
        CustomUser, on_delete=models.CASCADE, related_name="google_profile"
    )
    google_id = models.CharField(max_length=255, unique=True)
    email = models.CharField(max_length=255, blank=True)
    full_name = models.CharField(max_length=100, blank=True)
    picture_url = models.URLField(max_length=500, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Google Auth Profile"
        verbose_name_plural = "Google Auth Profiles"

    def __str__(self):
        return f"Google profile for {self.user}"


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


class AppVersionConfig(models.Model):
    """
    Configuration for app version management and update prompts.

    Manages three version thresholds:
    - Latest version: Recommended version for all users
    - Dismissable update version: Users below this see dismissable update prompt
    - Force update version: Users below this see non-dismissable update prompt (must update)
    """

    PLATFORM_CHOICES = [
        ("android", "Android"),
        ("ios", "iOS"),
    ]

    platform = models.CharField(
        max_length=20,
        choices=PLATFORM_CHOICES,
        unique=True,
        help_text="Platform this configuration applies to",
    )

    # Version thresholds
    latest_version = models.CharField(
        max_length=20, help_text="Latest available app version (e.g., 0.0.3)"
    )

    min_dismissable_version = models.CharField(
        max_length=20,
        help_text="Minimum version to show dismissable update prompt. Users below this see a dismissable prompt.",
    )

    min_force_update_version = models.CharField(
        max_length=20,
        help_text="Minimum version to show non-dismissable update prompt. Users below this MUST update.",
    )
    # Active status
    is_active = models.BooleanField(
        default=True, help_text="Enable/disable version checking for this platform"
    )

    # Metadata
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey(
        CustomUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="version_configs_updated",
        help_text="Admin user who last updated this configuration",
    )

    class Meta:
        verbose_name = "App Version Configuration"
        verbose_name_plural = "App Version Configurations"
        ordering = ["platform"]

    def __str__(self):
        return f"{self.get_platform_display()} - Latest: {self.latest_version}"

    def compare_versions(self, user_version):
        """
        Compare user's version with configured thresholds.

        Returns:
            dict: {
                'needs_update': bool,
                'update_type': 'none' | 'dismissable' | 'force',
                'latest_version': str,
            }
        """
        if not user_version:
            return {
                "needs_update": True,
                "update_type": "force",
                "latest_version": self.latest_version,
            }

        # Parse versions (assuming semantic versioning like 0.0.3)
        def parse_version(version_str):
            try:
                parts = version_str.split(".")
                return tuple(int(part) for part in parts)
            except (ValueError, AttributeError):
                return (0, 0, 0)

        user_ver = parse_version(user_version)
        min_dismissable_ver = parse_version(self.min_dismissable_version)
        min_force_ver = parse_version(self.min_force_update_version)

        # Force update required
        if user_ver < min_force_ver:
            return {
                "needs_update": True,
                "update_type": "force",
                "latest_version": self.latest_version,
            }

        # Dismissable update available
        elif user_ver < min_dismissable_ver:
            return {
                "needs_update": True,
                "update_type": "dismissable",
                "latest_version": self.latest_version,
            }

        # User is on latest or acceptable version
        else:
            return {
                "needs_update": False,
                "update_type": "none",
                "latest_version": self.latest_version,
            }
