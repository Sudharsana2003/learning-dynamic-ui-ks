from django.contrib.auth import get_user_model
from django.db import models

User = get_user_model()


class IssueCategory(models.Model):
    """Model for issue categories."""

    name = models.CharField(
        max_length=100,
        unique=True,
        help_text="Category name (e.g., Account Issue, Payment Issue)",
    )
    display_order = models.IntegerField(
        default=0, help_text="Order in which to display this category"
    )
    is_active = models.BooleanField(
        default=True, help_text="Whether this category is currently active"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["display_order", "name"]
        verbose_name_plural = "Issue categories"

    def __str__(self):
        return self.name


class SupportTicket(models.Model):
    """
    Unified model for support tickets from both web and app sources.

    - APP source: Requires authenticated user, optional contact fields
    - WEB source: Anonymous submissions, requires contact fields (name, phone, email)
    """

    STATUS_CHOICES = [
        ("OPEN", "Open"),
        ("IN_PROGRESS", "In Progress"),
        ("RESOLVED", "Resolved"),
        ("CLOSED", "Closed"),
    ]

    SOURCE_CHOICES = [
        ("WEB", "Web"),
        ("APP", "App"),
    ]

    # User Info (optional for web submissions)
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="support_tickets",
        null=True,
        blank=True,
        help_text="User who submitted the ticket (required for APP, optional for WEB)",
    )

    # Contact Information (required for web submissions, auto-filled for app)
    name = models.CharField(
        max_length=255,
        default="Anonymous",
        help_text="Contact name for this ticket",
    )
    phone = models.CharField(
        max_length=20,
        blank=True,
        default="",
        help_text="Contact phone number",
    )
    email = models.EmailField(help_text="Contact email for this ticket")

    # Source tracking
    source = models.CharField(
        max_length=10,
        choices=SOURCE_CHOICES,
        default="APP",
        help_text="Source of the ticket submission (Web or App)",
    )

    # IP address for rate limiting and abuse prevention
    ip_address = models.GenericIPAddressField(
        null=True,
        blank=True,
        help_text="IP address of the ticket submitter",
    )

    # Ticket Content
    feedback_id = models.CharField(
        max_length=32,
        unique=True,
        null=True,
        blank=True,
        db_index=True,
        help_text="Unique feedback ID for public usage (e.g., TCK-2026-000001)",
    )
    issue_category = models.ForeignKey(
        IssueCategory,
        on_delete=models.PROTECT,
        related_name="tickets",
        null=True,
        blank=True,
        help_text="Category of the issue (optional for web submissions)",
    )
    ticket_description = models.TextField(help_text="Detailed description of the issue")

    # Status and Assignment
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="OPEN",
        help_text="Current status of the ticket",
    )
    assigned_agent = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_tickets",
        help_text="Support agent assigned to this ticket",
    )

    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Support Ticket"
        verbose_name_plural = "Support Tickets"
        indexes = [
            models.Index(fields=["-created_at"]),
            models.Index(fields=["user", "-created_at"]),
            models.Index(fields=["status"]),
            models.Index(fields=["source"]),
            models.Index(fields=["feedback_id"]),
            models.Index(fields=["email"]),
        ]

    def __str__(self):
        if self.feedback_id:
            return f"{self.feedback_id} - {self.name} ({self.source})"
        return f"Ticket #{self.id} - {self.name} ({self.source})"

    def save(self, *args, **kwargs):
        from django.utils import timezone

        is_new = self.pk is None

        # Auto-set resolved_at when status changes to RESOLVED or CLOSED
        if self.status in ["RESOLVED", "CLOSED"] and not self.resolved_at:
            self.resolved_at = timezone.now()

        # Auto-fill contact info from user for APP source if not provided
        if self.user and self.source == "APP":
            if not self.email or self.email == "":
                self.email = self.user.email or ""
            if not self.name or self.name == "Anonymous":
                self.name = (
                    self.user.full_name
                    or self.user.get_full_name()
                    or self.user.username
                )
            if not self.phone or self.phone == "":
                self.phone = getattr(self.user, "phone_number", "") or ""

        super().save(*args, **kwargs)

        # After we have an ID, generate feedback_id once
        if is_new and not self.feedback_id:
            year = timezone.now().year
            self.feedback_id = f"TCK-{year}-{self.id:06d}"
            # update only this field to avoid recursion
            super().save(update_fields=["feedback_id"])


class TicketImage(models.Model):
    """Model for images attached to support tickets."""

    ticket = models.ForeignKey(
        SupportTicket,
        on_delete=models.CASCADE,
        related_name="images",
        help_text="Ticket this image belongs to",
    )
    image = models.ImageField(
        upload_to="support_tickets/images/%Y/%m/%d/",
        help_text="Screenshot or image attached to ticket",
    )
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["uploaded_at"]
        verbose_name = "Ticket Image"
        verbose_name_plural = "Ticket Images"

    def __str__(self):
        return f"Image for {self.ticket}"

    @property
    def image_url(self):
        """Return the full URL of the image."""
        if self.image:
            return self.image.url
        return None


class TicketMessage(models.Model):
    """Model for messages/comments in ticket chat."""

    SENDER_TYPE_CHOICES = [
        ("USER", "User"),
        ("SUPPORT", "Support"),
    ]

    ticket = models.ForeignKey(
        SupportTicket,
        on_delete=models.CASCADE,
        related_name="messages",
        help_text="Ticket this message belongs to",
    )
    sender = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="ticket_messages",
        help_text="User who sent the message",
    )
    sender_type = models.CharField(
        max_length=10, choices=SENDER_TYPE_CHOICES, help_text="Type of sender"
    )
    message = models.TextField(blank=True, help_text="Message content")
    image = models.ImageField(
        upload_to="support_tickets/chat_images/%Y/%m/%d/",
        null=True,
        blank=True,
        help_text="Optional image attachment",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        verbose_name = "Ticket Message"
        verbose_name_plural = "Ticket Messages"
        indexes = [
            models.Index(fields=["ticket", "created_at"]),
        ]

    def __str__(self):
        return f"Message from {self.sender_type} on {self.ticket}"

    @property
    def image_url(self):
        """Return the full URL of the image."""
        if self.image:
            return self.image.url
        return None


class TicketStatusHistory(models.Model):
    """Model to track status changes and timeline of a ticket."""

    ticket = models.ForeignKey(
        SupportTicket,
        on_delete=models.CASCADE,
        related_name="status_history",
        help_text="Ticket this status change belongs to",
    )
    status = models.CharField(max_length=20, help_text="Status at this point in time")
    description = models.TextField(help_text="Description of the status change")
    changed_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="ticket_status_changes",
        help_text="User who made the status change",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        verbose_name = "Ticket Status History"
        verbose_name_plural = "Ticket Status Histories"
        indexes = [
            models.Index(fields=["ticket", "created_at"]),
        ]

    def __str__(self):
        return f"Status {self.status} for {self.ticket}"


class FAQCategory(models.Model):
    """Model for FAQ categories with multi-language support."""

    name = models.CharField(
        max_length=100,
        help_text="Category name",
    )
    display_order = models.IntegerField(
        default=0, help_text="Order in which to display this category"
    )
    is_active = models.BooleanField(
        default=True, help_text="Whether this category is currently active"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["display_order", "name"]
        verbose_name = "FAQ Category"
        verbose_name_plural = "FAQ Categories"

    def __str__(self):
        return self.name


class FAQ(models.Model):
    """Model for FAQs with multi-language question and answer support."""

    category = models.ForeignKey(
        FAQCategory,
        on_delete=models.CASCADE,
        related_name="faqs",
        help_text="Category this FAQ belongs to",
    )
    question = models.TextField(help_text="FAQ question")
    answer = models.TextField(help_text="FAQ answer")

    class Meta:
        ordering = ["category", "id"]
        verbose_name = "FAQ"
        verbose_name_plural = "FAQs"
        indexes = [
            models.Index(fields=["category", "id"]),
        ]

    def __str__(self):
        return f"{self.category.name}: {self.question[:50]}"
