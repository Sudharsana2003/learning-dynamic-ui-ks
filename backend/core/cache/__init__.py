"""
Production-grade Redis caching module for Django.

This module provides a two-tier caching strategy:
- TIER 1: API Response Cache (10 min TTL)
- TIER 2: Service Layer Cache (30 min TTL)

Key components:
- config: Cache constants, TTLs, environment detection
- utils: CacheKeyBuilder, BaseCacheService, helper functions
- decorators: View-level cache decorators
- signals: Automatic cache invalidation handlers
- examples: Usage examples and patterns

Usage:
    from core.cache import CacheKeyBuilder, cache_public_api, content_cache
"""

# Circuit breaker
from .circuit_breaker import RedisCircuitBreaker, get_circuit_breaker

# Core configuration
from .config import (
    CACHE_ENV_PREFIX,
    CACHE_SCHEMA_VERSION,
    CACHE_TTL_API_RESPONSE,
    CACHE_TTL_SERVICE_LAYER,
    CACHE_VERSION_COINS,
    CACHE_VERSION_CONTENT,
    ENABLE_CACHE_FALLBACK,
    ENABLE_CACHE_METRICS,
    LOG_CACHE_HITS,
    USER_BALANCE_CACHE_ENABLED,
)

# View-level decorators
from .decorators import cache_api_response, cache_public_api, cache_user_api

# HTTP Cache-Control headers
from .headers import CACHE_HEADER_PROFILES, set_cache_headers

# Security features
from .security import (
    CacheAuditLogger,
    CacheEncryption,
    CacheKeySigner,
    CacheRateLimiter,
    get_cache_encryption,
    get_cache_key_signer,
    get_cache_rate_limiter,
)

# Signal-based invalidation utilities
from .signals import (
    bulk_invalidate_show_caches,
    bulk_invalidate_user_balances,
    invalidate_user_api_cache,
)

# Cache utilities
from .utils import (
    BaseCacheService,
    CacheJSONEncoder,
    CacheKeyBuilder,
    CacheMetrics,
    compress_cache_data,
    decompress_cache_data,
    get_cache_stats,
    is_redis_available,
    json_decode_from_cache,
    json_encode_for_cache,
)

__all__ = [
    # Configuration
    "CACHE_ENV_PREFIX",
    "CACHE_SCHEMA_VERSION",
    "CACHE_TTL_API_RESPONSE",
    "CACHE_TTL_SERVICE_LAYER",
    "CACHE_VERSION_COINS",
    "CACHE_VERSION_CONTENT",
    "ENABLE_CACHE_FALLBACK",
    "ENABLE_CACHE_METRICS",
    "LOG_CACHE_HITS",
    "USER_BALANCE_CACHE_ENABLED",
    # Utilities
    "BaseCacheService",
    "CacheJSONEncoder",
    "CacheKeyBuilder",
    "CacheMetrics",
    "get_cache_stats",
    "is_redis_available",
    "json_encode_for_cache",
    "json_decode_from_cache",
    "compress_cache_data",
    "decompress_cache_data",
    # Decorators
    "cache_api_response",
    "cache_public_api",
    "cache_user_api",
    # Security
    "CacheEncryption",
    "CacheKeySigner",
    "CacheRateLimiter",
    "CacheAuditLogger",
    "get_cache_encryption",
    "get_cache_key_signer",
    "get_cache_rate_limiter",
    # Circuit Breaker
    "RedisCircuitBreaker",
    "get_circuit_breaker",
    # Invalidation utilities
    "invalidate_user_api_cache",
    "bulk_invalidate_show_caches",
    "bulk_invalidate_user_balances",
    # HTTP Cache-Control headers
    "set_cache_headers",
    "CACHE_HEADER_PROFILES",
]
