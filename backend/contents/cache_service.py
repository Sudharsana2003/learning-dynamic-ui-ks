"""
Content Caching Service - Service Layer Cache (TIER 2).

Handles caching for:
- Show episode lists with translations
- Show metadata aggregation (view counts, ratings, episode counts)

TTL: 30 minutes (SERVICE_LAYER_CACHE_TTL)
"""

import logging
from typing import Dict, List, Optional

from core.cache.config import (
    CACHE_TTL_SERVICE_LAYER,
    CACHE_VERSION_CONTENT,
    SHOW_EPISODES_CACHE_ENABLED,
    SHOW_METADATA_CACHE_ENABLED,
)
from core.cache.utils import BaseCacheService, CacheKeyBuilder

logger = logging.getLogger(__name__)


class ContentCacheService(BaseCacheService):
    """
    Caches content-related data with multi-table join optimization.

    Key Features:
    - Caches show episode lists with translations
    - Caches computed metadata (aggregations)
    - User-language aware cache keys
    - Signal-based invalidation support
    """

    def __init__(self):
        super().__init__(default_ttl=CACHE_TTL_SERVICE_LAYER)

    # ========================================================================
    # Show Episodes with Translations
    # ========================================================================

    def get_show_episodes(
        self,
        show_id: int,
        language_code: str = "en",
        use_cache: bool = True,
    ) -> List[Dict]:
        """
        Get episode list for a show with translations.

        Caches the result of expensive multi-table joins:
        - Show → Episodes → Episode Translations

        Args:
            show_id: Show ID
            language_code: Language code for translations
            use_cache: Whether to use cache (disable for testing)

        Returns:
            List of episode dictionaries with translated fields
        """
        if not SHOW_EPISODES_CACHE_ENABLED or not use_cache:
            return self._fetch_show_episodes_from_db(show_id, language_code)

        cache_key = CacheKeyBuilder.for_show_episodes(
            show_id=show_id,
            language_code=language_code,
            version=CACHE_VERSION_CONTENT,
        )

        return self.get_cached(
            key=cache_key,
            fallback_func=lambda: self._fetch_show_episodes_from_db(
                show_id, language_code
            ),
            ttl=self.default_ttl,
        )

    def _fetch_show_episodes_from_db(
        self,
        show_id: int,
        language_code: str,
    ) -> List[Dict]:
        """
        Fetch show episodes from database with translations.

        This is the expensive multi-table join we want to cache.
        Uses DRF serializer for consistent data format.
        """
        from django.utils import translation

        from contents.models import Episode
        from contents.serializers import EpisodeListSerializer

        try:
            # Query episodes with prefetch to reduce queries
            episodes = (
                Episode.objects.filter(
                    show_id=show_id,
                    is_active=True,
                )
                .select_related("show")
                .prefetch_related("audio_tracks")
                .order_by("episode_number")
            )

            # Use DRF serializer with language context for translations
            with translation.override(language_code):
                serializer = EpisodeListSerializer(
                    episodes, many=True, context={"language_code": language_code}
                )
                episode_list = serializer.data

            self.logger.debug(
                f"Fetched {len(episode_list)} episodes for show {show_id} "
                f"(language: {language_code})"
            )

            return episode_list

        except Exception as e:
            self.logger.error(f"Error fetching episodes for show {show_id}: {e}")
            return []

    def invalidate_show_episodes(
        self,
        show_id: int,
        language_code: Optional[str] = None,
    ) -> int:
        """
        Invalidate cached episode list for a show.

        If language_code is None, invalidates ALL language variants.

        Args:
            show_id: Show ID
            language_code: Optional language code (invalidates all if not specified)

        Returns:
            Number of cache keys deleted
        """
        if language_code:
            # Invalidate specific language
            cache_key = CacheKeyBuilder.for_show_episodes(
                show_id=show_id,
                language_code=language_code,
                version=CACHE_VERSION_CONTENT,
            )
            self.delete_cached(cache_key)
            return 1
        else:
            # Invalidate all language variants using pattern
            pattern = f"{CacheKeyBuilder.pattern_for_entity('content', 'show', show_id)}episodes:*"
            deleted = self.delete_pattern(pattern)
            self.logger.info(
                f"Invalidated {deleted} episode cache entries for show {show_id}"
            )
            return deleted

    # ========================================================================
    # Show Metadata Aggregation
    # ========================================================================

    def get_show_metadata(
        self,
        show_id: int,
        use_cache: bool = True,
    ) -> Dict:
        """
        Get aggregated metadata for a show.

        Caches computed data:
        - Episode count
        - Total views
        - Average rating
        - Last updated timestamp

        Args:
            show_id: Show ID
            use_cache: Whether to use cache

        Returns:
            Dictionary with metadata
        """
        if not SHOW_METADATA_CACHE_ENABLED or not use_cache:
            return self._fetch_show_metadata_from_db(show_id)

        cache_key = CacheKeyBuilder.for_show_metadata(
            show_id=show_id,
            version=CACHE_VERSION_CONTENT,
        )

        return self.get_cached(
            key=cache_key,
            fallback_func=lambda: self._fetch_show_metadata_from_db(show_id),
            ttl=self.default_ttl,
        )

    def _fetch_show_metadata_from_db(self, show_id: int) -> Dict:
        """
        Fetch computed metadata from database (expensive aggregations).
        Uses DRF serializer for consistent data format.
        """
        from contents.models import Episode, Show
        from contents.serializers import ShowMetadataSerializer

        try:
            show = Show.objects.get(id=show_id)

            # Count episodes (exclude inactive seasons)
            from django.db.models import Q

            episode_count = Episode.objects.filter(
                Q(show_id=show_id),
                Q(is_active=True),
                Q(season__isnull=True) | Q(season__is_active=True),
            ).count()

            # Calculate total views (if ViewEvent model exists)
            total_views = 0
            try:
                from analytics.models import ViewEvent

                total_views = ViewEvent.objects.filter(episode__show_id=show_id).count()
            except ImportError:
                pass  # ViewEvent model doesn't exist yet

            # Get average rating (if Rating model exists)
            avg_rating = 0.0
            try:
                from contents.models import Rating

                ratings = Rating.objects.filter(show_id=show_id)
                if ratings.exists():
                    from django.db.models import Avg

                    avg_rating = ratings.aggregate(Avg("rating"))["rating__avg"] or 0.0
            except (ImportError, AttributeError):
                pass  # Rating model doesn't exist

            # Use serializer for consistent format
            data = {
                "show_id": show_id,
                "episode_count": episode_count,
                "total_views": total_views,
                "average_rating": round(avg_rating, 2),
                "is_active": show.is_active,
                "last_updated": (
                    show.updated_at if hasattr(show, "updated_at") else None
                ),
            }

            serializer = ShowMetadataSerializer(data=data)
            serializer.is_valid(raise_exception=True)

            self.logger.info(f"Fetched metadata for show {show_id}")
            return serializer.validated_data

        except Show.DoesNotExist:
            self.logger.warning(f"Show {show_id} does not exist")
            return {}
        except Exception as e:
            self.logger.error(f"Error fetching metadata for show {show_id}: {e}")
            return {}

    def invalidate_show_metadata(self, show_id: int) -> bool:
        """
        Invalidate cached metadata for a show.

        Args:
            show_id: Show ID

        Returns:
            True if successful
        """
        cache_key = CacheKeyBuilder.for_show_metadata(
            show_id=show_id,
            version=CACHE_VERSION_CONTENT,
        )

        success = self.delete_cached(cache_key)
        if success:
            self.logger.info(f"Invalidated metadata cache for show {show_id}")
        return success

    # ========================================================================
    # Bulk Invalidation Utilities
    # ========================================================================

    def invalidate_show_all_caches(self, show_id: int) -> int:
        """
        Invalidate ALL caches related to a show (episodes + metadata).

        Use when show is updated, deleted, or undergoes major changes.

        Args:
            show_id: Show ID

        Returns:
            Number of cache keys deleted
        """
        deleted_count = self.invalidate_entity("content", "show", show_id)
        self.logger.info(
            f"Bulk invalidated {deleted_count} cache entries for show {show_id}"
        )
        return deleted_count


# ============================================================================
# Singleton Instance
# ============================================================================

content_cache = ContentCacheService()
