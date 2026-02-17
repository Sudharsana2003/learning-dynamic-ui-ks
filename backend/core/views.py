from datetime import datetime

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from coin_management.feature_utils import is_coin_system_enabled


@api_view(["GET"])
@permission_classes([AllowAny])
def ping_pong(request):
    """
    Ping Pong API endpoint
    GET: Returns a simple pong response
    """
    return Response(
        {
            "message": "pong",
            "status": "success",
            "timestamp": datetime.now().isoformat(),
        }
    )


class AppConfigView(APIView):
    """
    Returns app configuration including feature flags.
    Public endpoint - no authentication required.
    """

    permission_classes = [AllowAny]

    def get(self, request):
        """Get app configuration and feature flag status"""
        return Response(
            {
                "features": {
                    "coin_system_enabled": is_coin_system_enabled(),
                },
                "version": "1.0.0",
            }
        )
