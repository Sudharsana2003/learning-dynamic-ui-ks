"""
HTTP Cache-Control header utilities.

Sets standard Cache-Control, Vary, and ETag headers on API responses
to enable CDN edge caching (public) and prevent CDN caching of user data (private).

Cache types:
- public: CDN-cacheable (genres, trailers, show metadata)
- private: User-specific, never CDN-cached (bookmarks, continue watching, reservations)
- no_store: Never cache anywhere (stream URLs, mutations)
"""

import logging
import time

logger = logging.getLogger(__name__)


CACHE_HEADER_PROFILES = {
    "public": {
        "Vary": "Accept-Language",
    },
    "private": {
        "Vary": "Accept-Language, Authorization",
    },
    "no_store": {
        "Cache-Control": "private, no-store",
    },
}

# Default max-age values when ttl is not provided
DEFAULT_MAX_AGE = {
    "public": 3600,
    "private": 300,
}


def set_cache_headers(response, cache_type: str = "private", ttl: int = None):
    """
    Apply Cache-Control, Vary, and X-Cache-Until headers to a response.

    Args:
        response: DRF Response or Django HttpResponse
        cache_type: One of 'public', 'private', 'no_store'
        ttl: Backend cache TTL in seconds. For public: used as max-age/s-maxage.
             For private: used only for X-Cache-Until (frontend optimistic lock).

    Returns:
        The response with headers applied
    """
    profile = CACHE_HEADER_PROFILES.get(cache_type)
    if not profile:
        logger.warning(f"Unknown cache_type '{cache_type}', defaulting to 'private'")
        profile = CACHE_HEADER_PROFILES["private"]

    for header, value in profile.items():
        response[header] = value

    if cache_type == "no_store":
        return response

    max_age = ttl if ttl is not None else DEFAULT_MAX_AGE.get(cache_type, 300)

    # Cache-Control
    if cache_type == "public":
        response["Cache-Control"] = f"public, max-age={max_age}, s-maxage={max_age}"
    else:
        # no-store prevents Azure Front Door from caching user-specific responses.
        # Caching is handled by backend Redis + frontend MMKV instead.
        response["Cache-Control"] = "private, no-store"

    # X-Cache-Until: absolute epoch ms when the backend Redis cache expires.
    # Frontend reads this for MMKV optimistic lock window.
    # Azure Front Door passes custom headers through unchanged.
    response["X-Cache-Until"] = str(int(time.time() * 1000) + max_age * 1000)

    return response
