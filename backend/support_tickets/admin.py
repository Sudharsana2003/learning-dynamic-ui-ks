from django.contrib import admin
from django.utils.html import format_html

# Import translation module first to register models
try:
    from . import translation  # noqa: F401
except ImportError:
    pass

from modeltranslation.admin import TranslationAdmin

from .models import (
    FAQ,
    FAQCategory,
    IssueCategory,
    SupportTicket,
    TicketImage,
    TicketMessage,
    TicketStatusHistory,
)


class TicketImageInline(admin.TabularInline):
    """Inline admin for ticket images."""

    model = TicketImage
    extra = 0
    readonly_fields = ["image_preview", "uploaded_at"]
    fields = ["image", "image_preview", "uploaded_at"]

    def image_preview(self, obj):
        """Display image preview in admin."""
        if obj.image:
            return format_html(
                '<img src="{}" style="max-height: 100px; max-width: 200px;" />',
                obj.image.url,
            )
        return "-"

    image_preview.short_description = "Preview"


class TicketMessageInline(admin.TabularInline):
    """Inline admin for ticket messages."""

    model = TicketMessage
    extra = 0
    readonly_fields = ["sender", "sender_type", "created_at"]
    fields = ["sender_type", "sender", "message", "image", "created_at"]


class TicketStatusHistoryInline(admin.TabularInline):
    """Inline admin for ticket status history."""

    model = TicketStatusHistory
    extra = 0
    readonly_fields = ["status", "description", "changed_by", "created_at"]
    fields = ["status", "description", "changed_by", "created_at"]


@admin.register(IssueCategory)
class IssueCategoryAdmin(admin.ModelAdmin):
    """Admin configuration for issue categories."""

    list_display = ["name", "display_order", "is_active", "created_at"]
    list_editable = ["display_order", "is_active"]
    list_filter = ["is_active"]
    search_fields = ["name"]
    ordering = ["display_order", "name"]


@admin.register(SupportTicket)
class SupportTicketAdmin(admin.ModelAdmin):
    """Admin configuration for support tickets."""

    list_display = [
        "feedback_id",
        "name",
        "email",
        "source",
        "issue_category",
        "status",
        "created_at",
        "assigned_agent",
    ]
    list_filter = ["source", "status", "issue_category", "created_at"]
    search_fields = ["feedback_id", "name", "email", "phone", "ticket_description"]
    readonly_fields = [
        "feedback_id",
        "user",
        "source",
        "ip_address",
        "created_at",
        "updated_at",
        "resolved_at",
    ]
    fields = [
        "feedback_id",
        "user",
        "source",
        "name",
        "phone",
        "email",
        "ip_address",
        "issue_category",
        "ticket_description",
        "status",
        "assigned_agent",
        "created_at",
        "updated_at",
        "resolved_at",
    ]
    inlines = [TicketImageInline, TicketMessageInline, TicketStatusHistoryInline]
    actions = ["mark_as_in_progress", "mark_as_resolved", "mark_as_closed"]

    def mark_as_in_progress(self, request, queryset):
        """Mark selected tickets as in progress."""
        from django.utils import timezone

        updated = queryset.update(status="IN_PROGRESS", updated_at=timezone.now())
        self.message_user(request, f"{updated} ticket(s) marked as in progress.")

    mark_as_in_progress.short_description = "Mark as In Progress"

    def mark_as_resolved(self, request, queryset):
        """Mark selected tickets as resolved."""
        from django.utils import timezone

        now = timezone.now()
        updated = queryset.update(status="RESOLVED", resolved_at=now, updated_at=now)
        self.message_user(request, f"{updated} ticket(s) marked as resolved.")

    mark_as_resolved.short_description = "Mark as Resolved"

    def mark_as_closed(self, request, queryset):
        """Mark selected tickets as closed."""
        from django.utils import timezone

        now = timezone.now()
        updated = queryset.update(status="CLOSED", resolved_at=now, updated_at=now)
        self.message_user(request, f"{updated} ticket(s) marked as closed.")

    mark_as_closed.short_description = "Mark as Closed"


@admin.register(TicketImage)
class TicketImageAdmin(admin.ModelAdmin):
    """Admin configuration for ticket images."""

    list_display = ["id", "ticket", "image_thumbnail", "uploaded_at"]
    readonly_fields = ["image_preview", "uploaded_at"]
    search_fields = ["ticket__feedback_id", "ticket__name"]

    def image_thumbnail(self, obj):
        """Display thumbnail in list view."""
        if obj.image:
            return format_html(
                '<img src="{}" style="max-height: 50px; max-width: 100px;" />',
                obj.image.url,
            )
        return "-"

    image_thumbnail.short_description = "Thumbnail"

    def image_preview(self, obj):
        """Display larger preview in detail view."""
        if obj.image:
            return format_html(
                '<img src="{}" style="max-height: 400px; max-width: 600px;" />',
                obj.image.url,
            )
        return "-"

    image_preview.short_description = "Preview"


@admin.register(TicketMessage)
class TicketMessageAdmin(admin.ModelAdmin):
    """Admin configuration for ticket messages."""

    list_display = ["id", "ticket", "sender_type", "sender", "created_at"]
    list_filter = ["sender_type", "created_at"]
    readonly_fields = ["sender", "created_at"]
    search_fields = ["ticket__feedback_id", "message", "sender__username"]


@admin.register(TicketStatusHistory)
class TicketStatusHistoryAdmin(admin.ModelAdmin):
    """Admin configuration for ticket status history."""

    list_display = ["id", "ticket", "status", "changed_by", "created_at"]
    list_filter = ["status", "created_at"]
    readonly_fields = ["created_at"]
    search_fields = ["ticket__feedback_id", "description", "changed_by__username"]


@admin.register(FAQCategory)
class FAQCategoryAdmin(TranslationAdmin):
    """Admin configuration for FAQ categories with multi-language support."""

    list_display = ["name", "display_order", "faq_count", "is_active", "created_at"]
    list_editable = ["display_order", "is_active"]
    list_filter = ["is_active", "created_at"]
    search_fields = ["name"]
    ordering = ["display_order", "name"]
    readonly_fields = ["created_at", "updated_at"]

    fieldsets = (
        (
            "Category Information",
            {
                "fields": ("name", "display_order", "is_active"),
            },
        ),
        (
            "Metadata",
            {
                "fields": ("created_at", "updated_at"),
                "classes": ("collapse",),
            },
        ),
    )

    def formfield_for_dbfield(self, db_field, request, **kwargs):
        """Customize help text for language-specific fields."""
        field = super().formfield_for_dbfield(db_field, request, **kwargs)

        # Language-specific help text for name fields
        help_texts = {
            "name_en": "Category name (e.g., Payment Issues)",
            "name_ta": "வகை பெயர் (உதா., பணம் செலுத்தும் சிக்கல்கள்)",
            "name_te": "వర్గం పేరు (ఉదా., చెల్లింపు సమస్యలు)",
            "name_kn": "ವರ್ಗದ ಹೆಸರು (ಉದಾ., ಪಾವತಿ ಸಮಸ್ಯೆಗಳು)",
            "name_ml": "വിഭാഗത്തിന്റെ പേര് (ഉദാ., പേയ്‌മെന്റ് പ്രശ്നങ്ങൾ)",
        }

        if db_field.name in help_texts and field:
            field.help_text = help_texts[db_field.name]

        return field

    def faq_count(self, obj):
        """Display the number of FAQs in this category."""
        return obj.faqs.count()

    faq_count.short_description = "Active FAQs"


@admin.register(FAQ)
class FAQAdmin(TranslationAdmin):
    """
    Admin configuration for FAQs with multi-language support.

    Translation-enabled fields:
    - question: Translatable in all configured languages
    - answer: Translatable in all configured languages

    Language tabs will appear at the top to switch between languages.
    """

    list_display = [
        "short_question",
        "category",
    ]
    list_filter = ["category"]
    search_fields = ["question", "answer"]
    ordering = ["category", "id"]

    # Group fields for better organization in admin
    fieldsets = (
        (
            "Basic Information",
            {
                "fields": ("category",),
            },
        ),
        (
            "Content (Multi-language)",
            {
                "fields": ("question", "answer"),
                "description": "Use language tabs above to add translations for each language.",
            },
        ),
    )

    # Enable tabbed translation interface
    class Media:
        js = (
            "http://ajax.googleapis.com/ajax/libs/jquery/1.9.1/jquery.min.js",
            "http://ajax.googleapis.com/ajax/libs/jqueryui/1.10.2/jquery-ui.min.js",
            "modeltranslation/js/tabbed_translation_fields.js",
        )
        css = {
            "screen": ("modeltranslation/css/tabbed_translation_fields.css",),
        }

    def short_question(self, obj):
        """Display a shortened version of the question."""
        if len(obj.question) > 60:
            return obj.question[:60] + "..."
        return obj.question

    short_question.short_description = "Question"
