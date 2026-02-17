"""
Feature flag utilities for coin management system.
"""

from core.feature_flags import is_feature_enabled


def is_coin_system_enabled(user=None):
    """
    Check if coin system is enabled globally.

    When disabled, the system operates in subscription-only mode:
    - Users cannot purchase or spend coins
    - Episode access requires active subscription
    - Existing coin balances and unlocks are preserved

    Args:
        user: Optional user (for potential future per-user testing)

    Returns:
        bool: True if coins enabled, False if subscription-only mode
    """
    return is_feature_enabled("enable_coin_system", user)
