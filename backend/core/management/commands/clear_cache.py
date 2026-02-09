"""
Management command to clear cache entries.

Usage:
    python manage.py clear_cache --all
    python manage.py clear_cache --pattern "prod:content:show:*"
    python manage.py clear_cache --service content
"""

from django.core.cache import cache
from django.core.management.base import BaseCommand

from core.cache.utils import BaseCacheService


class Command(BaseCommand):
    help = "Clear cache entries with pattern support"

    def add_arguments(self, parser):
        parser.add_argument(
            "--all",
            action="store_true",
            help="Clear ALL cache entries (use with caution)",
        )
        parser.add_argument(
            "--pattern",
            type=str,
            help="Clear cache keys matching pattern (Redis only)",
        )
        parser.add_argument(
            "--service",
            type=str,
            choices=["content", "coins", "user", "analytics", "api"],
            help="Clear all caches for a specific service",
        )

    def handle(self, *args, **options):
        clear_all = options.get("all")
        pattern = options.get("pattern")
        service = options.get("service")

        if not any([clear_all, pattern, service]):
            self.stdout.write(
                self.style.ERROR("Error: Specify --all, --pattern, or --service")
            )
            return

        cache_service = BaseCacheService()

        # Clear all cache
        if clear_all:
            self.stdout.write(self.style.WARNING("\nClearing ALL cache entries..."))
            cache.clear()
            self.stdout.write(self.style.SUCCESS("✓ All cache cleared"))

        # Clear by pattern
        elif pattern:
            self.stdout.write(f"\nClearing keys matching pattern: {pattern}")
            deleted = cache_service.delete_pattern(pattern)
            if deleted > 0:
                self.stdout.write(
                    self.style.SUCCESS(f"✓ Cleared {deleted} cache entries")
                )
            else:
                self.stdout.write(
                    self.style.WARNING("No cache entries matched the pattern")
                )

        # Clear by service
        elif service:
            from core.cache.config import CACHE_ENV_PREFIX

            pattern = f"{CACHE_ENV_PREFIX}:{service}:*"
            self.stdout.write(f"\nClearing all {service} service caches...")
            deleted = cache_service.delete_pattern(pattern)
            if deleted > 0:
                self.stdout.write(
                    self.style.SUCCESS(
                        f"✓ Cleared {deleted} cache entries for {service}"
                    )
                )
            else:
                self.stdout.write(
                    self.style.WARNING(f"No cache entries found for {service}")
                )

        self.stdout.write("")
