"""
Defines cache constants, TTLs, and Redis settings for a two-tier caching strategy:
- TIER 1: API Response Cache (1 hour TTL)
- TIER 2: Service Layer Cache (1 hour TTL)
"""

import os
from typing import Final

ENVIRONMENT: Final[str] = os.environ.get("DJANGO_ENVIRONMENT", "testing").lower()
CACHE_KEY_PREFIXES = {
    "production": "prod",
    "testing": "test",
}
CACHE_ENV_PREFIX: Final[str] = CACHE_KEY_PREFIXES.get(ENVIRONMENT, "test")

# ============================================================================
# Cache TTL Constants (in seconds)
# ============================================================================


CACHE_TTL_API_RESPONSE: Final[int] = 3600  # 1 hour
CACHE_TTL_SERVICE_LAYER: Final[int] = 3600  # 1 hour

# Endpoint-specific TTLs (in seconds)
CACHE_TTL_GENRES: Final[int] = 86400  # 24 hours - genres rarely change
CACHE_TTL_EPISODES: Final[int] = 1800  # 30 min - includes user-specific locked status
CACHE_TTL_TRAILERS: Final[int] = 3600  # 1 hour - promotional content
CACHE_TTL_RESERVATIONS: Final[int] = 1800  # 30 min - user-specific

# ============================================================================
# Cache Version Management
# ============================================================================

# Global cache version - increment this to invalidate ALL cache entries
# Use when deploying schema changes or major business logic updates
CACHE_SCHEMA_VERSION: Final[int] = 2

# Service-specific versions - increment to invalidate service-specific caches
CACHE_VERSION_CONTENT: Final[int] = 2  # Show episodes, metadata
CACHE_VERSION_COINS: Final[int] = 2  # User balance, transactions

# ============================================================================
# Redis Connection Configuration
# ============================================================================

# Redis connection pool settings
REDIS_MAX_CONNECTIONS: Final[int] = int(os.environ.get("REDIS_MAX_CONNECTIONS", "50"))
REDIS_SOCKET_TIMEOUT: Final[int] = int(os.environ.get("REDIS_SOCKET_TIMEOUT", "5"))
REDIS_SOCKET_CONNECT_TIMEOUT: Final[int] = 3
REDIS_SOCKET_KEEPALIVE: Final[bool] = True
REDIS_RETRY_ON_TIMEOUT: Final[bool] = True

# Azure Managed Redis uses self-signed certificates
REDIS_SSL_CERT_REQS: Final = None  # Disable SSL cert verification for Azure

# ============================================================================
# Cache Behavior Configuration
# ============================================================================

# Enable cache warming on application startup
ENABLE_CACHE_WARMING: Final[bool] = (
    os.environ.get("ENABLE_CACHE_WARMING", "false").lower() == "true"
)

# Number of "hot" shows to warm on startup (most viewed/popular)
CACHE_WARMING_SHOW_COUNT: Final[int] = 50

# Enable cache metrics collection (for Prometheus/monitoring)
ENABLE_CACHE_METRICS: Final[bool] = (
    os.environ.get("ENABLE_CACHE_METRICS", "true").lower() == "true"
)

# Log cache hits/misses for debugging (disable in production for performance)
LOG_CACHE_HITS: Final[bool] = (
    os.environ.get("LOG_CACHE_HITS", "false").lower() == "true"
)

# Maximum number of keys to delete in bulk operations (prevent Redis blocking)
MAX_BULK_DELETE_KEYS: Final[int] = 1000

# ============================================================================
# Cache Safety Configuration
# ============================================================================

# Enable graceful fallback to database when Redis is unavailable
ENABLE_CACHE_FALLBACK: Final[bool] = True

# Maximum time to wait for cache operation before fallback (milliseconds)
CACHE_OPERATION_TIMEOUT: Final[int] = 100  # 100ms

# Circuit breaker: disable cache temporarily after N consecutive failures
CACHE_FAILURE_THRESHOLD: Final[int] = 5
CACHE_CIRCUIT_BREAKER_TIMEOUT: Final[int] = 60  # seconds

# ============================================================================
# High-Impact Cache Targets
# ============================================================================

# Show episode list cache parameters
SHOW_EPISODES_CACHE_ENABLED: Final[bool] = True

# Show metadata aggregation cache parameters
SHOW_METADATA_CACHE_ENABLED: Final[bool] = True

# User coin balance cache parameters
USER_BALANCE_CACHE_ENABLED: Final[bool] = True
