"""
REST API views for feature flags.
"""

from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from core.feature_flags import get_multiple_features


@api_view(["GET"])
@permission_classes([AllowAny])
def list_feature_flags(request):
    """
    Get multiple feature flag configurations at once.

    Query Parameters:
        features[]: Array of feature flag keys (required)

    Returns:
        200: Dict of {flag_key: {enabled, scope, allow_posthog_override}}
        400: Missing features[] parameter
    """
    feature_keys = request.GET.getlist("features[]")

    if not feature_keys:
        return Response(
            {"error": "Missing required parameter: features[]"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    # Get authenticated user for scope checking (if available)
    user = request.user if request.user.is_authenticated else None

    # Fetch all requested features
    features = get_multiple_features(feature_keys, user)

    return Response(features, status=status.HTTP_200_OK)
