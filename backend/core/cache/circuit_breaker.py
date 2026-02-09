"""
Production-grade circuit breaker for cache operations.

Replaces global state with Redis-backed state for multi-worker environments.
Prevents cascade failures when cache backend is degraded.
"""

import logging
import time

from django.core.cache import cache

logger = logging.getLogger(__name__)


class RedisCircuitBreaker:
    """
    Circuit breaker pattern for cache operations using Redis for state storage.

    States:
    - CLOSED: Normal operation, requests pass through
    - OPEN: Circuit tripped, requests fail fast
    - HALF_OPEN: Testing if service recovered

    Benefits:
    - Prevents cascade failures
    - Works across multiple workers (Redis-backed state)
    - Automatic recovery testing
    - No global Python state
    """

    # Circuit breaker states
    STATE_CLOSED = "closed"
    STATE_OPEN = "open"
    STATE_HALF_OPEN = "half_open"

    def __init__(
        self,
        service_name: str,
        failure_threshold: int = 5,
        recovery_timeout: int = 60,
        half_open_max_calls: int = 3,
    ):
        """
        Initialize circuit breaker.

        Args:
            service_name: Name of service (e.g., 'redis_cache')
            failure_threshold: Failures before opening circuit
            recovery_timeout: Seconds before attempting recovery
            half_open_max_calls: Max calls to test in half-open state
        """
        self.service_name = service_name
        self.failure_threshold = failure_threshold
        self.recovery_timeout = recovery_timeout
        self.half_open_max_calls = half_open_max_calls

        # Redis keys for circuit breaker state
        self.state_key = f"circuit_breaker:{service_name}:state"
        self.failure_count_key = f"circuit_breaker:{service_name}:failures"
        self.last_failure_key = f"circuit_breaker:{service_name}:last_failure"
        self.half_open_calls_key = f"circuit_breaker:{service_name}:half_open_calls"

    def is_open(self) -> bool:
        """
        Check if circuit breaker is open (blocking requests).

        Returns:
            True if circuit is open, False otherwise
        """
        try:
            state = cache.get(self.state_key, self.STATE_CLOSED)

            if state == self.STATE_OPEN:
                # Check if recovery timeout has passed
                last_failure = cache.get(self.last_failure_key, 0)
                if time.time() - last_failure >= self.recovery_timeout:
                    # Transition to half-open to test recovery
                    self._transition_to_half_open()
                    return False  # Allow requests in half-open state
                return True

            return False

        except Exception as e:
            logger.error(f"Circuit breaker state check failed: {e}")
            # Fail open (allow requests) to prevent cascading failures
            return False

    def record_success(self):
        """
        Record successful operation.

        In half-open state, successful calls lead to circuit closing.
        In closed state, resets failure count.
        """
        try:
            state = cache.get(self.state_key, self.STATE_CLOSED)

            if state == self.STATE_HALF_OPEN:
                # Increment successful calls in half-open state
                half_open_calls = cache.get(self.half_open_calls_key, 0) + 1
                cache.set(self.half_open_calls_key, half_open_calls, timeout=300)

                if half_open_calls >= self.half_open_max_calls:
                    # Enough successes - close circuit
                    self._transition_to_closed()
                    logger.info(f"Circuit breaker CLOSED for {self.service_name}")

            elif state == self.STATE_CLOSED:
                # Reset failure count on success
                cache.set(self.failure_count_key, 0, timeout=300)

        except Exception as e:
            logger.error(f"Circuit breaker success recording failed: {e}")

    def record_failure(self):
        """
        Record failed operation.

        Opens circuit if failure threshold exceeded.
        """
        try:
            state = cache.get(self.state_key, self.STATE_CLOSED)

            if state == self.STATE_HALF_OPEN:
                # Failure in half-open state - reopen circuit
                self._transition_to_open()
                logger.warning(
                    f"Circuit breaker REOPENED for {self.service_name} "
                    f"(failed during recovery test)"
                )
                return

            # Increment failure count
            failure_count = cache.get(self.failure_count_key, 0) + 1
            cache.set(self.failure_count_key, failure_count, timeout=300)
            cache.set(self.last_failure_key, time.time(), timeout=300)

            # Check if threshold exceeded
            if failure_count >= self.failure_threshold:
                self._transition_to_open()
                logger.error(
                    f"Circuit breaker OPENED for {self.service_name} "
                    f"(failures: {failure_count}/{self.failure_threshold})"
                )

        except Exception as e:
            logger.error(f"Circuit breaker failure recording failed: {e}")

    def _transition_to_open(self):
        """Transition circuit to OPEN state."""
        try:
            cache.set(
                self.state_key, self.STATE_OPEN, timeout=self.recovery_timeout * 2
            )
            cache.set(
                self.last_failure_key, time.time(), timeout=self.recovery_timeout * 2
            )
        except Exception as e:
            logger.error(f"Failed to transition circuit to OPEN: {e}")

    def _transition_to_half_open(self):
        """Transition circuit to HALF_OPEN state for recovery testing."""
        try:
            cache.set(self.state_key, self.STATE_HALF_OPEN, timeout=300)
            cache.set(self.half_open_calls_key, 0, timeout=300)
            logger.info(
                f"Circuit breaker HALF_OPEN for {self.service_name} (testing recovery)"
            )
        except Exception as e:
            logger.error(f"Failed to transition circuit to HALF_OPEN: {e}")

    def _transition_to_closed(self):
        """Transition circuit to CLOSED state (normal operation)."""
        try:
            cache.set(self.state_key, self.STATE_CLOSED, timeout=300)
            cache.set(self.failure_count_key, 0, timeout=300)
            cache.delete(self.last_failure_key)
            cache.delete(self.half_open_calls_key)
        except Exception as e:
            logger.error(f"Failed to transition circuit to CLOSED: {e}")

    def get_state(self) -> dict:
        """
        Get current circuit breaker state for monitoring.

        Returns:
            Dictionary with state, failure count, and last failure time
        """
        try:
            return {
                "service": self.service_name,
                "state": cache.get(self.state_key, self.STATE_CLOSED),
                "failure_count": cache.get(self.failure_count_key, 0),
                "last_failure": cache.get(self.last_failure_key, 0),
                "threshold": self.failure_threshold,
                "recovery_timeout": self.recovery_timeout,
            }
        except Exception as e:
            logger.error(f"Failed to get circuit breaker state: {e}")
            return {
                "service": self.service_name,
                "state": "unknown",
                "error": str(e),
            }

    def reset(self):
        """
        Manually reset circuit breaker to closed state.

        Use for:
        - Manual recovery after fixing issues
        - Testing
        - Maintenance mode exit
        """
        try:
            self._transition_to_closed()
            logger.info(f"Circuit breaker manually reset for {self.service_name}")
        except Exception as e:
            logger.error(f"Failed to reset circuit breaker: {e}")


# ============================================================================
# Singleton Instance (dependency injection ready)
# ============================================================================

_default_circuit_breaker = RedisCircuitBreaker("redis_cache")


def get_circuit_breaker(service_name: str = "redis_cache") -> RedisCircuitBreaker:
    """
    Get circuit breaker instance for a service.

    Args:
        service_name: Name of service to protect

    Returns:
        Circuit breaker instance
    """
    if service_name == "redis_cache":
        return _default_circuit_breaker
    return RedisCircuitBreaker(service_name)
