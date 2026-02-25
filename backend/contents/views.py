from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from django.db.models import F

from core.cache import cache_public_api
from core.cache.config import CACHE_TTL_GENRES
from utils.etag_utils import etag_response
from utils.translation_utils import TranslationMixin, get_translated_field_value

from .models import Episode, Genre, Season, Show, Trailer, TrailerLike
from .serializers import (
    EpisodeDetailSerializer,
    GenreSerializer,
    SeasonSerializer,
    ShowSerializer,
)


class GenreListAPIView(TranslationMixin, APIView):
    @cache_public_api(ttl=CACHE_TTL_GENRES)
    def get(self, request):
        """
        Returns list of active genres that have at least one associated show.
        Filters out genres with no shows to keep the list relevant.
        """
        genres = (
            Genre.objects.filter(
                is_active=True, shows__is_active=True, shows__isnull=False
            )
            .distinct()
            .order_by("display_order", "name")
        )
        serializer = GenreSerializer(genres, many=True)
        return etag_response(request, serializer.data)


class EpisodeDetailAPIView(TranslationMixin, APIView):
    """Lightweight endpoint to map episodeId -> showId (+ basic episode metadata)."""

    @cache_public_api(ttl=3600)  # 1 hour
    def get(self, request, episode_id: int):
        episode = Episode.objects.filter(id=episode_id).select_related("show").first()
        if not episode:
            return Response({"detail": "Episode not found"}, status=404)

        if not episode.show.is_active or episode.show.is_coming_soon:
            return Response(
                {"detail": "This show is not currently available"}, status=403
            )

        data = EpisodeDetailSerializer(episode).data
        return Response(data)


class ShowSeasonsAPIView(APIView):
    @cache_public_api(ttl=3600)  # 1 hour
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


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def toggle_trailer_like(request, trailer_id):
    """
    Toggle like status for a trailer.
    POST /api/contents/trailers/<trailer_id>/like/

    Returns:
        {
            "success": true,
            "is_liked": true/false,
            "message": "Trailer liked" / "Trailer unliked"
        }
    """
    try:
        trailer = Trailer.objects.get(id=trailer_id, is_active=True)
    except Trailer.DoesNotExist:
        return Response(
            {"success": False, "error": "Trailer not found"},
            status=status.HTTP_404_NOT_FOUND,
        )

    like, created = TrailerLike.objects.get_or_create(
        trailer=trailer, user=request.user
    )

    if not created:
        like.delete()
        is_liked = False
    else:
        is_liked = True

    return Response(
        {
            "success": True,
            "is_liked": is_liked,
            "message": "Trailer liked" if is_liked else "Trailer unliked",
        },
        status=status.HTTP_200_OK,
    )
