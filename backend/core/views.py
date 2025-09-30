from rest_framework.decorators import api_view
from rest_framework.response import Response
from datetime import datetime


@api_view(['GET'])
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
