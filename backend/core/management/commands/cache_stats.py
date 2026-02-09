"""
Management command to display cache statistics and health information.

Usage:
    python manage.py cache_stats
    python manage.py cache_stats --detailed
"""

from django.core.management.base import BaseCommand

from core.cache.utils import get_cache_stats, is_redis_available


class Command(BaseCommand):
    help = "Display cache statistics and health information"

    def add_arguments(self, parser):
        parser.add_argument(
            "--detailed",
            action="store_true",
            help="Show detailed Redis server information",
        )

    def handle(self, *args, **options):
        detailed = options.get("detailed", False)

        self.stdout.write("\n" + "=" * 60)
        self.stdout.write("Cache Statistics & Health")
        self.stdout.write("=" * 60 + "\n")

        # Check Redis availability
        redis_available = is_redis_available()
        self.stdout.write(self.style.HTTP_INFO("Cache Backend Status:"))
        if redis_available:
            self.stdout.write("  " + self.style.SUCCESS("✓ Redis is available"))
        else:
            self.stdout.write("  " + self.style.WARNING("⚠ Using LocMemCache fallback"))

        # Get cache metrics
        stats = get_cache_stats()

        if "hits" in stats:
            self.stdout.write("\n" + self.style.HTTP_INFO("Cache Metrics:"))
            self.stdout.write(f"  Hits: {stats['hits']}")
            self.stdout.write(f"  Misses: {stats['misses']}")
            self.stdout.write(f"  Errors: {stats['errors']}")
            self.stdout.write(f"  Hit Rate: {stats['hit_rate_percent']}%")
            self.stdout.write(f"  Avg Latency: {stats['avg_latency_ms']}ms")
            self.stdout.write(f"  Total Requests: {stats['total_requests']}")

        # Show detailed Redis info if available
        if detailed and redis_available:
            self._show_redis_info()

        self.stdout.write("\n" + "=" * 60 + "\n")

    def _show_redis_info(self):
        """Show detailed Redis server information."""
        try:
            from django.core.cache import cache

            if hasattr(cache, "_cache"):
                redis_client = cache._cache
                if hasattr(redis_client, "get_client"):
                    client = redis_client.get_client()
                    if hasattr(client, "info"):
                        redis_info = client.info()

                        self.stdout.write(
                            "\n" + self.style.HTTP_INFO("Redis Server Info:")
                        )
                        self.stdout.write(
                            f"  Version: {redis_info.get('redis_version', 'N/A')}"
                        )
                        self.stdout.write(
                            f"  Connected Clients: {redis_info.get('connected_clients', 'N/A')}"
                        )
                        self.stdout.write(
                            f"  Used Memory: {redis_info.get('used_memory_human', 'N/A')}"
                        )
                        self.stdout.write(
                            f"  Max Memory: {redis_info.get('maxmemory_human', 'N/A')}"
                        )
                        self.stdout.write(
                            f"  Evicted Keys: {redis_info.get('evicted_keys', 'N/A')}"
                        )
                        self.stdout.write(
                            f"  Ops/sec: {redis_info.get('instantaneous_ops_per_sec', 'N/A')}"
                        )

        except Exception as e:
            self.stdout.write(f"  Could not fetch detailed Redis info: {e}")
