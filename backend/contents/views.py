from rest_framework.views import APIView
from rest_framework.response import Response
from utils.translation_utils import TranslationMixin
from .models import Genre, Episode
from .serializers import GenreSerializer, EpisodeDetailSerializer

class GenreListAPIView(TranslationMixin, APIView):
    def get(self, request):
        """
        Returns list of active genres that have at least one associated show.
        Filters out genres with no shows to keep the list relevant.
        """
        genres = Genre.objects.filter(
            is_active=True,
            shows__isnull=False
        ).distinct().order_by("display_order", "name")
        serializer = GenreSerializer(genres, many=True)
        return Response(serializer.data)


class EpisodeDetailAPIView(TranslationMixin, APIView):
    """Lightweight endpoint to map episodeId -> showId (+ basic episode metadata)."""
    def get(self, request, episode_id: int):
        episode = Episode.objects.filter(id=episode_id).select_related("show").first()
        if not episode:
            return Response({"detail": "Episode not found"}, status=404)
        data = EpisodeDetailSerializer(episode).data
        return Response(data)
