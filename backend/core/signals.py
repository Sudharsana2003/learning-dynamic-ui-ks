"""
Django signals for the core app.
"""

import logging

from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

logger = logging.getLogger(__name__)


@receiver(post_save, sender="core.FeatureFlag")
def invalidate_feature_flag_cache_on_save(sender, instance, **kwargs):
    """Invalidate cache when a feature flag is saved."""
    from core.feature_flags import invalidate_feature_flag_cache

    invalidate_feature_flag_cache(instance.key)
    logger.info(f"Feature flag '{instance.key}' saved, cache invalidated")


@receiver(post_delete, sender="core.FeatureFlag")
def invalidate_feature_flag_cache_on_delete(sender, instance, **kwargs):
    """Invalidate cache when a feature flag is deleted."""
    from core.feature_flags import invalidate_feature_flag_cache

    invalidate_feature_flag_cache(instance.key)
    logger.info(f"Feature flag '{instance.key}' deleted, cache invalidated")


@receiver(post_save, sender="core.ConfigRule")
def invalidate_config_rule_cache_on_save(sender, instance, **kwargs):
    """Invalidate cache when a config rule is saved."""
    from core.config_rules import invalidate_config_rule_cache

    invalidate_config_rule_cache(instance.key)
    logger.info(f"Config rule '{instance.key}' saved, cache invalidated")


@receiver(post_delete, sender="core.ConfigRule")
def invalidate_config_rule_cache_on_delete(sender, instance, **kwargs):
    """Invalidate cache when a config rule is deleted."""
    from core.config_rules import invalidate_config_rule_cache

    invalidate_config_rule_cache(instance.key)
    logger.info(f"Config rule '{instance.key}' deleted, cache invalidated")
