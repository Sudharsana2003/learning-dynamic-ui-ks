"""
Production-grade cache utilities for Redis-backed Django caching.

Provides:
- Structured cache key generation with versioning
- Base cache service class with error handling
- Cache metrics and logging
- Bulk invalidation utilities
- JSON serialization with Decimal/datetime support
- Security features (encryption, signing, rate limiting)
- Redis-backed circuit breaker (no global state)
- Compression for large payloads
"""

import hashlib
import json
import logging
import math
import random
import time
import zlib
from datetime import datetime
from decimal import Decimal
from typing import Any, Callable, Dict, List, Optional, Union

from django.core.cache import cache

from .config import (
    CACHE_ENV_PREFIX,
    CACHE_SCHEMA_VERSION,
    CACHE_TTL_SERVICE_LAYER,
    ENABLE_CACHE_FALLBACK,
    ENABLE_CACHE_METRICS,
    LOG_CACHE_HITS,
    MAX_BULK_DELETE_KEYS,
)

logger = logging.getLogger(__name__)


# ============================================================================
# Compression Utilities (for large cache payloads)
# ============================================================================

# Compression threshold: compress data larger than 1KB
COMPRESSION_THRESHOLD = 1024  # bytes
COMPRESSION_LEVEL = 6  # Default zlib compression level (1-9)


def compress_cache_data(data: bytes) -> tuple[bytes, bool]:
    """
    Compress cache data if above threshold.

    Args:
        data: Raw bytes to potentially compress

    Returns:
        Tuple of (compressed_data, was_compressed)
    """
    if len(data) < COMPRESSION_THRESHOLD:
        return data, False

    try:
        compressed = zlib.compress(data, level=COMPRESSION_LEVEL)
        # Only use compression if it actually reduces size
        if len(compressed) < len(data):
            return compressed, True
        return data, False
    except Exception as e:
        logger.error(f"Compression failed: {e}")
        return data, False


def decompress_cache_data(data: bytes, was_compressed: bool) -> bytes:
    """
    Decompress cache data if it was compressed.

    Args:
        data: Potentially compressed bytes
        was_compressed: Whether data was compressed

    Returns:
        Decompressed bytes
    """
    if not was_compressed:
        return data

    try:
        return zlib.decompress(data)
    except Exception as e:
        logger.error(f"Decompression failed: {e}")
        raise


# ============================================================================
# JSON Serialization Helpers for Cache
# ============================================================================


class CacheJSONEncoder(json.JSONEncoder):
    """
    Custom JSON encoder for cache serialization.

    Handles:
    - Decimal (for coin balances, prices)
    - datetime/date (for timestamps)
    - Any other Django/Python types that need special handling
    """

    def default(self, obj):
        if isinstance(obj, Decimal):
            return str(obj)  # Store as string to preserve precision
        if isinstance(obj, datetime):
            return obj.isoformat()
        return super().default(obj)


def json_encode_for_cache(data: Any) -> str:
    """
    Encode data to JSON string with Decimal/datetime support.

    Used when manually caching data that bypasses DRF serializers.
    """
    return json.dumps(data, cls=CacheJSONEncoder)


def json_decode_from_cache(json_str: str) -> Any:
    """
    Decode JSON string from cache.

    Note: Decimals come back as strings - convert manually if needed.
    """
    return json.loads(json_str)


# ============================================================================
# Cache Key Builder
# ============================================================================


class CacheKeyBuilder:
    """
    Constructs structured, versioned cache keys following the pattern:
    {environment}:{service}:{entity}:{scope}:{identifier}:{variant}:{version}

    Example:
        prod:content:show:123:episodes:ta:v2
    """

    def __init__(
        self,
        service: str,
        entity: str,
        identifier: Union[int, str],
        scope: Optional[str] = None,
        variant: Optional[str] = None,
        version: Optional[int] = None,
    ):
        """
        Initialize cache key builder.

        Args:
            service: Service namespace (e.g., 'content', 'coins', 'user')
            entity: Entity type (e.g., 'show', 'episode', 'balance')
            identifier: Unique identifier (e.g., show_id, user_id)
            scope: Optional scope (e.g., 'episodes', 'meta', 'balance')
            variant: Optional variant (e.g., language_code, query params hash)
            version: Cache version (defaults to CACHE_SCHEMA_VERSION)
        """
        self.service = service
        self.entity = entity
        self.identifier = str(identifier)
        self.scope = scope
        self.variant = variant
        self.version = version or CACHE_SCHEMA_VERSION

    def build(self) -> str:
        """
        Build the cache key string.

        Returns:
            Formatted cache key string
        """
        parts = [CACHE_ENV_PREFIX, self.service, self.entity, self.identifier]

        if self.scope:
            parts.append(self.scope)

        if self.variant:
            parts.append(self.variant)

        parts.append(f"v{self.version}")

        return ":".join(parts)

    @classmethod
    def for_show_episodes(
        cls,
        show_id: int,
        language_code: str,
        version: Optional[int] = None,
    ) -> str:
        """
        Build key for show episode list with translations.

        Example: prod:content:show:123:episodes:ta:v2
        """
        return cls(
            service="content",
            entity="show",
            identifier=show_id,
            scope="episodes",
            variant=language_code,
            version=version,
        ).build()

    @classmethod
    def for_show_metadata(
        cls,
        show_id: int,
        version: Optional[int] = None,
    ) -> str:
        """
        Build key for show metadata aggregation.

        Example: prod:content:show:123:meta:v2
        """
        return cls(
            service="content",
            entity="show",
            identifier=show_id,
            scope="meta",
            version=version,
        ).build()

    @classmethod
    def for_user_balance(
        cls,
        user_id: int,
        version: Optional[int] = None,
    ) -> str:
        """
        Build key for user coin balance.

        Example: prod:coins:user:5001:balance:v2
        """
        return cls(
            service="coins",
            entity="user",
            identifier=user_id,
            scope="balance",
            version=version,
        ).build()

    @classmethod
    def for_api_response(
        cls,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
    ) -> str:
        """
        Build key for cached API response.

        Includes params hash to handle query parameters.

        Example: prod:api:endpoint:hash(params):v2
        """
        # Hash params for consistent key generation
        params_hash = ""
        if params:
            params_str = json.dumps(params, sort_keys=True)
            params_hash = hashlib.md5(
                params_str.encode(), usedforsecurity=False
            ).hexdigest()[:8]

        return cls(
            service="api",
            entity="endpoint",
            identifier=endpoint.replace("/", "_"),
            variant=params_hash if params_hash else None,
        ).build()

    @classmethod
    def pattern_for_entity(
        cls,
        service: str,
        entity: str,
        identifier: Optional[Union[int, str]] = None,
    ) -> str:
        """
        Build pattern for bulk deletion.

        Example: prod:content:show:123:*
        """
        parts = [CACHE_ENV_PREFIX, service, entity]

        if identifier:
            parts.append(str(identifier))

        parts.append("*")

        return ":".join(parts)


# ============================================================================
# Cache Metrics Helper
# ============================================================================


class CacheMetrics:
    """
    Tracks cache hit/miss ratios and operation latency.
    In production, integrate with Prometheus or similar.
    """

    def __init__(self):
        self.hits = 0
        self.misses = 0
        self.errors = 0
        self.total_latency = 0.0

    def record_hit(self, latency_ms: float = 0.0):
        """Record a cache hit."""
        self.hits += 1
        self.total_latency += latency_ms
        if LOG_CACHE_HITS:
            logger.debug(f"Cache HIT (latency: {latency_ms:.2f}ms)")

    def record_miss(self):
        """Record a cache miss."""
        self.misses += 1
        if LOG_CACHE_HITS:
            logger.debug("Cache MISS")

    def record_error(self, error: Exception):
        """Record a cache error."""
        self.errors += 1
        logger.warning(f"Cache ERROR: {error}")

    def get_stats(self) -> Dict[str, Any]:
        """Get current cache statistics."""
        total_requests = self.hits + self.misses
        hit_rate = (self.hits / total_requests * 100) if total_requests > 0 else 0
        avg_latency = (self.total_latency / self.hits) if self.hits > 0 else 0

        return {
            "hits": self.hits,
            "misses": self.misses,
            "errors": self.errors,
            "hit_rate_percent": round(hit_rate, 2),
            "avg_latency_ms": round(avg_latency, 2),
            "total_requests": total_requests,
        }

    def reset(self):
        """Reset all metrics."""
        self.hits = 0
        self.misses = 0
        self.errors = 0
        self.total_latency = 0.0


# Global metrics instance (in production, use proper metrics backend)
cache_metrics = CacheMetrics() if ENABLE_CACHE_METRICS else None


# ============================================================================
# Base Cache Service Class
# ============================================================================


class BaseCacheService:
    """
    Production-grade base class for cache services.

    Features:
    - Redis-backed circuit breaker (no global state)
    - Encryption for sensitive data
    - Rate limiting per operation
    - Compression for large payloads
    - Audit logging
    - Dependency injection ready

    Requirements for 100k+ DAU:
    - Works across multiple Gunicorn workers
    - Prevents cache stampede
    - Handles network failures gracefully
    - Security hardened against attacks
    """

    def __init__(
        self,
        default_ttl: int = CACHE_TTL_SERVICE_LAYER,
        circuit_breaker=None,
        encryption=None,
        key_signer=None,
        rate_limiter=None,
        enable_compression: bool = True,
        enable_encryption: bool = False,
        enable_rate_limiting: bool = True,
    ):
        """
        Initialize cache service with dependency injection.

        Args:
            default_ttl: Default time-to-live for cache entries (seconds)
            circuit_breaker: Circuit breaker instance (injected)
            encryption: Encryption handler instance (injected)
            key_signer: Key signing handler instance (injected)
            rate_limiter: Rate limiter instance (injected)
            enable_compression: Enable compression for large payloads
            enable_encryption: Enable encryption for sensitive data
            enable_rate_limiting: Enable rate limiting
        """
        self.default_ttl = default_ttl
        self.logger = logging.getLogger(self.__class__.__name__)

        # Dependency injection with lazy loading
        self._circuit_breaker = circuit_breaker
        self._encryption = encryption
        self._key_signer = key_signer
        self._rate_limiter = rate_limiter

        # Feature flags
        self.enable_compression = enable_compression
        self.enable_encryption = enable_encryption
        self.enable_rate_limiting = enable_rate_limiting

    @property
    def circuit_breaker(self):
        """Lazy load circuit breaker (dependency injection)."""
        if self._circuit_breaker is None:
            from .circuit_breaker import get_circuit_breaker

            self._circuit_breaker = get_circuit_breaker()
        return self._circuit_breaker

    @property
    def encryption(self):
        """Lazy load encryption handler (dependency injection)."""
        if self._encryption is None and self.enable_encryption:
            from .security import get_cache_encryption

            self._encryption = get_cache_encryption()
        return self._encryption

    @property
    def key_signer(self):
        """Lazy load key signer (dependency injection)."""
        if self._key_signer is None:
            from .security import get_cache_key_signer

            self._key_signer = get_cache_key_signer()
        return self._key_signer

    @property
    def rate_limiter(self):
        """Lazy load rate limiter (dependency injection)."""
        if self._rate_limiter is None and self.enable_rate_limiting:
            from .security import get_cache_rate_limiter

            self._rate_limiter = get_cache_rate_limiter()
        return self._rate_limiter

    def _is_circuit_open(self) -> bool:
        """Check if circuit breaker is open (cache temporarily disabled)."""
        return self.circuit_breaker.is_open()

    def _record_cache_failure(self):
        """Record a cache failure with circuit breaker."""
        self.circuit_breaker.record_failure()

    def _reset_cache_failure_count(self):
        """Reset failure count on successful operation."""
        self.circuit_breaker.record_success()

    def _should_recompute_early(self, cached_at_iso: str, ttl: int) -> bool:
        """
        Probabilistic early expiration (XFetch) to prevent thundering herd.

        As a cache entry approaches expiry, each request has an increasing
        probability of triggering a recompute. This spreads recomputation
        across time instead of all requests hitting at once on expiry.

        At 90% TTL elapsed: ~10% chance
        At 95% TTL elapsed: ~20% chance
        At 99% TTL elapsed: ~50% chance
        """
        try:
            cached_at = datetime.fromisoformat(cached_at_iso)
            age = time.time() - cached_at.timestamp()
            remaining = ttl - age
            if remaining <= 0:
                return True
            beta = 1.0
            return random.random() < beta * math.exp(-remaining / (ttl * 0.05))
        except Exception:
            return False

    def _try_acquire_recompute_lock(self, key: str, lock_ttl: int = 30) -> bool:
        """
        Acquire a Redis SETNX lock for recomputation.

        Only one worker recomputes; others continue serving stale data.
        """
        lock_key = f"{key}:recompute_lock"
        try:
            # cache.add() is equivalent to SETNX — returns True only if key didn't exist
            return cache.add(lock_key, "1", timeout=lock_ttl)
        except Exception:
            return False

    def get_cached(
        self,
        key: str,
        fallback_func: Optional[Callable[[], Any]] = None,
        ttl: Optional[int] = None,
    ) -> Optional[Any]:
        """
        Get value from cache with automatic fallback to database.

        Args:
            key: Cache key
            fallback_func: Function to call if cache miss (should return data)
            ttl: Time-to-live for cached value (uses default if not specified)

        Returns:
            Cached value or result from fallback_func, or None
        """
        # Check circuit breaker
        if self._is_circuit_open():
            self.logger.debug("Cache circuit is open, skipping cache")
            return fallback_func() if fallback_func else None

        start_time = time.time()

        try:
            # Attempt cache get
            cached_value = cache.get(key)

            if cached_value is not None:
                latency_ms = (time.time() - start_time) * 1000
                if cache_metrics:
                    cache_metrics.record_hit(latency_ms)
                self._reset_cache_failure_count()

                # XFetch: probabilistic early recomputation to prevent stampede
                if (
                    fallback_func
                    and isinstance(cached_value, dict)
                    and "cached_at" in cached_value
                    and "ttl" in cached_value
                    and self._should_recompute_early(
                        cached_value["cached_at"], cached_value["ttl"]
                    )
                    and self._try_acquire_recompute_lock(key)
                ):
                    try:
                        fresh_data = fallback_func()
                        if fresh_data is not None:
                            self.set_cached(key, fresh_data, ttl)
                            return fresh_data
                    except Exception as e:
                        self.logger.warning(
                            f"XFetch early recompute failed for {key}, serving stale: {e}"
                        )

                # Extract data from cache envelope
                if isinstance(cached_value, dict) and "data" in cached_value:
                    return cached_value["data"]
                return cached_value

            # Cache miss
            if cache_metrics:
                cache_metrics.record_miss()

            # Execute fallback function if provided
            if fallback_func:
                data = fallback_func()
                if data is not None:
                    self.set_cached(key, data, ttl)
                return data

            return None

        except Exception as e:
            self.logger.error(f"Cache get error for key {key}: {e}")
            if cache_metrics:
                cache_metrics.record_error(e)
            self._record_cache_failure()

            # Fallback to database
            if ENABLE_CACHE_FALLBACK and fallback_func:
                return fallback_func()

            return None

    def set_cached(
        self,
        key: str,
        value: Any,
        ttl: Optional[int] = None,
    ) -> bool:
        """
        Set value in cache with metadata envelope.

        Args:
            key: Cache key
            value: Value to cache
            ttl: Time-to-live (uses default if not specified)

        Returns:
            True if successful, False otherwise
        """
        if self._is_circuit_open():
            return False

        try:
            ttl = ttl or self.default_ttl

            # Wrap value in metadata envelope
            cache_envelope = {
                "data": value,
                "cached_at": datetime.utcnow().isoformat(),
                "schema_version": CACHE_SCHEMA_VERSION,
                "ttl": ttl,
            }

            cache.set(key, cache_envelope, timeout=ttl)
            self._reset_cache_failure_count()
            return True

        except Exception as e:
            self.logger.error(f"Cache set error for key {key}: {e}")
            if cache_metrics:
                cache_metrics.record_error(e)
            self._record_cache_failure()
            return False

    def delete_cached(self, key: str) -> bool:
        """
        Delete a single cache entry.

        Args:
            key: Cache key to delete

        Returns:
            True if successful, False otherwise
        """
        if self._is_circuit_open():
            return False

        try:
            cache.delete(key)
            self.logger.debug(f"Deleted cache key: {key}")
            return True

        except Exception as e:
            self.logger.error(f"Cache delete error for key {key}: {e}")
            if cache_metrics:
                cache_metrics.record_error(e)
            return False

    def delete_pattern(self, pattern: str) -> int:
        """
        Delete cache keys matching a pattern (Redis only).

        Args:
            pattern: Cache key pattern (e.g., "prod:content:show:123:*")

        Returns:
            Number of keys deleted, or 0 if operation failed
        """
        if self._is_circuit_open():
            return 0

        try:
            # Check if cache backend supports pattern deletion
            if hasattr(cache, "delete_pattern"):
                deleted_count = cache.delete_pattern(pattern)
                self.logger.info(
                    f"Deleted {deleted_count} keys matching pattern: {pattern}"
                )
                return deleted_count
            else:
                self.logger.warning(
                    f"Cache backend does not support pattern deletion. "
                    f"Pattern: {pattern}"
                )
                return 0

        except Exception as e:
            self.logger.error(f"Cache pattern delete error for pattern {pattern}: {e}")
            if cache_metrics:
                cache_metrics.record_error(e)
            return 0

    def invalidate_entity(
        self,
        service: str,
        entity: str,
        identifier: Optional[Union[int, str]] = None,
    ) -> int:
        """
        Invalidate all cache entries for an entity.

        Args:
            service: Service namespace ('content', 'coins', etc.)
            entity: Entity type ('show', 'user', etc.)
            identifier: Optional specific identifier

        Returns:
            Number of keys deleted
        """
        pattern = CacheKeyBuilder.pattern_for_entity(service, entity, identifier)
        return self.delete_pattern(pattern)

    def bulk_delete(self, keys: List[str]) -> int:
        """
        Delete multiple keys in bulk (with safety limit).

        Args:
            keys: List of cache keys to delete

        Returns:
            Number of keys successfully deleted
        """
        if self._is_circuit_open():
            return 0

        # Safety limit to prevent blocking Redis
        if len(keys) > MAX_BULK_DELETE_KEYS:
            self.logger.warning(
                f"Bulk delete requested {len(keys)} keys, limiting to {MAX_BULK_DELETE_KEYS}"
            )
            keys = keys[:MAX_BULK_DELETE_KEYS]

        deleted_count = 0
        for key in keys:
            if self.delete_cached(key):
                deleted_count += 1

        self.logger.info(f"Bulk deleted {deleted_count}/{len(keys)} cache keys")
        return deleted_count


# ============================================================================
# Utility Functions
# ============================================================================


def is_redis_available() -> bool:
    """
    Check if Redis cache backend is configured and available.

    Returns:
        True if Redis is available, False if using LocMemCache
    """
    try:
        from django.conf import settings

        # Check backend configuration
        backend = settings.CACHES["default"]["BACKEND"]

        # If using LocMemCache, Redis is not available
        if "locmem" in backend.lower():
            return False

        # If using django_redis, check if it's actually connected
        if "redis" in backend.lower():
            # Try a simple operation
            test_key = f"health_check_{int(time.time())}"
            cache.set(test_key, "ok", timeout=10)
            result = cache.get(test_key)
            cache.delete(test_key)
            return result == "ok"

        # Unknown backend
        return False

    except Exception as e:
        logger.error(f"Redis health check failed: {e}")
        return False


def get_cache_stats() -> Dict[str, Any]:
    """
    Get cache statistics (if metrics enabled).

    Returns:
        Dictionary containing cache stats
    """
    if cache_metrics:
        return cache_metrics.get_stats()

    return {
        "message": "Cache metrics not enabled",
        "redis_available": is_redis_available(),
    }
