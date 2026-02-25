"""
Management command to warm cache with hot data.

Preloads frequently accessed data into cache to improve initial response times
after deployment or cache clear.

Usage:
    python manage.py warm_cache
    python manage.py warm_cache --count 50
    python manage.py warm_cache --api --verbose
    python manage.py warm_cache --force  # bypass ENABLE_CACHE_WARMING check
"""

import logging

from django.core.management.base import BaseCommand

from core.cache.config import ENABLE_CACHE_WARMING

logger = logging.getLogger(__name__)

DEFAULT_WARMING_COUNT = 50


class Command(BaseCommand):
    help = (
        "Warm cache with frequently accessed data (service layer + optional API layer)"
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--count",
            type=int,
            default=DEFAULT_WARMING_COUNT,
            help=f"Number of hot shows to warm (default: {DEFAULT_WARMING_COUNT})",
        )
        parser.add_argument(
            "--verbose",
            action="store_true",
            help="Show detailed warming progress",
        )
        parser.add_argument(
            "--api",
            action="store_true",
            help="Also warm API response caches (genres, popular show pages)",
        )
        parser.add_argument(
            "--force",
            action="store_true",
            help="Run even if ENABLE_CACHE_WARMING is false",
        )

    def handle(self, *args, **options):
        count = options.get("count")
        verbose = options.get("verbose")
        warm_api = options.get("api")
        force = options.get("force")

        if not ENABLE_CACHE_WARMING and not force:
            self.stdout.write(
                self.style.WARNING(
                    "Cache warming is disabled. Set ENABLE_CACHE_WARMING=true or use --force."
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

        # Warm API response caches
        warmed_api = 0
        if warm_api:
            warmed_api = self._warm_api_responses(verbose)

        self.stdout.write("\n" + "=" * 60)
        summary = f"Cache warming completed: {warmed_shows} episode caches, {warmed_metadata} metadata"
        if warm_api:
            summary += f", {warmed_api} API responses"
        self.stdout.write(self.style.SUCCESS(f"✓ {summary}"))
        self.stdout.write("=" * 60 + "\n")

    def _warm_show_episodes(self, count: int, verbose: bool) -> int:
        """Warm episode list cache for hot shows."""
        from django.conf import settings

        from contents.cache_service import content_cache
        from contents.models import Show

        try:
            hot_shows = Show.objects.filter(is_active=True).order_by("-id")[:count]

            warmed_count = 0
            for show in hot_shows:
                # Warm for each supported language
                for lang_code, lang_name in settings.LANGUAGES:
                    try:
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

    def _warm_api_responses(self, verbose: bool) -> int:
        """
        Warm API response caches (genre list, popular show combinations).

        Simulates GET requests to cacheable endpoints so they're pre-populated
        in Redis for the first real users after deployment.
        """
        from django.conf import settings
        from django.test import RequestFactory

        warmed_count = 0
        factory = RequestFactory()

        # Warm genre list for each language
        try:
            from contents.views import GenreListAPIView

            for lang_code, lang_name in settings.LANGUAGES:
                try:
                    request = factory.get(
                        "/api/contents/genres/",
                        HTTP_ACCEPT_LANGUAGE=lang_code,
                    )
                    # Set minimal attributes needed by the view
                    request.user = type(
                        "AnonymousUser", (), {"is_authenticated": False}
                    )()

                    view = GenreListAPIView.as_view()
                    response = view(request)

                    if response.status_code == 200:
                        warmed_count += 1
                        if verbose:
                            self.stdout.write(f"  ✓ Warmed genre list ({lang_code})")

                except Exception as e:
                    if verbose:
                        self.stdout.write(
                            self.style.ERROR(
                                f"  ✗ Failed genre list ({lang_code}): {e}"
                            )
                        )

        except Exception as e:
            if verbose:
                self.stdout.write(self.style.ERROR(f"  ✗ Genre warming failed: {e}"))

        self.stdout.write(
            self.style.SUCCESS(f"✓ Warmed {warmed_count} API response caches")
        )
        return warmed_count
