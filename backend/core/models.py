"""
Core models for application-wide configuration.
"""

from simple_history.models import HistoricalRecords

from django.db import models


class ScopeMixin:
    """Mixin providing common scope choices for FeatureFlag and ConfigRule."""

    SCOPE_GLOBAL = "global"
    SCOPE_DEMO_ONLY = "demo_only"
    SCOPE_NON_DEMO = "non_demo"

    SCOPE_CHOICES = [
        (SCOPE_GLOBAL, "Global - All users"),
        (SCOPE_DEMO_ONLY, "Demo only - Demo phone users"),
        (SCOPE_NON_DEMO, "Non-demo - All except demo users"),
    ]


class FeatureFlag(ScopeMixin, models.Model):
    """
    Feature flag model for controlling application behavior.
    Supports global flags, demo-only flags, and PostHog override capability.
    """

    SCOPE_GLOBAL = "global"
    SCOPE_DEMO_ONLY = "demo_only"
    SCOPE_NON_DEMO = "non_demo"

    SCOPE_CHOICES = [
        (SCOPE_GLOBAL, "Global - All users"),
        (SCOPE_DEMO_ONLY, "Demo only - Demo phone users"),
        (SCOPE_NON_DEMO, "Non-demo - All except demo users"),
    ]

    key = models.CharField(
        max_length=100,
        unique=True,
        db_index=True,
        help_text="Unique identifier for the flag (e.g., 'app_integrity_strict_mode')",
    )
    enabled = models.BooleanField(
        default=False, help_text="Whether the feature is enabled"
    )
    description = models.TextField(
        blank=True, help_text="Description of what this flag controls"
    )
    scope = models.CharField(
        max_length=20,
        choices=SCOPE_CHOICES,
        default=SCOPE_GLOBAL,
        help_text="Which users this flag applies to",
    )
    allow_posthog_override = models.BooleanField(
        default=True,
        help_text="Allow PostHog feature flags to override this value per-user",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    history = HistoricalRecords()

    class Meta:
        verbose_name = "Feature Flag"
        verbose_name_plural = "Feature Flags"
        ordering = ["key"]

    def __str__(self):
        status = "ON" if self.enabled else "OFF"
        return f"{self.key} ({status})"

    def get_scope_display_short(self):
        """Return a shorter scope display for UI."""
        if self.scope == self.SCOPE_GLOBAL:
            return "Global"
        elif self.scope == self.SCOPE_DEMO_ONLY:
            return "Demo Only"
        elif self.scope == self.SCOPE_NON_DEMO:
            return "Non-Demo"
        return self.scope


class ConfigRule(ScopeMixin, models.Model):
    """
    Runtime configuration rules with typed values and scoping.
    Allows dynamic configuration of application behavior without code changes.
    """

    TYPE_INTEGER = "integer"
    TYPE_FLOAT = "float"
    TYPE_STRING = "string"
    TYPE_JSON = "json"
    TYPE_BOOLEAN = "boolean"

    TYPE_CHOICES = [
        (TYPE_INTEGER, "Integer"),
        (TYPE_FLOAT, "Decimal"),
        (TYPE_STRING, "String"),
        (TYPE_JSON, "JSON"),
        (TYPE_BOOLEAN, "Boolean"),
    ]

    SCOPE_GLOBAL = "global"
    SCOPE_DEMO_ONLY = "demo_only"
    SCOPE_NON_DEMO = "non_demo"

    SCOPE_CHOICES = [
        (SCOPE_GLOBAL, "Global - All users"),
        (SCOPE_DEMO_ONLY, "Demo only"),
        (SCOPE_NON_DEMO, "Non-demo only"),
    ]

    key = models.CharField(
        max_length=100,
        unique=True,
        db_index=True,
        help_text="Unique identifier for the config (e.g., 'app_integrity_risk_high_threshold')",
    )
    value = models.TextField(help_text="JSON-serialized value")
    value_type = models.CharField(
        max_length=20,
        choices=TYPE_CHOICES,
        help_text="Data type of the value",
    )
    scope = models.CharField(
        max_length=20,
        choices=SCOPE_CHOICES,
        default=SCOPE_GLOBAL,
        help_text="Which users this config applies to",
    )
    description = models.TextField(
        blank=True,
        help_text="Description of what this config controls",
    )
    category = models.CharField(
        max_length=50,
        blank=True,
        db_index=True,
        help_text="Category for grouping (e.g., 'app_integrity', 'performance')",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Config Rule"
        verbose_name_plural = "Config Rules"
        ordering = ["category", "key"]

    def __str__(self):
        return f"{self.key} ({self.value_type})"

    def get_scope_display_short(self):
        """Return a shorter scope display for UI."""
        if self.scope == self.SCOPE_GLOBAL:
            return "Global"
        elif self.scope == self.SCOPE_DEMO_ONLY:
            return "Demo Only"
        elif self.scope == self.SCOPE_NON_DEMO:
            return "Non-Demo"
        return self.scope

    def get_typed_value(self):
        """
        Return the value converted to its proper Python type.
        Returns None if conversion fails.
        """
        import json

        try:
            if self.value_type == self.TYPE_INTEGER:
                return int(self.value)
            elif self.value_type == self.TYPE_FLOAT:
                return float(self.value)
            elif self.value_type == self.TYPE_STRING:
                return str(self.value)
            elif self.value_type == self.TYPE_BOOLEAN:
                return self.value.lower() in ("true", "1", "yes", "on")
            elif self.value_type == self.TYPE_JSON:
                return json.loads(self.value)
            else:
                return self.value
        except (ValueError, TypeError, json.JSONDecodeError):
            return None

    @classmethod
    def validate_value(cls, value: str, value_type: str) -> tuple[bool, str]:
        """
        Validate that a string value can be converted to the specified type.
        Returns (is_valid, error_message).
        """
        import json

        try:
            if value_type == cls.TYPE_INTEGER:
                int(value)
            elif value_type == cls.TYPE_FLOAT:
                float(value)
            elif value_type == cls.TYPE_BOOLEAN:
                if value.lower() not in (
                    "true",
                    "false",
                    "1",
                    "0",
                    "yes",
                    "no",
                    "on",
                    "off",
                ):
                    return False, "Boolean must be true/false, 1/0, yes/no, or on/off"
            elif value_type == cls.TYPE_JSON:
                json.loads(value)
            # STRING type accepts any value
            return True, ""
        except ValueError as e:
            return False, f"Invalid {value_type} value: {str(e)}"
        except json.JSONDecodeError as e:
            return False, f"Invalid JSON: {str(e)}"
