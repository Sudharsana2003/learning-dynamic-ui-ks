"""
Management command to warm cache with hot data.

Preloads frequently accessed data into cache to improve initial response times
after deployment or cache clear.

Usage:
    python manage.py warm_cache
    python manage.py warm_cache --count 20
    python manage.py warm_cache --verbose
"""

import logging

from django.core.management.base import BaseCommand

from core.cache.config import CACHE_WARMING_SHOW_COUNT, ENABLE_CACHE_WARMING

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Warm cache with frequently accessed data"

    def add_arguments(self, parser):
        parser.add_argument(
            "--count",
            type=int,
            default=CACHE_WARMING_SHOW_COUNT,
            help=f"Number of hot shows to warm (default: {CACHE_WARMING_SHOW_COUNT})",
        )
        parser.add_argument(
            "--verbose",
            action="store_true",
            help="Show detailed warming progress",
        )

    def handle(self, *args, **options):
        count = options.get("count")
        verbose = options.get("verbose")

        if not ENABLE_CACHE_WARMING:
            self.stdout.write(
                self.style.WARNING(
                    "Cache warming is disabled. Set ENABLE_CACHE_WARMING=true to enable."
                )
            )
            return

        self.stdout.write("\n" + "=" * 60)
        self.stdout.write("Cache Warming Started")
        self.stdout.write("=" * 60 + "\n")

        # Warm show episode lists
        warmed_shows = self._warm_show_episodes(count, verbose)

        # Warm show metadata
        warmed_metadata = self._warm_show_metadata(count, verbose)

        self.stdout.write("\n" + "=" * 60)
        self.stdout.write(
            self.style.SUCCESS(
                f"✓ Cache warming completed: {warmed_shows} shows, {warmed_metadata} metadata"
            )
        )
        self.stdout.write("=" * 60 + "\n")

    def _warm_show_episodes(self, count: int, verbose: bool) -> int:
        """Warm episode list cache for hot shows."""
        from django.conf import settings

        from contents.cache_service import content_cache
        from contents.models import Show

        try:
            # Get most popular shows (by view count or ordering)
            # Adjust this query based on your analytics model
            hot_shows = Show.objects.filter(is_active=True).order_by("-id")[:count]

            warmed_count = 0
            for show in hot_shows:
                # Warm for each supported language
                for lang_code, lang_name in settings.LANGUAGES:
                    try:
                        # This will cache the episode list
                        episodes = content_cache.get_show_episodes(
                            show_id=show.id,
                            language_code=lang_code,
                            use_cache=True,
                        )

                        if verbose:
                            self.stdout.write(
                                f"  ✓ Warmed show {show.id} episodes ({lang_code}): {len(episodes)} episodes"
                            )

                        warmed_count += 1

                    except Exception as e:
                        if verbose:
                            self.stdout.write(
                                self.style.ERROR(
                                    f"  ✗ Failed show {show.id} ({lang_code}): {e}"
                                )
                            )

            self.stdout.write(
                self.style.SUCCESS(f"✓ Warmed {warmed_count} show episode caches")
            )
            return warmed_count

        except Exception as e:
            self.stdout.write(self.style.ERROR(f" ✗ Episode warming failed: {e}"))
            return 0

    def _warm_show_metadata(self, count: int, verbose: bool) -> int:
        """Warm metadata cache for hot shows."""
        from contents.cache_service import content_cache
        from contents.models import Show

        try:
            hot_shows = Show.objects.filter(is_active=True).order_by("-id")[:count]

            warmed_count = 0
            for show in hot_shows:
                try:
                    # This will cache the metadata
                    metadata = content_cache.get_show_metadata(
                        show_id=show.id,
                        use_cache=True,
                    )

                    if verbose:
                        self.stdout.write(
                            f"  ✓ Warmed show {show.id} metadata: {metadata.get('episode_count', 0)} episodes"
                        )

                    warmed_count += 1

                except Exception as e:
                    if verbose:
                        self.stdout.write(
                            self.style.ERROR(f"  ✗ Failed show {show.id} metadata: {e}")
                        )

            self.stdout.write(
                self.style.SUCCESS(f"✓ Warmed {warmed_count} show metadata caches")
            )
            return warmed_count

        except Exception as e:
            self.stdout.write(self.style.ERROR(f"✗ Metadata warming failed: {e}"))
            return 0
