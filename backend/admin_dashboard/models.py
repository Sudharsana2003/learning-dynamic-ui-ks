"""
Admin Dashboard Models
Role-based access control for the CMS admin dashboard
"""

from simple_history.models import HistoricalRecords

from django.conf import settings
from django.db import models


class CMSRole(models.Model):
    """
    Role model for CMS access control with granular permissions
    Supports 16 different role types across 5 modules
    """

    # Role Types
    SUPER_ADMIN = "super_admin"
    CONTENT_ADMIN = "content_admin"
    CONTENT_MANAGER = "content_manager"
    CONTENT_READER = "content_reader"
    USER_ADMIN = "user_admin"
    USER_MANAGER = "user_manager"
    USER_READER = "user_reader"
    COIN_ADMIN = "coin_admin"
    COIN_MANAGER = "coin_manager"
    COIN_READER = "coin_reader"
    REVENUE_ADMIN = "revenue_admin"
    REVENUE_MANAGER = "revenue_manager"
    REVENUE_READER = "revenue_reader"
    SUPPORT_ADMIN = "support_admin"
    SUPPORT_MANAGER = "support_manager"
    SUPPORT_READER = "support_reader"

    ROLE_CHOICES = [
        (SUPER_ADMIN, "Super Admin"),
        (CONTENT_ADMIN, "Content Admin (CRUD)"),
        (CONTENT_MANAGER, "Content Manager (CR)"),
        (CONTENT_READER, "Content Reader (R)"),
        (USER_ADMIN, "User Admin (CRUD)"),
        (USER_MANAGER, "User Manager (CR)"),
        (USER_READER, "User Reader (R)"),
        (COIN_ADMIN, "Coin Admin (CRUD)"),
        (COIN_MANAGER, "Coin Manager (CR)"),
        (COIN_READER, "Coin Reader (R)"),
        (REVENUE_ADMIN, "Revenue Admin (CRUD)"),
        (REVENUE_MANAGER, "Revenue Manager (CR)"),
        (REVENUE_READER, "Revenue Reader (R)"),
        (SUPPORT_ADMIN, "Support Admin (CRUD)"),
        (SUPPORT_MANAGER, "Support Manager (CR)"),
        (SUPPORT_READER, "Support Reader (R)"),
    ]

    name = models.CharField(max_length=50, choices=ROLE_CHOICES, unique=True)
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Permission flags
    can_create = models.BooleanField(default=False)
    can_read = models.BooleanField(default=True)
    can_update = models.BooleanField(default=False)
    can_delete = models.BooleanField(default=False)
    history = HistoricalRecords()

    class Meta:
        verbose_name = "CMS Role"
        verbose_name_plural = "CMS Roles"
        ordering = ["name"]

    def __str__(self):
        return self.get_name_display()

    def save(self, *args, **kwargs):
        """Auto-set permissions based on role type"""
        if not self.pk:  # Only on creation
            if "admin" in self.name:
                # Admin roles have full CRUD
                self.can_create = True
                self.can_read = True
                self.can_update = True
                self.can_delete = True
            elif "manager" in self.name:
                # Manager roles have CR (Create, Read)
                self.can_create = True
                self.can_read = True
                self.can_update = False
                self.can_delete = False
            elif "reader" in self.name:
                # Reader roles have R (Read only)
                self.can_create = False
                self.can_read = True
                self.can_update = False
                self.can_delete = False
            elif self.name == self.SUPER_ADMIN:
                # Super admin has everything
                self.can_create = True
                self.can_read = True
                self.can_update = True
                self.can_delete = True

        super().save(*args, **kwargs)


class UserCMSRole(models.Model):
    """
    Many-to-Many relationship between Users and CMS Roles
    Allows users to have multiple roles across different modules
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="cms_roles"
    )
    role = models.ForeignKey(
        CMSRole, on_delete=models.CASCADE, related_name="user_assignments"
    )
    assigned_at = models.DateTimeField(auto_now_add=True)
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="role_assignments_made",
    )

    class Meta:
        verbose_name = "User CMS Role"
        verbose_name_plural = "User CMS Roles"
        unique_together = ("user", "role")
        ordering = ["-assigned_at"]

    def __str__(self):
        return f"{self.user.username} - {self.role.get_name_display()}"
