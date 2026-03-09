"""
Django admin configuration for core models.
"""

from django.contrib import admin

from core.history_admin import RestrictedHistoryAdmin

from .models import ConfigRule, FeatureFlag


@admin.register(FeatureFlag)
class FeatureFlagAdmin(RestrictedHistoryAdmin):
    """Admin interface for FeatureFlag model."""

    history_list_display = ["key", "enabled", "scope"]
    list_display = [
        "key",
        "enabled",
        "scope",
        "allow_posthog_override",
        "updated_at",
    ]
    list_filter = ["enabled", "scope", "allow_posthog_override"]
    search_fields = ["key", "description"]
    readonly_fields = ["created_at", "updated_at"]
    ordering = ["key"]

    fieldsets = [
        (
            None,
            {
                "fields": ["key", "description", "enabled"],
            },
        ),
        (
            "Configuration",
            {
                "fields": ["scope", "allow_posthog_override"],
            },
        ),
        (
            "Timestamps",
            {
                "fields": ["created_at", "updated_at"],
                "classes": ["collapse"],
            },
        ),
    ]


@admin.register(ConfigRule)
class ConfigRuleAdmin(admin.ModelAdmin):
    """Admin interface for ConfigRule model."""

    list_display = [
        "key",
        "value_type",
        "value",
        "scope",
        "category",
        "updated_at",
    ]
    list_filter = ["value_type", "scope", "category"]
    search_fields = ["key", "description", "category"]
    readonly_fields = ["created_at", "updated_at"]
    ordering = ["category", "key"]

    fieldsets = [
        (
            None,
            {
                "fields": ["key", "description", "category"],
            },
        ),
        (
            "Value",
            {
                "fields": ["value", "value_type"],
            },
        ),
        (
            "Scope",
            {
                "fields": ["scope"],
            },
        ),
        (
            "Timestamps",
            {
                "fields": ["created_at", "updated_at"],
                "classes": ["collapse"],
            },
        ),
    ]
