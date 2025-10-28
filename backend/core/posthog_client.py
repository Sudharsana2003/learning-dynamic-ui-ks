"""
Centralized PostHog client for backend analytics and feature flags.
Used across Django apps for event tracking and experimentation.

This module provides a unified interface for PostHog operations:
- Event tracking (capture_event)
- User identification (identify_user)
- Feature flag evaluation (is_feature_enabled, get_feature_flag)
- Group analytics support

All functions include error handling to prevent analytics failures from
affecting application functionality.
"""

from posthog import Posthog
from django.conf import settings
import logging

logger = logging.getLogger(__name__)

# Initialize PostHog client
posthog = None

if hasattr(settings, 'POSTHOG_API_KEY') and settings.POSTHOG_API_KEY:
    posthog = Posthog(
        settings.POSTHOG_API_KEY,
        host=getattr(settings, 'POSTHOG_HOST', 'https://us.i.posthog.com'),
        debug=settings.DEBUG,
        disabled=getattr(settings, 'POSTHOG_DISABLED', False),
        enable_exception_autocapture=True,
    )
    logger.info("PostHog client initialized successfully")
else:
    logger.warning("PostHog not configured - analytics disabled (set POSTHOG_API_KEY in environment)")


def capture_event(event_name, distinct_id, properties=None):
    """
    Captures an analytics event with error handling.
    
    Uses [object] [verb] naming convention for events:
    - Good: "episode_unlocked", "video_stream_requested", "coins_purchased"
    - Avoid: "unlock", "stream", "purchase"
    
    Args:
        event_name: Name of the event (use [object] [verb] format)
        distinct_id: User ID or identifier (will be converted to string)
        properties: Optional dictionary of event properties
        
    Example:
        capture_event('episode_unlocked', user.id, {
            'episode_id': episode.id,
            'episode_title': episode.title,
            'unlock_method': 'coins',
            'coins_spent': 50
        })
    """
    if posthog and not getattr(settings, "POSTHOG_DISABLED", False):
        try:
            posthog.capture(
                distinct_id=str(distinct_id),
                event=event_name,
                properties=properties or {}
            )
            logger.debug(f"PostHog event captured: {event_name} for user {distinct_id}")
        except Exception as e:
            logger.error(f"Failed to capture PostHog event '{event_name}': {e}")


def identify_user(distinct_id, properties=None):
    """
    Identifies a user and sets their properties.
    
    Should be called when user logs in or when user properties change.
    Properties are merged with existing properties using $set.
    
    Args:
        distinct_id: User ID (will be converted to string)
        properties: User properties to set ($set operation)
        
    Example:
        identify_user(user.id, {
            'email': user.email,
            'phone': user.phone_number,
            'preferred_language': user.default_language,
            'signup_date': user.date_joined.isoformat(),
            'plan': 'premium' if user.has_premium else 'free'
        })
    """
    if posthog and not getattr(settings, "POSTHOG_DISABLED", False):
        try:
            posthog.identify(
                distinct_id=str(distinct_id),
                properties={'$set': properties or {}}
            )
            logger.debug(f"PostHog user identified: {distinct_id}")
        except Exception as e:
            logger.error(f"Failed to identify user in PostHog: {e}")


def is_feature_enabled(flag_key, distinct_id, default=False):
    """
    Checks if a feature flag is enabled for a user.
    
    Returns the default value if PostHog is unavailable or if an error occurs.
    For boolean flags, use this method. For multivariate flags, use get_feature_flag().
    
    Args:
        flag_key: Feature flag key from PostHog dashboard
        distinct_id: User ID (will be converted to string)
        default: Default value if flag check fails (default: False)
        
    Returns:
        Boolean indicating if flag is enabled
        
    Example:
        if is_feature_enabled('new_upload_method', user.id):
            # Use Azure Blob → Cloudflare pattern
            return upload_via_azure_blob(video)
        else:
            # Use direct upload
            return direct_upload(video)
    """
    if posthog and not getattr(settings, "POSTHOG_DISABLED", False):
        try:
            return posthog.feature_enabled(flag_key, str(distinct_id))
        except Exception as e:
            logger.error(f"Failed to check feature flag '{flag_key}': {e}")
    return default


def get_feature_flag(flag_key, distinct_id, default=None):
    """
    Gets the value of a feature flag (for multivariate flags).
    
    Returns the variant key for multivariate flags, or boolean for boolean flags.
    Returns the default value if PostHog is unavailable or if an error occurs.
    
    Args:
        flag_key: Feature flag key from PostHog dashboard
        distinct_id: User ID (will be converted to string)
        default: Default value if flag check fails (default: None)
        
    Returns:
        Flag value (string for multivariate, boolean for boolean flags)
        
    Example:
        variant = get_feature_flag('coin_pricing_experiment', user.id, default='control')
        
        if variant == 'discount_10':
            discount = 0.10
        elif variant == 'bonus_coins':
            bonus_multiplier = 1.2
        else:  # control
            discount = 0
    """
    if posthog and not getattr(settings, "POSTHOG_DISABLED", False):
        try:
            return posthog.get_feature_flag(flag_key, str(distinct_id))
        except Exception as e:
            logger.error(f"Failed to get feature flag '{flag_key}': {e}")
    return default


def group_identify(group_type, group_key, properties=None):
    """
    Identifies a group and sets group properties.
    
    Useful for organization-level or team-level analytics.
    
    Args:
        group_type: Type of group (e.g., 'company', 'organization')
        group_key: Unique identifier for the group
        properties: Group properties to set
        
    Example:
        group_identify('organization', org.id, {
            'name': org.name,
            'plan': org.subscription_plan,
            'created_at': org.created_at.isoformat()
        })
    """
    if posthog and not getattr(settings, "POSTHOG_DISABLED", False):
        try:
            posthog.group_identify(group_type, str(group_key), properties or {})
            logger.debug(f"PostHog group identified: {group_type}={group_key}")
        except Exception as e:
            logger.error(f"Failed to identify group in PostHog: {e}")


def capture_with_group(event_name, distinct_id, group_type, group_key, properties=None):
    """
    Captures an event associated with both a user and a group.
    
    Args:
        event_name: Name of the event
        distinct_id: User ID
        group_type: Type of group (e.g., 'company', 'organization')
        group_key: Unique identifier for the group
        properties: Event properties
        
    Example:
        capture_with_group(
            'video_uploaded',
            user.id,
            'organization',
            org.id,
            {'video_id': video.id, 'size_mb': video.size / 1024 / 1024}
        )
    """
    if posthog and not getattr(settings, "POSTHOG_DISABLED", False):
        try:
            posthog.capture(
                distinct_id=str(distinct_id),
                event=event_name,
                properties=properties or {},
                groups={group_type: str(group_key)}
            )
            logger.debug(f"PostHog event captured with group: {event_name}")
        except Exception as e:
            logger.error(f"Failed to capture PostHog event with group '{event_name}': {e}")
