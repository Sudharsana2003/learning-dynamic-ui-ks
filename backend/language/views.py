from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from .models import Language
from .serializers import LanguageSerializer
from rest_framework.permissions import IsAuthenticated


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_languages(request):
    """Get all available languages"""
    languages = Language.objects.all()
    serializer = LanguageSerializer(languages, many=True, context={'request': request})
    return Response(serializer.data)
