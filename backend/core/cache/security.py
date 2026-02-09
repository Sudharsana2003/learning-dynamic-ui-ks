"""
Production-grade cache security utilities.

Features:
- Encryption for sensitive data (user balances, PII)
- Cache key signing to prevent tampering
- Rate limiting per cache operation
- Audit logging for sensitive cache access
"""

import hashlib
import hmac
import logging
import time
from typing import Dict, Optional

from cryptography.fernet import Fernet

from django.conf import settings
from django.core.cache import cache
from django.utils.encoding import force_bytes

logger = logging.getLogger(__name__)


# ============================================================================
# Cache Encryption (for sensitive data)
# ============================================================================


class CacheEncryption:
    """
    Encrypts sensitive cache data using Fernet (symmetric encryption).

    Production Requirements:
    - Store CACHE_ENCRYPTION_KEY in environment variables
    - Rotate keys periodically (implement key versioning)
    - Never log decrypted data
    """

    def __init__(self, encryption_key: Optional[str] = None):
        """
        Initialize encryption handler.

        Args:
            encryption_key: Base64-encoded Fernet key (from env vars)
        """
        self.encryption_key = encryption_key or getattr(
            settings, "CACHE_ENCRYPTION_KEY", None
        )

        if self.encryption_key:
            try:
                self.cipher = Fernet(self.encryption_key.encode())
                self.enabled = True
            except Exception as e:
                logger.error(f"Failed to initialize cache encryption: {e}")
                self.enabled = False
        else:
            self.enabled = False
            logger.warning(
                "Cache encryption disabled (CACHE_ENCRYPTION_KEY not set). "
                "This is acceptable for dev, but REQUIRED for production."
            )

    def encrypt(self, data: bytes) -> bytes:
        """
        Encrypt data for cache storage.

        Args:
            data: Raw bytes to encrypt

        Returns:
            Encrypted bytes
        """
        if not self.enabled:
            return data  # Pass-through in dev

        try:
            return self.cipher.encrypt(data)
        except Exception as e:
            logger.error(f"Cache encryption failed: {e}")
            raise

    def decrypt(self, encrypted_data: bytes) -> bytes:
        """
        Decrypt data from cache.

        Args:
            encrypted_data: Encrypted bytes

        Returns:
            Decrypted bytes
        """
        if not self.enabled:
            return encrypted_data  # Pass-through in dev

        try:
            return self.cipher.decrypt(encrypted_data)
        except Exception as e:
            logger.error(f"Cache decryption failed: {e}")
            raise

    @staticmethod
    def generate_key() -> str:
        """
        Generate a new Fernet key for cache encryption.

        Usage:
            python manage.py shell
            >>> from core.cache.security import CacheEncryption
            >>> print(CacheEncryption.generate_key())
            >>> # Add to environment: CACHE_ENCRYPTION_KEY=<generated_key>
        """
        return Fernet.generate_key().decode()


# ============================================================================
# Cache Key Signing (prevent tampering)
# ============================================================================


class CacheKeySigner:
    """
    Signs cache keys with HMAC to prevent cache poisoning attacks.

    Prevents attackers from:
    - Guessing valid cache keys
    - Injecting malicious cache entries
    - Cache timing attacks
    """

    def __init__(self, secret_key: Optional[str] = None):
        """
        Initialize key signer.

        Args:
            secret_key: Secret for HMAC signing (uses Django SECRET_KEY if not provided)
        """
        self.secret_key = secret_key or settings.SECRET_KEY

    def sign_key(self, cache_key: str) -> str:
        """
        Add HMAC signature to cache key.

        Args:
            cache_key: Original cache key

        Returns:
            Signed cache key with format: {original_key}:{signature}
        """
        signature = hmac.new(
            force_bytes(self.secret_key),
            force_bytes(cache_key),
            hashlib.sha256,
        ).hexdigest()[
            :16
        ]  # First 16 chars for compact keys

        return f"{cache_key}:{signature}"

    def verify_key(self, signed_key: str) -> Optional[str]:
        """
        Verify and extract original cache key.

        Args:
            signed_key: Cache key with signature

        Returns:
            Original cache key if valid, None if tampered
        """
        try:
            cache_key, signature = signed_key.rsplit(":", 1)
            expected_signature = hmac.new(
                force_bytes(self.secret_key),
                force_bytes(cache_key),
                hashlib.sha256,
            ).hexdigest()[:16]

            # Constant-time comparison to prevent timing attacks
            if hmac.compare_digest(signature, expected_signature):
                return cache_key
            else:
                logger.warning(f"Cache key signature mismatch: {signed_key}")
                return None
        except ValueError:
            logger.warning(f"Invalid signed cache key format: {signed_key}")
            return None


# ============================================================================
# Rate Limiting (prevent cache abuse)
# ============================================================================


class CacheRateLimiter:
    """
    Rate limits cache operations per user/IP to prevent abuse.

    Prevents:
    - Cache flooding attacks
    - Resource exhaustion
    - Enumeration attacks
    """

    def __init__(self, max_requests: int = 100, window_seconds: int = 60):
        """
        Initialize rate limiter.

        Args:
            max_requests: Max requests per window
            window_seconds: Time window in seconds
        """
        self.max_requests = max_requests
        self.window_seconds = window_seconds

    def check_rate_limit(self, identifier: str, operation: str = "cache_op") -> bool:
        """
        Check if identifier is within rate limit.

        Args:
            identifier: User ID, IP address, or other identifier
            operation: Operation type (for separate limits)

        Returns:
            True if allowed, False if rate limited
        """
        rate_limit_key = f"ratelimit:{operation}:{identifier}"

        try:
            # Get current count
            current = cache.get(rate_limit_key, 0)

            if current >= self.max_requests:
                logger.warning(
                    f"Rate limit exceeded for {identifier} on {operation}: "
                    f"{current}/{self.max_requests}"
                )
                return False

            # Increment counter
            if current == 0:
                # First request in window - set with expiry
                cache.set(rate_limit_key, 1, timeout=self.window_seconds)
            else:
                # Increment existing counter
                cache.incr(rate_limit_key)

            return True

        except Exception as e:
            logger.error(f"Rate limit check failed: {e}")
            # Fail open (allow request) to prevent service disruption
            return True

    def get_remaining(self, identifier: str, operation: str = "cache_op") -> int:
        """
        Get remaining requests in current window.

        Args:
            identifier: User ID, IP address, or other identifier
            operation: Operation type

        Returns:
            Number of remaining requests
        """
        rate_limit_key = f"ratelimit:{operation}:{identifier}"
        current = cache.get(rate_limit_key, 0)
        return max(0, self.max_requests - current)


# ============================================================================
# Audit Logging (for compliance)
# ============================================================================


class CacheAuditLogger:
    """
    Logs sensitive cache operations for security audits.

    Required for:
    - GDPR compliance (user data access)
    - Security incident investigation
    - Compliance audits (SOC 2, ISO 27001)
    """

    @staticmethod
    def log_sensitive_access(
        operation: str,
        cache_key: str,
        user_id: Optional[int] = None,
        ip_address: Optional[str] = None,
        success: bool = True,
        metadata: Optional[Dict] = None,
    ):
        """
        Log access to sensitive cached data.

        Args:
            operation: Operation type (read, write, delete)
            cache_key: Cache key accessed (sanitize PII)
            user_id: User performing operation
            ip_address: IP address of requester
            success: Whether operation succeeded
            metadata: Additional context
        """
        # Sanitize cache key to remove PII
        sanitized_key = CacheAuditLogger._sanitize_key(cache_key)

        log_entry = {
            "timestamp": time.time(),
            "operation": operation,
            "cache_key": sanitized_key,
            "user_id": user_id,
            "ip_address": ip_address,
            "success": success,
            "metadata": metadata or {},
        }

        # In production, send to centralized logging (CloudWatch, Datadog, etc.)
        logger.info(f"Cache audit: {log_entry}")

    @staticmethod
    def _sanitize_key(cache_key: str) -> str:
        """
        Remove sensitive identifiers from cache keys for logging.

        Args:
            cache_key: Original cache key

        Returns:
            Sanitized key with hashed identifiers
        """
        # Hash user IDs and other identifiers
        parts = cache_key.split(":")
        sanitized = []

        for part in parts:
            # If part looks like a number (could be user ID), hash it
            if part.isdigit() and len(part) > 3:
                hashed = hashlib.sha256(part.encode()).hexdigest()[:8]
                sanitized.append(f"<hashed:{hashed}>")
            else:
                sanitized.append(part)

        return ":".join(sanitized)


# ============================================================================
# Singleton Instances (dependency injection ready)
# ============================================================================

# These should be injected via dependency injection in production
# For now, provide default instances
_default_encryption = CacheEncryption()
_default_key_signer = CacheKeySigner()
_default_rate_limiter = CacheRateLimiter()


def get_cache_encryption() -> CacheEncryption:
    """Get cache encryption instance (DI-ready)."""
    return _default_encryption


def get_cache_key_signer() -> CacheKeySigner:
    """Get cache key signer instance (DI-ready)."""
    return _default_key_signer


def get_cache_rate_limiter() -> CacheRateLimiter:
    """Get cache rate limiter instance (DI-ready)."""
    return _default_rate_limiter
