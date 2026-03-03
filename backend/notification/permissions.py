import logging

from rest_framework import permissions

from django.conf import settings

logger = logging.getLogger(__name__)


class IsAzureFunctionRequest(permissions.BasePermission):
    """
    Permission class to validate requests from Azure Functions.

    Validates the X-Azure-Function-Key header against the configured secret.
    This ensures only authorized Azure Functions can trigger notification sends.

    Security:
    - Uses constant-time comparison to prevent timing attacks
    - Logs failed authentication attempts
    - Requires exact match of shared secret
    """

    def has_permission(self, request, view):
        """
        Check if the request contains a valid Azure Function API key.

        Args:
            request: The incoming HTTP request
            view: The view being accessed

        Returns:
            bool: True if authenticated, False otherwise
        """
        # Get the expected secret from environment
        expected_key = settings.AZURE_FUNCTION_SECRET

        # If no secret is configured, deny all requests for security
        if not expected_key:
            logger.error(
                "AZURE_FUNCTION_SECRET not configured. "
                "Azure Function requests will be denied."
            )
            return False

        # Extract the key from request headers
        provided_key = request.headers.get("X-Azure-Function-Key")

        if not provided_key:
            logger.warning(
                "Azure Function authentication failed: Missing X-Azure-Function-Key header."
            )
            return False

        # Use constant-time comparison to prevent timing attacks
        import secrets

        is_valid = secrets.compare_digest(provided_key, expected_key)

        if not is_valid:
            logger.warning("Azure Function authentication failed: Invalid key.")
            return False

        # Log successful authentication
        logger.info("Azure Function authenticated successfully.")
        return True
