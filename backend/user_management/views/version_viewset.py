"""
App version management API viewset.

Provides a unified interface for version checking and user version tracking.
"""

from rest_framework import status
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.viewsets import GenericViewSet

from user_management.models import AppVersionConfig


class AppVersionViewSet(GenericViewSet):
    """
    ViewSet for app version management operations.

    Endpoints:
        POST /check/   - Check if update is required for user's current version
    """

    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=["post"], url_path="check")
    def check_version(self, request):
        """
        Check if user's app version requires an update.

        Compares user's version against configured thresholds and returns
        update requirement status.

        Request Body:
            {
                "app_version": "0.0.2",
                "platform": "android"
            }

        Response (200 OK):
            {
                "needs_update": true,
                "update_type": "dismissable",  // "none", "dismissable", or "force"
                "latest_version": "0.0.3",
                "current_version": "0.0.2",
                "platform": "android"
            }

        Possible update_type values:
            - "none": User is on latest or acceptable version
            - "dismissable": Update available but optional
            - "force": Update required to continue using app
        """

        app_version = request.data.get("app_version")
        platform = request.data.get("platform")

        if not app_version or not platform:
            return Response(
                {"detail": "app_version and platform are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Get active version configuration for platform
        try:
            version_config = AppVersionConfig.objects.get(
                platform=platform, is_active=True
            )
        except AppVersionConfig.DoesNotExist:
            # No active configuration - no update required
            response_data = {
                "needs_update": False,
                "update_type": "none",
                "latest_version": app_version,
                "current_version": app_version,
                "platform": platform,
            }
            return Response(response_data)

        # Compare versions using model logic
        version_check_result = version_config.compare_versions(app_version)

        # Build response
        response_data = {
            "needs_update": version_check_result["needs_update"],
            "update_type": version_check_result["update_type"],
            "latest_version": version_check_result["latest_version"],
            "current_version": app_version,
            "platform": platform,
        }

        return Response(response_data)
