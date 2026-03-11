from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from django.db.models import Avg, Count

from core.cache import cache_public_api
from core.cache.config import CACHE_TTL_GENRES
from user_progress.models import EpisodeResumeState
from utils.etag_utils import etag_response
from utils.translation_utils import TranslationMixin, get_translated_field_value

from .models import Episode, Genre, Rating, Season, Show, Trailer, TrailerLike
from .serializers import (
    EpisodeDetailSerializer,
    GenreSerializer,
    RatingCreateUpdateSerializer,
    SeasonSerializer,
    ShowSerializer,
)


def get_rating_statistics(show, user=None):
    """
    Get rating statistics for a show using optimized queries.

    Args:
        show: Show instance
        user: User instance (optional) - if provided, includes user's rating

    Returns:
        dict: {
            "average_rating": float (rounded to 2 decimals),
            "total_ratings": int,
            "user_rating": int or None (only if user provided),
            "user_comment": str or None (only if user provided)
        }
    """
    # Single aggregate query instead of separate count()
    stats = Rating.objects.filter(show=show).aggregate(
        avg_rating=Avg("rating"), total_ratings=Count("rating")
    )

    result = {
        "average_rating": round(stats["avg_rating"], 2) if stats["avg_rating"] else 0.0,
        "total_ratings": stats["total_ratings"],
    }

    # Get user's rating and completed episodes count if requested
    if user:
        user_rating_obj = Rating.objects.filter(show=show, user=user).first()
        if user_rating_obj:
            result["user_rating"] = user_rating_obj.rating
            result["user_comment"] = user_rating_obj.comment
            result["popup_shown"] = user_rating_obj.popup_shown
        else:
            result["user_rating"] = None
            result["user_comment"] = None
            result["popup_shown"] = False

        result["completed_episodes_count"] = EpisodeResumeState.objects.filter(
            user=user, episode__show=show, is_completed=True
        ).count()

    return result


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


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_show_rating_stats(request, show_id):
    """
    Get rating statistics for a show.
    GET /api/contents/shows/<show_id>/rating/

    Returns:
        {
            "average_rating": 4.5,
            "total_ratings": 1234,
            "user_rating": 5  # null if user hasn't rated
        }
    """
    try:
        show = Show.objects.get(id=show_id, is_active=True)
    except Show.DoesNotExist:
        return Response({"error": "Show not found"}, status=status.HTTP_404_NOT_FOUND)

    # Use optimized helper function (single aggregate query)
    data = get_rating_statistics(show, user=request.user)
    return Response(data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def rate_show(request, show_id):
    """
    Submit or update a rating for a show.
    POST /api/contents/shows/<show_id>/rate/

    Body:
        {
            "rating": 5,  # 1-5 (optional)
            "comment": "Great show!"  # optional
        }

    Both rating and comment are completely optional - users can submit without either.

    Returns:
        {
            "success": true,
            "message": "Rating submitted successfully",
            "rating": 5,
            "comment": "Great show!",
            "average_rating": 4.5,
            "total_ratings": 1234
        }

    """
    try:
        show = Show.objects.get(id=show_id, is_active=True)
    except Show.DoesNotExist:
        return Response({"error": "Show not found"}, status=status.HTTP_404_NOT_FOUND)

    serializer = RatingCreateUpdateSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    rating_value = serializer.validated_data.get("rating")
    comment_value = serializer.validated_data.get("comment", "")
    popup_shown_value = serializer.validated_data.get("popup_shown", False)

    # Build defaults — only include fields that were provided
    defaults = {}
    if "rating" in serializer.validated_data:
        defaults["rating"] = rating_value
    if "comment" in serializer.validated_data:
        defaults["comment"] = comment_value
    if popup_shown_value:
        defaults["popup_shown"] = True

    # Create or update rating (all fields are optional)
    rating_obj, created = Rating.objects.update_or_create(
        user=request.user,
        show=show,
        defaults=defaults,
    )

    # Get updated statistics using optimized helper function
    stats = get_rating_statistics(show)

    return Response(
        {
            "success": True,
            "message": (
                "Rating updated successfully"
                if not created
                else "Rating submitted successfully"
            ),
            "rating": rating_value,
            "comment": comment_value,
            "average_rating": stats["average_rating"],
            "total_ratings": stats["total_ratings"],
        }
    )
