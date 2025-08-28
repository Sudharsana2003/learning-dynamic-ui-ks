# Admin and CMS functionality for content management
# User-facing video streaming APIs are in user_progress module

from rest_framework.views import APIView
from rest_framework.response import Response
from .models import Genre
from .serializers import GenreSerializer

class GenreListAPIView(APIView):
    def get(self, request):
        genres = Genre.objects.filter(is_active=True).order_by("display_order", "name")
        serializer = GenreSerializer(genres, many=True)
        return Response(serializer.data)
