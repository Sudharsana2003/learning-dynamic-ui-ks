"""
Django Signal Handlers for Cache Invalidation.

Implements automatic cache invalidation when models change:
- Episode changes → invalidate show episode list cache
- Show changes → invalidate show metadata cache
- CoinTransaction changes → invalidate user balance cache
- ViewEvent changes → invalidate show metadata cache

Trade-offs:
- Pro: Automatic, consistent invalidation
- Pro: No manual invalidation code in views/services
- Con: Signal overhead on every save
- Con: Bulk operations may trigger many signals

Mitigation: Use bulk-safe invalidation patterns.
"""

import logging

from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

logger = logging.getLogger(__name__)

# ============================================================================
# Content Model Signals
# ============================================================================


@receiver(post_save, sender="contents.Episode")
def invalidate_episode_caches(sender, instance, created, **kwargs):
    """
    Invalidate caches when an Episode is saved.

    Invalidates:
    - Show episode list cache (all language variants)
    - Show metadata cache (episode count changed if created/deleted)

    Triggered by:
    - New episode created
    - Episode updated (title, status, video, etc.)
    """
    try:
        from contents.cache_service import content_cache

        episode = instance
        show_id = episode.show_id

        # Invalidate episode list cache for all languages
        deleted = content_cache.invalidate_show_episodes(show_id=show_id)

        # If new episode created, also invalidate metadata (count changed)
        if created:
            content_cache.invalidate_show_metadata(show_id=show_id)
            logger.info(
                f"Cache invalidated for show {show_id} after episode created (id: {episode.id})"
            )
        else:
            logger.debug(
                f"Episode list cache invalidated for show {show_id} ({deleted} keys)"
            )

    except Exception as e:
        logger.error(f"Error invalidating cache after Episode save: {e}")


@receiver(post_delete, sender="contents.Episode")
def invalidate_episode_caches_on_delete(sender, instance, **kwargs):
    """
    Invalidate caches when an Episode is deleted.

    Invalidates:
    - Show episode list cache
    - Show metadata cache (episode count changed)
    """
    try:
        from contents.cache_service import content_cache

        episode = instance
        show_id = episode.show_id

        # Invalidate both episode list and metadata
        content_cache.invalidate_show_episodes(show_id=show_id)
        content_cache.invalidate_show_metadata(show_id=show_id)

        logger.info(
            f"Cache invalidated for show {show_id} after episode deleted (id: {episode.id})"
        )

    except Exception as e:
        logger.error(f"Error invalidating cache after Episode delete: {e}")


@receiver(post_save, sender="contents.Show")
def invalidate_show_caches(sender, instance, created, **kwargs):
    """
    Invalidate caches when a Show is saved.

    Invalidates:
    - Show metadata cache

    Note: Does NOT invalidate episode list cache unless show is deactivated
    (optimization to avoid over-invalidation).
    """
    try:
        from contents.cache_service import content_cache

        show = instance

        # Always invalidate metadata
        content_cache.invalidate_show_metadata(show_id=show.id)

        # If show is deactivated, invalidate episode list too
        if not show.is_active:
            content_cache.invalidate_show_episodes(show_id=show.id)
            logger.info(f"Show {show.id} deactivated - all caches invalidated")
        else:
            logger.debug(f"Show metadata cache invalidated for show {show.id}")

    except Exception as e:
        logger.error(f"Error invalidating cache after Show save: {e}")


# ============================================================================
# Trailer Signals
# ============================================================================


@receiver(post_save, sender="contents.Trailer")
def invalidate_trailer_caches(sender, instance, created, **kwargs):
    """
    Invalidate trailer-related API caches when a Trailer is saved.

    Invalidates:
    - Trailer list cache (get_trailers_list)
    - Trailer playback cache (TrailerPlaybackView)
    """
    try:
        trailer = instance
        show_id = trailer.show_id

        # Invalidate API caches for all users who viewed this show's trailers
        from django.core.cache import cache

        from core.cache.config import CACHE_ENV_PREFIX

        # Clear trailer list and playback API caches
        if hasattr(cache, "delete_pattern"):
            cache.delete_pattern(f"{CACHE_ENV_PREFIX}:api:*get_trailers_list*")
            cache.delete_pattern(f"{CACHE_ENV_PREFIX}:api:*get*trailer*{trailer.id}*")

        logger.info(
            f"Trailer caches invalidated for show {show_id} (trailer: {trailer.id})"
        )

    except Exception as e:
        logger.error(f"Error invalidating cache after Trailer save: {e}")


@receiver(post_delete, sender="contents.Trailer")
def invalidate_trailer_caches_on_delete(sender, instance, **kwargs):
    """Invalidate trailer caches when a Trailer is deleted."""
    try:
        from django.core.cache import cache

        from core.cache.config import CACHE_ENV_PREFIX

        if hasattr(cache, "delete_pattern"):
            cache.delete_pattern(f"{CACHE_ENV_PREFIX}:api:*get_trailers_list*")

        logger.info(f"Trailer caches invalidated after trailer {instance.id} deleted")

    except Exception as e:
        logger.error(f"Error invalidating cache after Trailer delete: {e}")


# ============================================================================
# Season Signals
# ============================================================================


@receiver(post_save, sender="contents.Season")
def invalidate_season_caches(sender, instance, created, **kwargs):
    """
    Invalidate season-related API caches when a Season is saved.

    Invalidates:
    - Show seasons cache (ShowSeasonsAPIView)
    - Episode list caches (grouped by season)
    """
    try:
        from contents.cache_service import content_cache

        season = instance
        show_id = season.show_id

        # Invalidate service-layer episode caches (seasons affect grouping)
        content_cache.invalidate_show_episodes(show_id=show_id)

        # Invalidate API response caches for season views
        from django.core.cache import cache

        from core.cache.config import CACHE_ENV_PREFIX

        if hasattr(cache, "delete_pattern"):
            cache.delete_pattern(f"{CACHE_ENV_PREFIX}:api:*get*{show_id}*")

        logger.info(
            f"Season caches invalidated for show {show_id} (season: {season.id})"
        )

    except Exception as e:
        logger.error(f"Error invalidating cache after Season save: {e}")


# Reservation: No signal — reservation status is not critical for UX.
# Frontend handles optimistic updates; TTL expiry (30m) is sufficient.

# ============================================================================
# Episode Unlock Signals
# ============================================================================


@receiver(post_save, sender="user_progress.UserEpisodeUnlock")
def invalidate_episode_unlock_cache(sender, instance, created, **kwargs):
    """
    Invalidate user's episode list cache when an episode is unlocked.

    This fixes stale locked status after unlock - the user's cached episode
    list will be refreshed to show the newly unlocked episode.
    """
    try:
        user_id = instance.user_id
        invalidate_user_api_cache(user_id)

        if created:
            logger.debug(
                f"Episode list cache invalidated for user {user_id} after unlock"
            )

    except Exception as e:
        logger.error(f"Error invalidating cache after EpisodeUnlock save: {e}")


# ============================================================================
# Coin Management Signals
# ============================================================================


@receiver(post_save, sender="coin_management.CoinTransaction")
def invalidate_user_balance_cache(sender, instance, created, **kwargs):
    """
    Invalidate user balance cache when a transaction is created/updated.

    Invalidates:
    - User coin balance cache

    Triggered by:
    - Coin purchase
    - Episode unlock (coins deducted)
    - Refund
    - Admin adjustment
    """
    try:
        from coin_management.cache_service import coin_cache

        transaction = instance
        user_id = transaction.user_id

        # Invalidate user's balance cache
        coin_cache.invalidate_user_balance(user_id=user_id)

        if created:
            logger.debug(
                f"Balance cache invalidated for user {user_id} after transaction {transaction.id}"
            )

    except Exception as e:
        logger.error(f"Error invalidating balance cache after Transaction save: {e}")


@receiver(post_save, sender="coin_management.UserCoin")
def invalidate_coin_account_cache(sender, instance, created, **kwargs):
    """
    Invalidate balance cache when UserCoin is directly modified.

    This catches admin edits or balance adjustments not via transactions.
    """
    try:
        from coin_management.cache_service import coin_cache

        coin_account = instance
        user_id = coin_account.user_id

        coin_cache.invalidate_user_balance(user_id=user_id)

        if not created:  # Only log updates, not new accounts
            logger.info(
                f"Balance cache invalidated for user {user_id} after UserCoin update"
            )

    except Exception as e:
        logger.error(f"Error invalidating cache after UserCoin save: {e}")


# ============================================================================
# Analytics Signals (Optional - Commented out as ViewEvent/AnalyticsEvent model doesn't exist)
# ============================================================================

# ViewEvent model doesn't exist in analytics app
# Uncomment and update if view count tracking needs cache invalidation:
"""
try:

    @receiver(post_save, sender="analytics.AnalyticsEvent")
    def invalidate_show_view_count_cache(sender, instance, created, **kwargs):
        \"\"\"
        Invalidate show metadata cache when view count changes.

        Trade-off: This can be VERY high volume (every video view).
        Consider:
        1. Longer TTL on metadata cache (let it expire naturally)
        2. Batch invalidation (every N views)
        3. Async invalidation (celery task)

        Default: Enabled but logged at DEBUG level to reduce noise.
        \"\"\"
        if not created:
            return  # Only invalidate on new views, not updates

        try:
            from contents.cache_service import content_cache

            view_event = instance

            # Get show_id from episode (requires episode relationship)
            if hasattr(view_event, "episode") and view_event.episode:
                show_id = view_event.episode.show_id

                # Invalidate show metadata (includes view count)
                content_cache.invalidate_show_metadata(show_id=show_id)

                logger.debug(
                    f"Show metadata cache invalidated for show {show_id} after view event"
                )

        except Exception as e:
            logger.error(f"Error invalidating cache after AnalyticsEvent save: {e}")

except Exception:
    # AnalyticsEvent model doesn't exist yet - skip signal registration
    pass
"""


# ============================================================================
# Bulk Operation Optimization
# ============================================================================


def bulk_invalidate_show_caches(show_ids: list) -> int:
    """
    Utility function for bulk cache invalidation.

    Use this when performing bulk operations instead of relying on signals
    to avoid triggering hundreds of individual invalidations.

    Example:
        # Bulk update episodes
        Episode.objects.filter(show_id=123).update(is_active=False)
        # Manually invalidate once
        bulk_invalidate_show_caches([123])

    Args:
        show_ids: List of show IDs to invalidate

    Returns:
        Total number of cache keys deleted
    """
    from contents.cache_service import content_cache

    total_deleted = 0
    for show_id in show_ids:
        deleted = content_cache.invalidate_show_all_caches(show_id)
        total_deleted += deleted

    logger.info(
        f"Bulk invalidated {total_deleted} cache keys for {len(show_ids)} shows"
    )
    return total_deleted


def bulk_invalidate_user_balances(user_ids: list) -> int:
    """
    Utility function for bulk user balance cache invalidation.

    Use this when performing bulk coin operations.

    Args:
        user_ids: List of user IDs to invalidate

    Returns:
        Number of caches invalidated
    """
    from coin_management.cache_service import coin_cache

    deleted = coin_cache.invalidate_multiple_users(user_ids)
    logger.info(f"Bulk invalidated {deleted} user balance caches")
    return deleted


# ============================================================================
# User-Specific API Cache Invalidation
# ============================================================================


def invalidate_user_api_cache(user_id: int, endpoints: list = None) -> int:
    """
    Invalidate user-specific API caches.

    Args:
        user_id: User ID whose caches to invalidate
        endpoints: Optional list of specific endpoints to invalidate.
                   If None, invalidates all user API caches.

    Returns:
        Number of cache keys deleted
    """
    from django.core.cache import cache

    from core.cache.config import CACHE_ENV_PREFIX

    deleted = 0
    pattern = f"{CACHE_ENV_PREFIX}:api:*user={user_id}*"

    logger.info(
        f"[CACHE INVALIDATION] Attempting to invalidate cache for user {user_id} "
        f"with pattern: {pattern}"
    )

    if endpoints:
        # Invalidate specific endpoints
        for endpoint in endpoints:
            endpoint_pattern = f"{CACHE_ENV_PREFIX}:api:*{endpoint}*user={user_id}*"
            try:
                # Use delete_pattern if available (django-redis)
                if hasattr(cache, "delete_pattern"):
                    endpoint_deleted = cache.delete_pattern(endpoint_pattern)
                    if endpoint_deleted is None or endpoint_deleted == 0:
                        if hasattr(cache, "keys"):
                            matching_keys = list(cache.keys(endpoint_pattern))
                            endpoint_deleted = 0
                            for key in matching_keys:
                                if cache.delete(key):
                                    endpoint_deleted += 1
                            logger.info(
                                f"[CACHE INVALIDATION] Fallback deleted {endpoint_deleted} keys "
                                f"for endpoint pattern: {endpoint_pattern}"
                            )
                    else:
                        logger.info(
                            f"[CACHE INVALIDATION] Deleted {endpoint_deleted} keys "
                            f"for endpoint pattern: {endpoint_pattern}"
                        )

                    deleted += endpoint_deleted
            except Exception as e:
                logger.error(
                    f"[CACHE INVALIDATION] Failed to delete pattern {endpoint_pattern}: {e}",
                    exc_info=True,
                )
    else:
        # Invalidate all user API caches
        try:
            if hasattr(cache, "delete_pattern"):
                deleted = cache.delete_pattern(pattern)
                if deleted is None or deleted == 0:
                    logger.warning(
                        f"[CACHE INVALIDATION] delete_pattern returned {deleted}, "
                        "falling back to individual key deletion"
                    )
                    deleted = 0

                    if hasattr(cache, "keys"):
                        try:
                            matching_keys = list(cache.keys(pattern))
                            if matching_keys:
                                logger.info(
                                    f"[CACHE INVALIDATION] Fallback found {len(matching_keys)} keys to delete"
                                )
                                for key in matching_keys:
                                    if cache.delete(key):
                                        deleted += 1
                                logger.info(
                                    f"[CACHE INVALIDATION] Fallback: Deleted {deleted} keys individually"
                                )
                            else:
                                logger.info(
                                    "[CACHE INVALIDATION] Fallback: No matching keys found"
                                )
                        except Exception as e:
                            logger.error(
                                f"[CACHE INVALIDATION] Fallback also failed: {e}",
                                exc_info=True,
                            )
                    else:
                        logger.error(
                            "[CACHE INVALIDATION] keys() method also unavailable!"
                        )
                else:
                    logger.info(
                        f"[CACHE INVALIDATION] delete_pattern deleted {deleted} cache keys "
                        f"for user {user_id}"
                    )
            else:
                logger.error(
                    "[CACHE INVALIDATION] No pattern deletion method available! "
                    "Cache backend may not support pattern matching."
                )
        except Exception as e:
            logger.error(
                f"[CACHE INVALIDATION] Failed to delete pattern {pattern}: {e}",
                exc_info=True,
            )

    # Always log the result, even if 0 keys deleted (indicates a problem)
    if deleted == 0:
        logger.warning(
            f"[CACHE INVALIDATION] ⚠️  No cache keys were deleted for user {user_id}. "
            f"This may indicate: (1) no cached data exists, (2) pattern mismatch, "
            f"or (3) Redis connection issues. Pattern used: {pattern}"
        )
    else:
        logger.info(
            f"[CACHE INVALIDATION] ✅ Successfully invalidated {deleted} cache keys "
            f"for user {user_id}"
        )

    return deleted


# ============================================================================
# Bookmark / Reservation Signals
# ============================================================================
# These invalidate backend Redis cache so the next API fetch returns fresh data.
# Frontend also writes mutation responses to MMKV for immediate UI consistency.


@receiver(post_save, sender="user_progress.SavedShow")
def invalidate_following_cache_on_save(sender, instance, created, **kwargs):
    """Invalidate user's bookmark cache when a show is bookmarked."""
    try:
        user_id = instance.user_id
        invalidate_user_api_cache(user_id)
        logger.debug(f"Bookmark cache invalidated for user {user_id}")
    except Exception as e:
        logger.error(f"Error invalidating bookmark cache: {e}")


@receiver(post_delete, sender="user_progress.SavedShow")
def invalidate_following_cache_on_delete(sender, instance, **kwargs):
    """Invalidate user's bookmark cache when a show is unbookmarked."""
    try:
        user_id = instance.user_id
        invalidate_user_api_cache(user_id)
        logger.debug(f"Bookmark cache invalidated for user {user_id}")
    except Exception as e:
        logger.error(f"Error invalidating bookmark cache: {e}")


@receiver(post_save, sender="user_progress.Reservation")
def invalidate_reservation_cache_on_save(sender, instance, created, **kwargs):
    """Invalidate user's reservation cache when a show is reserved."""
    try:
        user_id = instance.user_id
        invalidate_user_api_cache(user_id)
        logger.debug(f"Reservation cache invalidated for user {user_id}")
    except Exception as e:
        logger.error(f"Error invalidating reservation cache: {e}")


@receiver(post_delete, sender="user_progress.Reservation")
def invalidate_reservation_cache_on_delete(sender, instance, **kwargs):
    """Invalidate user's reservation cache when a reservation is cancelled."""
    try:
        user_id = instance.user_id
        invalidate_user_api_cache(user_id)
        logger.debug(f"Reservation cache invalidated for user {user_id}")
    except Exception as e:
        logger.error(f"Error invalidating reservation cache: {e}")


# ============================================================================
# Signals intentionally omitted — frontend handles optimistic updates
# ============================================================================
#
# - EpisodeResumeState: fires every few seconds during playback; TTL 1h
# - VideoWatchHistory: HomeCacheService.optimisticUpdateNextEpisode(); TTL 1h
# - CustomUser (profile): profile changes are rare; TTL 1h
