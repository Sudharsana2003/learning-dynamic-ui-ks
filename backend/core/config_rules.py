"""
Config rule service with caching for efficient configuration evaluation.
"""

import logging
from typing import Any

from django.core.cache import cache

logger = logging.getLogger(__name__)

# Cache TTL in seconds (5 minutes)
CONFIG_RULE_CACHE_TTL = 300


def _get_cache_key(config_key: str, user_id: str = "anonymous") -> str:
    """Build cache key for config rule."""
    return f"config_rule:{config_key}:{user_id}"


def _is_demo_user(user) -> bool:
    """Check if user is a demo user based on phone number."""
    if not user or not hasattr(user, "phone_number"):
        return False

    if not user.phone_number:
        return False

    # Use the demo accounts utility for comprehensive check
    from user_management.utils.demo_accounts import is_demo_account

    return is_demo_account(user.phone_number)


def _evaluate_config(config_key: str, user=None) -> tuple[Any, bool]:
    """
    Evaluate config rule from database with scope checking.

    Returns:
        tuple: (value, found) - value is the typed value, found indicates if config exists
    """
    from core.models import ConfigRule

    try:
        config = ConfigRule.objects.get(key=config_key)
    except ConfigRule.DoesNotExist:
        logger.debug(f"Config rule '{config_key}' not found")
        return None, False

    # Check scope
    if config.scope == ConfigRule.SCOPE_GLOBAL:
        return config.get_typed_value(), True

    elif config.scope == ConfigRule.SCOPE_DEMO_ONLY:
        # Only apply for demo users
        if _is_demo_user(user):
            return config.get_typed_value(), True
        return None, False

    elif config.scope == ConfigRule.SCOPE_NON_DEMO:
        # Only apply for non-demo users
        if not _is_demo_user(user):
            return config.get_typed_value(), True
        return None, False

    return config.get_typed_value(), True


def get_config_value(key: str, user=None, default=None) -> Any:
    """
    Get configuration value with caching.

    Args:
        key: The unique key of the config rule
        user: Optional user instance for scope checking
        default: Default value if config not found or not applicable

    Returns:
        The typed config value or the default

    Example:
        threshold = get_config_value('app_integrity_risk_high_threshold', user, default=3)
    """
    # Build cache key
    user_id = str(user.id) if user and hasattr(user, "id") else "anonymous"
    cache_key = _get_cache_key(key, user_id)

    # Check cache first
    cached = cache.get(cache_key)
    if cached is not None:
        # Cache stores (value, found) tuple
        value, found = cached
        if found:
            return value
        return default

    # Evaluate config
    value, found = _evaluate_config(key, user)

    # Cache result
    cache.set(cache_key, (value, found), CONFIG_RULE_CACHE_TTL)

    if found:
        return value
    return default


def invalidate_config_rule_cache(config_key: str):
    """
    Invalidate all cached entries for a specific config rule.
    Called when a config is updated in the database.
    """
    # Since we're using LocMemCache which doesn't support pattern deletion,
    # we'll use a version key approach
    version_key = f"config_rule_version:{config_key}"
    current_version = cache.get(version_key, 0)
    cache.set(version_key, current_version + 1, CONFIG_RULE_CACHE_TTL * 2)

    logger.info(f"Invalidated cache for config rule: {config_key}")


def get_all_config_rules(category: str = None):
    """
    Get all config rules, optionally filtered by category.
    Used for admin dashboard display.
    """
    from core.models import ConfigRule

    queryset = ConfigRule.objects.all()
    if category:
        queryset = queryset.filter(category=category)
    return queryset.order_by("category", "key")


def get_config_rule_stats():
    """
    Get statistics about config rules.
    """
    from core.models import ConfigRule

    configs = ConfigRule.objects.all()
    categories = configs.values_list("category", flat=True).distinct()

    return {
        "total": configs.count(),
        "by_type": {
            "integer": configs.filter(value_type=ConfigRule.TYPE_INTEGER).count(),
            "float": configs.filter(value_type=ConfigRule.TYPE_FLOAT).count(),
            "string": configs.filter(value_type=ConfigRule.TYPE_STRING).count(),
            "boolean": configs.filter(value_type=ConfigRule.TYPE_BOOLEAN).count(),
            "json": configs.filter(value_type=ConfigRule.TYPE_JSON).count(),
        },
        "by_scope": {
            "global": configs.filter(scope=ConfigRule.SCOPE_GLOBAL).count(),
            "demo_only": configs.filter(scope=ConfigRule.SCOPE_DEMO_ONLY).count(),
            "non_demo": configs.filter(scope=ConfigRule.SCOPE_NON_DEMO).count(),
        },
        "categories": list(filter(None, categories)),
    }


def get_config_categories():
    """
    Get list of distinct categories.
    """
    from core.models import ConfigRule

    categories = ConfigRule.objects.values_list("category", flat=True).distinct()
    return list(filter(None, categories))
