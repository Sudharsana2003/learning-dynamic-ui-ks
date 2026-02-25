from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import Language
from .serializers import LanguageSerializer


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_languages(request):
    """Get languages available for video/episode content (for audio language selection)"""
    languages = Language.objects.filter(is_audio_supported=True, is_active=True)
    serializer = LanguageSerializer(languages, many=True, context={"request": request})
    return Response(serializer.data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_translation_languages(request):
    """Get languages with translation support (for app UI selection)"""
    languages = Language.objects.filter(is_translation_supported=True, is_active=True)
    serializer = LanguageSerializer(languages, many=True, context={"request": request})
    return Response(serializer.data)
