"""
Management command to debug user cache keys and invalidation issues.

Usage:
    python manage.py debug_user_cache --user-id 34
    python manage.py debug_user_cache --user-id 34 --invalidate
"""

import logging

from django.core.cache import cache
from django.core.management.base import BaseCommand

from core.cache.config import CACHE_ENV_PREFIX
from core.cache.signals import invalidate_user_api_cache

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Debug user-specific cache keys and test invalidation"

    def add_arguments(self, parser):
        parser.add_argument(
            "--user-id",
            type=int,
            required=True,
            help="User ID to debug cache for",
        )
        parser.add_argument(
            "--invalidate",
            action="store_true",
            help="Actually invalidate the cache (default: just list keys)",
        )
        parser.add_argument(
            "--pattern",
            type=str,
            help="Custom pattern to search (default: auto-generated for user)",
        )

    def handle(self, *args, **options):
        user_id = options["user_id"]
        should_invalidate = options["invalidate"]
        custom_pattern = options.get("pattern")

        self.stdout.write(self.style.SUCCESS(f"\n{'='*80}"))
        self.stdout.write(self.style.SUCCESS(f"Cache Debug for User ID: {user_id}"))
        self.stdout.write(self.style.SUCCESS(f"{'='*80}\n"))

        # Check cache backend
        self.stdout.write(f"Cache Backend: {cache.__class__.__name__}")
        self.stdout.write(f"Cache Prefix: {CACHE_ENV_PREFIX}\n")

        # Check if delete_pattern is available
        has_delete_pattern = hasattr(cache, "delete_pattern")
        has_keys_method = hasattr(cache, "keys")

        self.stdout.write(
            f"delete_pattern available: {self.style.SUCCESS('YES') if has_delete_pattern else self.style.ERROR('NO')}"
        )
        self.stdout.write(
            f"keys() method available: {self.style.SUCCESS('YES') if has_keys_method else self.style.ERROR('NO')}\n"
        )

        if not has_delete_pattern and not has_keys_method:
            self.stdout.write(
                self.style.ERROR(
                    "ERROR: Cache backend doesn't support pattern operations!"
                )
            )
            self.stdout.write(
                self.style.ERROR(
                    "This means cache invalidation won't work. Using DummyCache or LocMemCache?"
                )
            )
            return

        # Build pattern
        pattern = custom_pattern or f"{CACHE_ENV_PREFIX}:api:*user={user_id}*"
        self.stdout.write(f"Pattern: {self.style.WARNING(pattern)}\n")

        # Try to list matching keys
        self.stdout.write(self.style.SUCCESS("Searching for matching cache keys...\n"))

        try:
            if has_keys_method:
                matching_keys = list(cache.keys(pattern))
                self.stdout.write(
                    f"Found {self.style.SUCCESS(len(matching_keys))} matching keys:\n"
                )

                if matching_keys:
                    for i, key in enumerate(matching_keys[:20], 1):  # Show first 20
                        self.stdout.write(f"  {i}. {key}")

                    if len(matching_keys) > 20:
                        self.stdout.write(
                            f"  ... and {len(matching_keys) - 20} more keys"
                        )

                    # Show sample cache value
                    if matching_keys:
                        sample_key = matching_keys[0]
                        sample_value = cache.get(sample_key)
                        self.stdout.write(
                            f"\nSample cache value for: {self.style.WARNING(sample_key)}"
                        )
                        self.stdout.write(f"Type: {type(sample_value)}")
                        if isinstance(sample_value, dict):
                            self.stdout.write(f"Keys: {list(sample_value.keys())[:5]}")
                else:
                    self.stdout.write(
                        self.style.WARNING(
                            "  \u26a0\ufe0f  No matching keys found! This means either:"
                        )
                    )
                    self.stdout.write("    1. User has no cached data")
                    self.stdout.write(
                        "    2. Pattern doesn't match cache key structure"
                    )
                    self.stdout.write("    3. Cache was recently cleared or expired\n")

                    # Try alternative patterns
                    self.stdout.write(
                        self.style.SUCCESS("\nTrying alternative patterns...\n")
                    )
                    alt_patterns = [
                        f"{CACHE_ENV_PREFIX}:api:*",
                        f"{CACHE_ENV_PREFIX}:*user={user_id}*",
                        f"*user={user_id}*",
                    ]

                    for alt_pattern in alt_patterns:
                        alt_keys = list(cache.keys(alt_pattern))
                        self.stdout.write(
                            f"  Pattern '{alt_pattern}': {len(alt_keys)} keys"
                        )
                        if alt_keys and len(alt_keys) <= 5:
                            for key in alt_keys[:5]:
                                self.stdout.write(f"    - {key}")

            elif has_delete_pattern:
                self.stdout.write(
                    self.style.WARNING(
                        "keys() not available, can only test delete_pattern"
                    )
                )
            else:
                self.stdout.write(self.style.ERROR("No pattern operations available!"))
                return

        except Exception as e:
            self.stdout.write(self.style.ERROR(f"\nERROR listing keys: {e}"))
            logger.error(f"Cache key listing failed: {e}", exc_info=True)

        # Test invalidation if requested
        if should_invalidate:
            self.stdout.write(self.style.WARNING(f"\n{'='*80}"))
            self.stdout.write(self.style.WARNING("INVALIDATING CACHE..."))
            self.stdout.write(self.style.WARNING(f"{'='*80}\n"))

            try:
                deleted_count = invalidate_user_api_cache(user_id)
                if deleted_count > 0:
                    self.stdout.write(
                        self.style.SUCCESS(
                            f"\u2705 Successfully deleted {deleted_count} cache keys"
                        )
                    )
                else:
                    self.stdout.write(
                        self.style.ERROR(
                            "\u26a0\ufe0f  WARNING: No keys were deleted! Check logs for details."
                        )
                    )

            except Exception as e:
                self.stdout.write(self.style.ERROR(f"\u274c Invalidation failed: {e}"))
                logger.error(f"Cache invalidation failed: {e}", exc_info=True)

        else:
            self.stdout.write(
                self.style.WARNING(
                    "\n(Dry run - use --invalidate to actually clear cache)"
                )
            )

        self.stdout.write(self.style.SUCCESS(f"\n{'='*80}"))
        self.stdout.write(self.style.SUCCESS("Debug complete!"))
        self.stdout.write(self.style.SUCCESS(f"{'='*80}\n"))
