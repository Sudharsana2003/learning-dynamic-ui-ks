from django import template

register = template.Library()


@register.filter
def mul(value, arg):
    """Multiplies the value by the argument."""
    try:
        return float(value) * float(arg)
    except (ValueError, TypeError):
        return 0


@register.filter
def div(value, arg):
    """Divides the value by the argument."""
    try:
        if float(arg) == 0:
            return 0
        return float(value) / float(arg)
    except (ValueError, TypeError):
        return 0


@register.filter
def sub(value, arg):
    """Subtracts the argument from the value."""
    try:
        return float(value) - float(arg)
    except (ValueError, TypeError):
        return 0


@register.filter
def add_num(value, arg):
    """Adds the argument to the value."""
    try:
        return float(value) + float(arg)
    except (ValueError, TypeError):
        return 0


@register.filter
def attr(obj, name):
    """Get an attribute from an object dynamically.
    Usage: {{ obj|attr:"name_ta" }}
    """
    return getattr(obj, name, "") or ""


@register.filter
def offer_translations_json(offer, languages_str):
    """Build JSON string of all translation field values for a weekend pass offer.
    Usage: {{ offer|offer_translations_json:"ta,te,kn,ml,hi,bn" }}
    """
    import json

    from django.utils.safestring import mark_safe

    data = {
        "name": getattr(offer, "name", "") or "",
        "description": getattr(offer, "description", "") or "",
        "title_line1": getattr(offer, "title_line1", "") or "",
        "title_line2": getattr(offer, "title_line2", "") or "",
    }
    for lang_code in languages_str.split(","):
        lang_code = lang_code.strip()
        for field in ("name", "description", "title_line1", "title_line2"):
            key = f"{field}_{lang_code}"
            data[key] = getattr(offer, key, "") or ""
    return mark_safe(json.dumps(data))  # nosec B308 B703 - json.dumps escapes HTML
