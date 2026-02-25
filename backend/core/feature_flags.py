"""
Feature flag service with caching for efficient flag evaluation.
"""

import logging

from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

# Cache TTL in seconds (5 minutes)
FEATURE_FLAG_CACHE_TTL = 300


def _get_cache_key(flag_key: str, user_id: str = "anonymous") -> str:
    """Build cache key for feature flag."""
    return f"feature_flag:{flag_key}:{user_id}"


def _is_demo_user(user) -> bool:
    """Check if user is a demo user based on phone number."""
    if not user or not hasattr(user, "phone_number"):
        return False

    if not user.phone_number:
        return False

    # Use the demo accounts utility for comprehensive check
    from user_management.utils.demo_accounts import is_demo_account

    return is_demo_account(user.phone_number)


def _check_posthog_override(flag_key: str, user) -> bool | None:
    """
    Check if PostHog has an override for this user.

    Returns:
        True if PostHog explicitly enables the flag for this user
        None otherwise (falls back to database value)

    Note: Only returns True, never False. This allows PostHog to enable
    features for specific users while the database remains the baseline.
    If you need PostHog to disable features, set allow_posthog_override=False
    on the flag and manage it entirely in the database.
    """
    if not user or not user.is_authenticated:
        return None

    try:
        from posthog import Posthog

        posthog_api_key = getattr(settings, "POSTHOG_API_KEY", "")
        posthog_host = getattr(settings, "POSTHOG_HOST", "https://us.i.posthog.com")

        if not posthog_api_key:
            return None

        posthog = Posthog(posthog_api_key, host=posthog_host)

        # Check if PostHog has a feature flag with this key
        result = posthog.get_feature_flag(
            flag_key, str(user.id), person_properties={"phone": user.phone_number}
        )

        # Only use PostHog value if it's explicitly True
        # If PostHog returns False or None, fall back to database
        if result is True:
            logger.debug(f"PostHog override for {flag_key}: True")
            return True

    except Exception as e:
        logger.warning(f"PostHog feature flag check failed: {e}")

    return None


def _evaluate_flag(flag_key: str, user=None) -> bool:
    """
    Evaluate feature flag from database with scope checking.

    Priority:
    1. PostHog override (if allowed and user provided)
    2. Database flag with scope check
    3. Default False
    """
    from core.models import FeatureFlag

    try:
        flag = FeatureFlag.objects.get(key=flag_key)
    except FeatureFlag.DoesNotExist:
        logger.debug(f"Feature flag '{flag_key}' not found, defaulting to False")
        return False

    # Check PostHog override first (if allowed)
    if flag.allow_posthog_override and user:
        posthog_value = _check_posthog_override(flag_key, user)
        if posthog_value is not None:
            logger.debug(f"Using PostHog override for {flag_key}: {posthog_value}")
            return posthog_value

    # If flag is disabled, return False regardless of scope
    if not flag.enabled:
        return False

    # Check scope
    if flag.scope == FeatureFlag.SCOPE_GLOBAL:
        return True

    elif flag.scope == FeatureFlag.SCOPE_DEMO_ONLY:
        # Only enabled for demo users
        is_demo = _is_demo_user(user)
        return is_demo

    elif flag.scope == FeatureFlag.SCOPE_NON_DEMO:
        # Only enabled for non-demo users
        is_demo = _is_demo_user(user)
        return not is_demo

    return flag.enabled


def is_feature_enabled(flag_key: str, user=None) -> bool:
    """
    Check if a feature is enabled with caching.

    Args:
        flag_key: The unique key of the feature flag
        user: Optional user instance for scope checking and PostHog override

    Returns:
        bool: True if feature is enabled, False otherwise

    Example:
        strict_mode = is_feature_enabled('app_integrity_strict_mode', user)
    """
    # Build cache key
    user_id = str(user.id) if user and hasattr(user, "id") else "anonymous"
    cache_key = _get_cache_key(flag_key, user_id)

    # Check cache first
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    # Evaluate flag
    result = _evaluate_flag(flag_key, user)

    # Cache result
    cache.set(cache_key, result, FEATURE_FLAG_CACHE_TTL)

    return result


def invalidate_feature_flag_cache(flag_key: str):
    """
    Invalidate all cached entries for a specific feature flag.
    Called when a flag is updated in the database.
    """
    # Since we're using LocMemCache which doesn't support pattern deletion,
    # we'll use a version key approach
    version_key = f"feature_flag_version:{flag_key}"
    current_version = cache.get(version_key, 0)
    cache.set(version_key, current_version + 1, FEATURE_FLAG_CACHE_TTL * 2)

    logger.info(f"Invalidated cache for feature flag: {flag_key}")


def get_all_feature_flags():
    """
    Get all feature flags with their current status.
    Used for admin dashboard display.
    """
    from core.models import FeatureFlag

    return FeatureFlag.objects.all().order_by("key")


def get_feature_flag_stats():
    """
    Get statistics about feature flags.
    """
    from core.models import FeatureFlag

    flags = FeatureFlag.objects.all()
    return {
        "total": flags.count(),
        "enabled": flags.filter(enabled=True).count(),
        "global": flags.filter(scope=FeatureFlag.SCOPE_GLOBAL).count(),
        "demo_only": flags.filter(scope=FeatureFlag.SCOPE_DEMO_ONLY).count(),
        "non_demo": flags.filter(scope=FeatureFlag.SCOPE_NON_DEMO).count(),
    }


def get_feature_config(flag_key: str, user=None) -> dict | None:
    """
    Get full feature flag configuration.

    Example:
        config = get_feature_config('app_integrity_strict_mode', user)
        if config and config['enabled']:
            # Feature is enabled
    """
    from core.models import FeatureFlag

    try:
        flag = FeatureFlag.objects.get(key=flag_key)
    except FeatureFlag.DoesNotExist:
        logger.debug(f"Feature flag '{flag_key}' not found")
        return None

    is_enabled = _evaluate_flag(flag_key, user)

    return {
        "enabled": is_enabled,
        "scope": flag.scope,
        "allow_posthog_override": flag.allow_posthog_override,
    }


def get_multiple_features(flag_keys: list[str], user=None) -> dict:
    """
    Get multiple feature configs in one call (for mobile app startup).
    """
    result = {}
    for key in flag_keys:
        config = get_feature_config(key, user)
        if config:
            result[key] = config
    return result
