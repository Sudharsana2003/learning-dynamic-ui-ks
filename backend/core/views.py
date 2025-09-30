from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework.permissions import AllowAny
from rest_framework.decorators import permission_classes
from datetime import datetime


@api_view(['GET'])
@permission_classes([AllowAny])
def ping_pong(request):
    """
    Ping Pong API endpoint
    GET: Returns a simple pong response
    """
    return Response({
        "message": "pong",
        "status": "success",
        "timestamp": datetime.now().isoformat()
    })
