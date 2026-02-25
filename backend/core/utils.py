"""
Utility functions for core app, including feature flag seeding.
"""

import logging

from django.db.utils import OperationalError, ProgrammingError

logger = logging.getLogger(__name__)


def seed_feature_flags_from_fixtures():
    """
    Seed feature flags from fixtures/feature_flag_records.py.
    Called automatically after migrations via apps.py.

    This function:
    - Creates new flags that don't exist
    - Does NOT update existing flags (preserves manual changes)
    - Logs all operations
    """
    try:
        from core.fixtures.feature_flag_records import feature_flag_records
        from core.models import FeatureFlag

        created_count = 0
        skipped_count = 0

        for flag_data in feature_flag_records:
            key = flag_data["key"]

            try:
                flag, created = FeatureFlag.objects.get_or_create(
                    key=key,
                    defaults={
                        "enabled": flag_data.get("enabled", False),
                        "description": flag_data.get("description", ""),
                        "scope": flag_data.get("scope", FeatureFlag.SCOPE_GLOBAL),
                        "allow_posthog_override": flag_data.get(
                            "allow_posthog_override", True
                        ),
                    },
                )

                if created:
                    created_count += 1
                    logger.info(f"Created feature flag: {key}")
                else:
                    skipped_count += 1
                    logger.debug(f"Feature flag already exists: {key}")

            except Exception as e:
                logger.error(f"Failed to seed feature flag {key}: {e}")

        if created_count > 0:
            logger.info(
                f"Feature flag seeding complete: {created_count} created, "
                f"{skipped_count} skipped"
            )

    except (OperationalError, ProgrammingError) as e:
        # Table might not exist yet during initial migrations
        logger.warning(f"Could not seed feature flags (table may not exist yet): {e}")
    except ImportError as e:
        logger.error(f"Could not import feature flag fixtures: {e}")
    except Exception as e:
        logger.error(f"Unexpected error during feature flag seeding: {e}")
