from rest_framework.response import Response
from rest_framework.views import APIView

from utils.translation_utils import TranslationMixin, get_translated_field_value

from .models import Episode, Genre, Season, Show
from .serializers import (
    EpisodeDetailSerializer,
    GenreSerializer,
    SeasonSerializer,
    ShowSerializer,
)


class GenreListAPIView(TranslationMixin, APIView):
    def get(self, request):
        """
        Returns list of active genres that have at least one associated show.
        Filters out genres with no shows to keep the list relevant.
        """
        genres = (
            Genre.objects.filter(is_active=True, shows__isnull=False)
            .distinct()
            .order_by("display_order", "name")
        )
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


class ShowSeasonsAPIView(APIView):
    def get(self, request, show_id):
        show = Show.objects.filter(id=show_id, is_active=True).first()
        if not show:
            return Response({"detail": "Show not found"}, status=404)

        seasons = (
            Season.objects.filter(show=show)
            .prefetch_related("episodes")
            .order_by("number")
        )
        serializer = SeasonSerializer(seasons, many=True)
        return Response(
            {
                "show": {
                    "id": show.id,
                    "title": get_translated_field_value(show, "title"),
                },
                "seasons": serializer.data,
            }
        )
