from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models
import uuid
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
            raise ValueError('Username must be set')

        extra_fields.setdefault('is_staff', False)
        extra_fields.setdefault('is_superuser', False)
        extra_fields.setdefault('is_active', True)

        user = self.model(username=username, **extra_fields)
        if password:
            user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, username, password=None, **extra_fields):
        """Create and save a superuser"""
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('is_active', True)

        if extra_fields.get('is_staff') is not True:
            raise ValueError('Superuser must have is_staff=True.')
        if extra_fields.get('is_superuser') is not True:
            raise ValueError('Superuser must have is_superuser=True.')

        return self.create_user(username, password, **extra_fields)


class CustomUser(AbstractUser):
    phone_number = models.CharField(max_length=15, unique=True, null=True, blank=True)
    image = models.ImageField(upload_to="profile_images/", blank=True, null=True)
    full_name = models.CharField(null=True, blank=True, max_length=100)
    audio_language = models.ForeignKey(
        Language, null=True, blank=True, related_name="preferred_by_users", on_delete=models.SET_NULL
    )
    date_of_birth = models.DateField(null=True, blank=True)
    notifications_enabled = models.BooleanField(default=True)

    # CMS Access Control
    allow_cms_login = models.BooleanField(
        default=False,
        help_text="Allow this user to access the CMS admin dashboard"
    )

    # Soft delete fields
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)

    # Use custom manager
    objects = CustomUserManager()
    all_objects = models.Manager()  # Access all users including deleted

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
        CustomUser, 
        on_delete=models.CASCADE, 
        related_name='login_history'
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
    
    class Meta:
        ordering = ['-login_time']
        verbose_name = 'Login History'
        verbose_name_plural = 'Login Histories'
        indexes = [
            models.Index(fields=['user', '-login_time']),
            models.Index(fields=['login_time']),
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
