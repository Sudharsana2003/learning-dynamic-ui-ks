"""
View-Level Cache Decorators - API Response Cache (TIER 1).

Provides decorators for caching complete HTTP JSON responses.
TTL: 1 hour (API_RESPONSE_CACHE_TTL)

Features:
- Cache complete response JSON
- Language-aware cache keys
- Query parameter hashing
- User-specific caching support
- Automatic cache bypass for mutations

Use for:
- Public, stateless GET endpoints
- Frequently accessed data
- Read-heavy APIs

Avoid for:
- POST/PUT/DELETE endpoints
- User-specific personalized data
- Real-time data requirements
"""

import functools
import hashlib
import json
import logging
import time
from typing import Callable, Optional

from rest_framework.request import Request
from rest_framework.response import Response

from django.core.cache import cache
from django.http import JsonResponse

from core.cache.config import CACHE_TTL_API_RESPONSE, LOG_CACHE_HITS
from core.cache.headers import set_cache_headers
from core.cache.utils import CacheKeyBuilder, cache_metrics

logger = logging.getLogger(__name__)


# ============================================================================
# View-Level Cache Decorator
# ============================================================================


def cache_api_response(
    ttl: int = CACHE_TTL_API_RESPONSE,
    include_language: bool = True,
    include_query_params: bool = True,
    user_specific: bool = False,
    cache_key_builder: Optional[Callable] = None,
    cache_type: Optional[str] = None,
):
    """
    Decorator to cache API response at view level.

    Caches the complete JSON response for GET requests.
    Automatically bypasses cache for non-GET methods.

    Args:
        ttl: Time-to-live in seconds (default: 1 hour)
        include_language: Include Accept-Language header in cache key
        include_query_params: Include query parameters in cache key
        user_specific: Make cache key user-specific (auth required)
        cache_key_builder: Custom function to build cache key

    Example:
        @cache_api_response(ttl=3600, include_language=True)
        def get_show_details(request, show_id):
            return Response(data)

    Trade-offs:
    - Pro: Skips all business logic on cache hit (fastest)
    - Pro: Reduces database load significantly
    - Con: Stale data until TTL expires or manual invalidation
    - Con: Memory usage for response storage
    """

    def decorator(view_func: Callable) -> Callable:
        @functools.wraps(view_func)
        def wrapper(request_or_self, *args, **kwargs):
            # Handle both function-based views and class-based views
            if hasattr(request_or_self, "request"):
                # Class-based view (self is passed)
                request = request_or_self.request
                view_instance = request_or_self
            else:
                # Function-based view (request is passed)
                request = request_or_self
                view_instance = None

            # Only cache GET requests
            if request.method != "GET":
                if view_instance:
                    return view_func(view_instance, *args, **kwargs)
                return view_func(request, *args, **kwargs)

            # Build cache key
            if cache_key_builder:
                cache_key = cache_key_builder(request, *args, **kwargs)
            else:
                cache_key = _build_api_cache_key(
                    request=request,
                    view_name=view_func.__name__,
                    args=args,
                    kwargs=kwargs,
                    include_language=include_language,
                    include_query_params=include_query_params,
                    user_specific=user_specific,
                )

            # Try to get from cache
            start_time = time.time()
            cached_response = None

            try:
                cached_response = cache.get(cache_key)
            except Exception as e:
                logger.error(
                    f"[CACHE ERROR] Failed to get cache for {view_func.__name__}: {e}",
                    exc_info=True,
                )
                # Continue without cache - execute view normally

            if cached_response is not None:
                latency_ms = (time.time() - start_time) * 1000

                if cache_metrics:
                    cache_metrics.record_hit(latency_ms)

                if LOG_CACHE_HITS:
                    logger.info(
                        f"Cache HIT for {view_func.__name__} "
                        f"(latency: {latency_ms:.2f}ms)"
                    )

                # Return cached response with Cache-Control headers
                response = _deserialize_response(cached_response)
                if cache_type:
                    set_cache_headers(response, cache_type, ttl=ttl)
                return response

            # Cache miss - execute view
            if cache_metrics:
                cache_metrics.record_miss()

            if LOG_CACHE_HITS:
                logger.debug(f"Cache MISS for {view_func.__name__}")

            # Execute the actual view function
            if view_instance:
                response = view_func(view_instance, *args, **kwargs)
            else:
                response = view_func(request, *args, **kwargs)

            # Cache the response if successful (2xx status)
            if _should_cache_response(response):
                _cache_response(cache_key, response, ttl)

            # Apply Cache-Control headers
            if cache_type:
                set_cache_headers(response, cache_type, ttl=ttl)

            return response

        return wrapper

    return decorator


# ============================================================================
# Helper Functions
# ============================================================================


def _build_api_cache_key(
    request: Request,
    view_name: str,
    args: tuple,
    kwargs: dict,
    include_language: bool,
    include_query_params: bool,
    user_specific: bool,
) -> str:
    """
    Build cache key for API response.

    Format: {env}:api:view_name:{hash}:v{version}
    """
    key_parts = [view_name]

    # Include URL path parameters
    if args:
        key_parts.extend(str(arg) for arg in args)
    if kwargs:
        key_parts.extend(f"{k}={v}" for k, v in sorted(kwargs.items()))

    # Include language if requested
    if include_language:
        language = request.headers.get("Accept-Language", "en")
        if "," in language:
            language = language.split(",")[0]  # Get primary language
        key_parts.append(f"lang={language}")

    # Include query parameters if requested
    if include_query_params and request.GET:
        params_dict = dict(request.GET.items())
        params_str = json.dumps(params_dict, sort_keys=True)
        params_hash = hashlib.md5(
            params_str.encode(), usedforsecurity=False
        ).hexdigest()[:8]
        key_parts.append(f"params={params_hash}")

    # Include user ID if user-specific
    if user_specific and request.user.is_authenticated:
        key_parts.append(f"user={request.user.id}")

    # Build full endpoint path
    endpoint = "_".join(key_parts)

    # Use CacheKeyBuilder for consistency
    return CacheKeyBuilder.for_api_response(endpoint=endpoint)


def _should_cache_response(response) -> bool:
    """
    Determine if response should be cached.

    Only cache successful responses (2xx status codes).
    """
    # Handle DRF Response
    if isinstance(response, Response):
        return 200 <= response.status_code < 300

    # Handle Django JsonResponse
    if isinstance(response, JsonResponse):
        return 200 <= response.status_code < 300

    # Default: cache if it has a 2xx status_code attribute
    if hasattr(response, "status_code"):
        return 200 <= response.status_code < 300

    return False


def _serialize_response(response) -> dict:
    """
    Serialize response for caching.

    Stores both data and status code.
    """
    # Handle DRF Response
    if isinstance(response, Response):
        return {
            "data": response.data,
            "status": response.status_code,
            "type": "drf",
        }

    # Handle Django JsonResponse
    if isinstance(response, JsonResponse):
        return {
            "data": json.loads(response.content),
            "status": response.status_code,
            "type": "django",
        }

    # Fallback
    return {
        "data": getattr(response, "data", {}),
        "status": getattr(response, "status_code", 200),
        "type": "unknown",
    }


def _deserialize_response(cached_data: dict):
    """
    Deserialize cached response back to Response object.
    """
    response_type = cached_data.get("type", "drf")

    if response_type == "drf":
        return Response(
            data=cached_data["data"],
            status=cached_data["status"],
        )

    if response_type == "django":
        return JsonResponse(
            cached_data["data"],
            status=cached_data["status"],
        )

    # Default to DRF Response
    return Response(
        data=cached_data.get("data", {}),
        status=cached_data.get("status", 200),
    )


def _cache_response(cache_key: str, response, ttl: int):
    """
    Cache the response data.
    """
    try:
        serialized = _serialize_response(response)
        cache.set(cache_key, serialized, timeout=ttl)

        if LOG_CACHE_HITS:
            logger.debug(f"Cached response for key: {cache_key} (TTL: {ttl}s)")

    except Exception as e:
        logger.error(f"Failed to cache response: {e}")


# ============================================================================
# Specialized Decorators
# ============================================================================


def cache_public_api(ttl: int = CACHE_TTL_API_RESPONSE):
    """
    Shortcut decorator for public, stateless API endpoints.

    - Includes language in cache key
    - Includes query parameters
    - NOT user-specific
    - Sets Cache-Control: public headers (CDN-cacheable)

    Example:
        @cache_public_api(ttl=3600)
        def get_public_shows(request):
            return Response(shows)
    """
    return cache_api_response(
        ttl=ttl,
        include_language=True,
        include_query_params=True,
        user_specific=False,
        cache_type="public",
    )


def cache_user_api(ttl: int = CACHE_TTL_API_RESPONSE):
    """
    Shortcut decorator for user-specific API endpoints.

    - Includes language
    - Includes query parameters
    - User-specific (requires authentication)
    - Sets Cache-Control: private headers (browser-only)

    Example:
        @cache_user_api(ttl=3600)
        def get_user_watchlist(request):
            return Response(watchlist)
    """
    return cache_api_response(
        ttl=ttl,
        include_language=True,
        include_query_params=True,
        user_specific=True,
        cache_type="private",
    )


# ============================================================================
# Manual Cache Utilities
# ============================================================================


def invalidate_api_cache(endpoint: str, **params):
    """
    Manually invalidate API response cache.

    Args:
        endpoint: View name or endpoint path
        **params: Additional parameters (language, query params, etc.)

    Example:
        invalidate_api_cache('get_show_details', show_id=123, language='ta')
    """
    cache_key = CacheKeyBuilder.for_api_response(
        endpoint=endpoint,
        params=params,
    )

    cache.delete(cache_key)
    logger.info(f"Invalidated API cache for endpoint: {endpoint}")
