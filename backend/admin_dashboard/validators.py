"""
CMS Form Validation Module

Provides serializer-style validation for Django template forms.
Matches DRF serializer patterns for consistent validation across API and CMS.

Usage in views:
    from admin_dashboard.validators import FormValidator, ValidationError

    validator = FormValidator(request.POST)
    validator.required('title', 'Title')
    validator.email('email', 'Email')
    validator.max_length('name', 50, 'Name')

    if not validator.is_valid():
        return validator.render_errors(request, redirect_url)

    # Access cleaned data
    title = validator.cleaned_data['title']
"""

import json
import re
from typing import Any, Dict, List, Optional

from django.contrib import messages
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import EmailValidator, URLValidator
from django.http import JsonResponse
from django.shortcuts import redirect


class ValidationError(Exception):
    """Custom validation error with field-level support"""

    def __init__(self, message: str, field: str = None, code: str = None):
        self.message = message
        self.field = field
        self.code = code or "invalid"
        super().__init__(message)


class FormValidator:
    """
    Serializer-style validator for Django template forms.

    Provides a clean interface for validating form data with
    field-level error tracking and consistent error responses.
    """

    def __init__(self, data: Dict[str, Any], instance=None):
        """
        Initialize validator with form data.

        Args:
            data: Dict of form data (typically request.POST)
            instance: Optional model instance for update validation
        """
        self.data = data
        self.instance = instance
        self.errors: Dict[str, List[str]] = {}
        self.cleaned_data: Dict[str, Any] = {}
        self._validated = False

    def _get_value(self, field_name: str) -> Any:
        """Get value from data dict"""
        return self.data.get(field_name)

    def _add_error(self, field_name: str, message: str):
        """Add error for a field"""
        if field_name not in self.errors:
            self.errors[field_name] = []
        self.errors[field_name].append(message)

    def _set_cleaned(self, field_name: str, value: Any):
        """Set cleaned value"""
        self.cleaned_data[field_name] = value

    # ========== Basic Validators ==========

    def required(self, field_name: str, label: str = None) -> "FormValidator":
        """Validate field is not empty"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value is None or str(value).strip() == "":
            self._add_error(field_name, f"{label} is required.")
        else:
            self._set_cleaned(field_name, str(value).strip())

        return self

    def optional(self, field_name: str, default: Any = None) -> "FormValidator":
        """Mark field as optional with default value"""
        value = self._get_value(field_name)

        if value is None or str(value).strip() == "":
            self._set_cleaned(field_name, default)
        else:
            self._set_cleaned(field_name, str(value).strip())

        return self

    # ========== String Validators ==========

    def min_length(
        self, field_name: str, min_len: int, label: str = None
    ) -> "FormValidator":
        """Validate minimum string length"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value and len(str(value)) < min_len:
            self._add_error(
                field_name, f"{label} must be at least {min_len} characters."
            )

        return self

    def max_length(
        self, field_name: str, max_len: int, label: str = None
    ) -> "FormValidator":
        """Validate maximum string length"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value and len(str(value)) > max_len:
            self._add_error(
                field_name, f"{label} must be no more than {max_len} characters."
            )

        return self

    def pattern(
        self, field_name: str, regex: str, message: str, label: str = None
    ) -> "FormValidator":
        """Validate field matches regex pattern"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value and not re.match(regex, str(value)):
            self._add_error(field_name, message)

        return self

    # ========== Type Validators ==========

    def email(self, field_name: str, label: str = None) -> "FormValidator":
        """Validate email format using Django's EmailValidator"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value:
            validator = EmailValidator()
            try:
                validator(str(value).strip())
                self._set_cleaned(field_name, str(value).strip().lower())
            except DjangoValidationError:
                self._add_error(field_name, "Enter a valid email address.")

        return self

    def url(self, field_name: str, label: str = None) -> "FormValidator":
        """Validate URL format"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value:
            validator = URLValidator()
            try:
                validator(str(value).strip())
                self._set_cleaned(field_name, str(value).strip())
            except DjangoValidationError:
                self._add_error(field_name, "Enter a valid URL.")

        return self

    def phone(self, field_name: str, label: str = None) -> "FormValidator":
        """Validate phone number format (international)"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value:
            # Remove common formatting characters
            cleaned = re.sub(r"[\s\-\(\)\.]+", "", str(value))
            # International format: optional + followed by 7-15 digits
            if not re.match(r"^\+?[1-9]\d{6,14}$", cleaned):
                self._add_error(
                    field_name,
                    "Enter a valid phone number (7-15 digits, optional + prefix).",
                )
            else:
                self._set_cleaned(field_name, cleaned)

        return self

    def integer(
        self, field_name: str, label: str = None, allow_negative: bool = False
    ) -> "FormValidator":
        """Validate and convert to integer"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value is not None and str(value).strip() != "":
            try:
                int_value = int(value)
                if not allow_negative and int_value < 0:
                    self._add_error(field_name, f"{label} must be a positive number.")
                else:
                    self._set_cleaned(field_name, int_value)
            except (ValueError, TypeError):
                self._add_error(field_name, f"{label} must be a valid number.")

        return self

    def decimal(
        self, field_name: str, label: str = None, max_digits: int = None
    ) -> "FormValidator":
        """Validate and convert to float"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value is not None and str(value).strip() != "":
            try:
                float_value = float(value)
                self._set_cleaned(field_name, float_value)
            except (ValueError, TypeError):
                self._add_error(field_name, f"{label} must be a valid decimal number.")

        return self

    def boolean(self, field_name: str) -> "FormValidator":
        """Convert checkbox/boolean field"""
        value = self._get_value(field_name)
        # Checkbox sends "on" when checked, nothing when unchecked
        self._set_cleaned(field_name, value == "on" or value is True or value == "true")
        return self

    def json_field(self, field_name: str, label: str = None) -> "FormValidator":
        """Validate and parse JSON field"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value:
            try:
                parsed = json.loads(str(value))
                self._set_cleaned(field_name, parsed)
            except json.JSONDecodeError:
                self._add_error(field_name, f"{label} must be valid JSON.")

        return self

    # ========== Range Validators ==========

    def min_value(
        self, field_name: str, min_val: float, label: str = None
    ) -> "FormValidator":
        """Validate minimum numeric value"""
        label = label or field_name.replace("_", " ").title()
        value = self.cleaned_data.get(field_name) or self._get_value(field_name)

        if value is not None:
            try:
                if float(value) < min_val:
                    self._add_error(field_name, f"{label} must be at least {min_val}.")
            except (ValueError, TypeError):
                pass  # Let integer/decimal validator handle type errors

        return self

    def max_value(
        self, field_name: str, max_val: float, label: str = None
    ) -> "FormValidator":
        """Validate maximum numeric value"""
        label = label or field_name.replace("_", " ").title()
        value = self.cleaned_data.get(field_name) or self._get_value(field_name)

        if value is not None:
            try:
                if float(value) > max_val:
                    self._add_error(
                        field_name, f"{label} must be no more than {max_val}."
                    )
            except (ValueError, TypeError):
                pass

        return self

    def range(
        self, field_name: str, min_val: float, max_val: float, label: str = None
    ) -> "FormValidator":
        """Validate value is within range"""
        self.min_value(field_name, min_val, label)
        self.max_value(field_name, max_val, label)
        return self

    # ========== Choice Validators ==========

    def choice(
        self, field_name: str, choices: List[Any], label: str = None
    ) -> "FormValidator":
        """Validate value is in allowed choices"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value is not None and value not in choices:
            self._add_error(field_name, f"{label} is not a valid choice.")

        return self

    # ========== Custom Validators ==========

    def unique(
        self, field_name: str, model_class, lookup_field: str = None, label: str = None
    ) -> "FormValidator":
        """
        Validate field is unique in database.

        Args:
            field_name: Form field name
            model_class: Django model class to check against
            lookup_field: Model field name (defaults to field_name)
            label: Human-readable field name
        """
        label = label or field_name.replace("_", " ").title()
        lookup_field = lookup_field or field_name
        value = self._get_value(field_name)

        if value:
            # Build lookup, case-insensitive for text fields
            lookup = {f"{lookup_field}__iexact": str(value).strip()}
            queryset = model_class.objects.filter(**lookup)

            # Exclude current instance if updating
            if self.instance and hasattr(self.instance, "pk") and self.instance.pk:
                queryset = queryset.exclude(pk=self.instance.pk)

            if queryset.exists():
                self._add_error(
                    field_name, f"A record with this {label.lower()} already exists."
                )

        return self

    def custom(
        self, field_name: str, validator_func, label: str = None
    ) -> "FormValidator":
        """
        Apply custom validation function.

        Args:
            field_name: Form field name
            validator_func: Function that takes (value) and returns error message or None
            label: Human-readable field name
        """
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        error = validator_func(value)
        if error:
            self._add_error(field_name, error)

        return self

    # ========== Special Validators ==========

    def language_code(self, field_name: str, label: str = None) -> "FormValidator":
        """Validate ISO 639 language code"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value:
            if not re.match(r"^[a-z]{2,5}$", str(value).lower()):
                self._add_error(
                    field_name,
                    f"{label} must be a valid ISO 639 language code (2-5 lowercase letters).",
                )
            else:
                self._set_cleaned(field_name, str(value).lower())

        return self

    def semver(self, field_name: str, label: str = None) -> "FormValidator":
        """Validate semantic version format (X.Y.Z)"""
        label = label or field_name.replace("_", " ").title()
        value = self._get_value(field_name)

        if value:
            if not re.match(r"^\d+\.\d+\.\d+$", str(value)):
                self._add_error(
                    field_name, f"{label} must be in format X.Y.Z (e.g., 1.0.0)."
                )
            else:
                self._set_cleaned(field_name, str(value).strip())

        return self

    def password(
        self, field_name: str, min_length: int = 8, require_strength: bool = False
    ) -> "FormValidator":
        """Validate password with optional strength requirements"""
        value = self._get_value(field_name)

        if value:
            if len(str(value)) < min_length:
                self._add_error(
                    field_name, f"Password must be at least {min_length} characters."
                )
            elif require_strength:
                errors = []
                if not re.search(r"[A-Z]", value):
                    errors.append("one uppercase letter")
                if not re.search(r"[a-z]", value):
                    errors.append("one lowercase letter")
                if not re.search(r"[0-9]", value):
                    errors.append("one number")
                if errors:
                    self._add_error(
                        field_name, f"Password must contain {', '.join(errors)}."
                    )
            else:
                self._set_cleaned(field_name, value)

        return self

    # ========== Result Methods ==========

    def is_valid(self) -> bool:
        """Check if validation passed"""
        self._validated = True
        return len(self.errors) == 0

    def get_errors(self) -> Dict[str, List[str]]:
        """Get all validation errors"""
        return self.errors

    def get_first_error(self) -> Optional[str]:
        """Get first error message"""
        for field_errors in self.errors.values():
            if field_errors:
                return field_errors[0]
        return None

    def add_error(self, field_name: str, message: str) -> "FormValidator":
        """Manually add an error (for custom validation logic in views)"""
        self._add_error(field_name, message)
        return self

    def add_non_field_error(self, message: str) -> "FormValidator":
        """Add a non-field-specific error"""
        self._add_error("__all__", message)
        return self

    # ========== Response Methods ==========

    def render_errors(self, request, redirect_url: str = None):
        """
        Add errors to Django messages and optionally redirect.

        For traditional form submissions:
            if not validator.is_valid():
                return validator.render_errors(request, 'myapp:form_view')
        """
        # Add field-specific errors
        for field_name, field_errors in self.errors.items():
            for error in field_errors:
                if field_name == "__all__":
                    messages.error(request, error)
                else:
                    # Include field name for context
                    messages.error(request, error)

        if redirect_url:
            return redirect(redirect_url)
        return None

    def json_errors(self, status: int = 400) -> JsonResponse:
        """
        Return errors as JSON response (for AJAX forms).

        Format matches DRF serializer errors:
        {
            "success": false,
            "errors": {
                "field_name": ["error message"],
                "non_field_errors": ["general error"]
            }
        }
        """
        # Convert __all__ to non_field_errors for DRF compatibility
        errors = {}
        for field_name, field_errors in self.errors.items():
            if field_name == "__all__":
                errors["non_field_errors"] = field_errors
            else:
                errors[field_name] = field_errors

        return JsonResponse(
            {"success": False, "errors": errors, "message": self.get_first_error()},
            status=status,
        )


# Convenience function for quick validation
def validate_form(data: Dict[str, Any], instance=None) -> FormValidator:
    """
    Create a FormValidator instance.

    Usage:
        validator = validate_form(request.POST)
        validator.required('title').max_length('title', 255)
        if not validator.is_valid():
            return validator.render_errors(request, 'myapp:form')
    """
    return FormValidator(data, instance)
