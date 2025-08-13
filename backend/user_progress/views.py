from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.decorators import action
from rest_framework.throttling import UserRateThrottle
from django.core.exceptions import ValidationError
from django.db.models import Count, Sum
from django.shortcuts import get_object_or_404

from contents.models import Show, Episode
from contents.serializers import ShowListSerializer
from .models import UserEpisodeUnlock, Reservation
from .services import EpisodeUnlockService
from .serializers import (
    UserEpisodeUnlockSerializer, EpisodeUnlockRequestSerializer,
    UserProgressStatsSerializer, EpisodeAccessStatusSerializer,
    ReservationSerializer
)
from coin_management.services import CoinAccountService


class EpisodeUnlockThrottle(UserRateThrottle):
    """Custom throttle for episode unlock operations"""
    scope = 'episode_unlock'
    rate = '10/min'  # 10 unlocks per minute max


class EpisodeUnlockViewSet(viewsets.ReadOnlyModelViewSet):
    """ViewSet for episode unlock operations and history"""
    serializer_class = UserEpisodeUnlockSerializer
    permission_classes = [IsAuthenticated]
    throttle_classes = [EpisodeUnlockThrottle]

    def get_queryset(self):
        """Return user's episode unlocks"""
        return UserEpisodeUnlock.objects.filter(
            user=self.request.user
        ).select_related('episode', 'episode__show', 'user')

    @action(detail=False, methods=['post'], url_path='unlock')
    def unlock_episode(self, request):
        """Unlock an episode with proper validation and rate limiting"""
        serializer = EpisodeUnlockRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                serializer.errors, status=status.HTTP_400_BAD_REQUEST
            )

        episode_id = serializer.validated_data['episode_id']
        unlock_method = serializer.validated_data.get('unlock_method', 'coins')

        try:
            episode = get_object_or_404(Episode, id=episode_id, is_active=True)

            # Use service to handle unlock logic
            unlock = EpisodeUnlockService.unlock_episode(
                user=request.user,
                episode=episode,
                unlock_method=unlock_method
            )

            response_serializer = UserEpisodeUnlockSerializer(unlock)
            return Response(
                response_serializer.data, status=status.HTTP_201_CREATED
            )

        except ValidationError as e:
            return Response(
                {'error': str(e)}, status=status.HTTP_400_BAD_REQUEST
            )
        except Exception:
            return Response(
                {'error': 'Failed to unlock episode'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @action(
        detail=False, methods=['get'],
        url_path='check-access/(?P<episode_id>[^/.]+)'
    )
    def check_access(self, request, episode_id=None):
        """Check if user has access to an episode"""
        try:
            episode = get_object_or_404(Episode, id=episode_id, is_active=True)

            # Check if already unlocked
            existing_unlock = UserEpisodeUnlock.objects.filter(
                user=request.user, episode=episode
            ).first()

            if existing_unlock:
                data = {
                    'episode_id': episode.id,
                    'has_access': True,
                    'access_reason': 'Already unlocked',
                    'coin_cost': episode.coin_cost or 0,
                    'user_balance': 0,  # Will be set below
                    'can_afford': True,
                    'already_unlocked': True,
                    'unlock_method': existing_unlock.unlock_method,
                    'unlocked_at': existing_unlock.unlocked_at
                }
            else:
                # Check if episode is free
                if episode.coin_cost == 0:
                    data = {
                        'episode_id': episode.id,
                        'has_access': True,
                        'access_reason': 'Free episode',
                        'coin_cost': 0,
                        'user_balance': 0,
                        'can_afford': True,
                        'already_unlocked': False
                    }
                else:
                    # Check user's coin balance
                    coin_service = CoinAccountService()
                    account, _ = coin_service.get_or_create_account(
                        request.user
                    )

                    access_reason = (
                        'Requires coins' if account.balance < episode.coin_cost
                        else 'Can unlock'
                    )

                    data = {
                        'episode_id': episode.id,
                        'has_access': account.balance >= episode.coin_cost,
                        'access_reason': access_reason,
                        'coin_cost': episode.coin_cost,
                        'user_balance': account.balance,
                        'can_afford': account.balance >= episode.coin_cost,
                        'already_unlocked': False
                    }

            serializer = EpisodeAccessStatusSerializer(data)
            return Response(serializer.data)

        except Episode.DoesNotExist:
            return Response(
                {'error': 'Episode not found'},
                status=status.HTTP_404_NOT_FOUND
            )


class UserProgressStatsView(APIView):
    """User progress statistics and analytics"""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Get comprehensive user progress statistics"""
        user = request.user

        # Basic unlock stats
        unlocks = UserEpisodeUnlock.objects.filter(user=user)
        total_unlocks = unlocks.count()
        total_coins_spent = unlocks.aggregate(
            total=Sum('coins_spent')
        )['total'] or 0

        # Unlock methods breakdown
        unlock_methods = unlocks.values('unlock_method').annotate(
            count=Count('id')
        )
        unlock_methods_breakdown = {
            item['unlock_method']: item['count']
            for item in unlock_methods
        }

        # Shows progress analysis
        watched_episodes = unlocks.values_list('episode_id', flat=True)
        watched_shows = Show.objects.filter(
            episodes__id__in=watched_episodes
        ).distinct()

        shows_in_progress = 0
        completed_shows = 0

        for show in watched_shows:
            total_episodes = show.episodes.filter(is_active=True).count()
            watched_count = show.episodes.filter(
                id__in=watched_episodes, is_active=True
            ).count()

            if watched_count == total_episodes:
                completed_shows += 1
            elif watched_count > 0:
                shows_in_progress += 1

        # Favorite genres analysis
        favorite_genres = list(
            Show.objects.filter(
                episodes__id__in=watched_episodes
            ).values_list('genre__name', flat=True)
            .annotate(count=Count('genre'))
            .order_by('-count')[:5]
        )

        # Recent unlocks
        recent_unlocks = unlocks.select_related(
            'episode', 'episode__show'
        ).order_by('-unlocked_at')[:10]

        data = {
            'total_unlocks': total_unlocks,
            'total_coins_spent': total_coins_spent,
            'unlock_methods_breakdown': unlock_methods_breakdown,
            'shows_in_progress': shows_in_progress,
            'completed_shows': completed_shows,
            'favorite_genres': [g for g in favorite_genres if g],
            'recent_unlocks': recent_unlocks
        }

        serializer = UserProgressStatsSerializer(data)
        return Response(serializer.data)


class HomeScreenView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        # Continue Watching: Shows where the user has watched at least one
        # episode but not all
        watched_episodes = UserEpisodeUnlock.objects.filter(
            user=user).values_list('episode_id', flat=True)
        watched_shows = Show.objects.filter(
            episodes__id__in=watched_episodes).distinct()

        continue_watching = []
        for show in watched_shows:
            total_episodes = show.episodes.count()
            watched_count = show.episodes.filter(
                id__in=watched_episodes).count()
            if watched_count < total_episodes:
                continue_watching.append(show)

        # Latest Releases: Recently added shows
        latest_releases = Show.objects.filter(
            is_coming_soon=False).order_by('-created_at')[:10]

        # Coming Soon: Shows that are not yet released
        coming_soon = Show.objects.filter(
            is_coming_soon=True).order_by('created_at')[:10]

        # You Might Like: Recommended shows based on genre and tags
        liked_genres = Show.objects.filter(
            id__in=watched_shows).values_list('genre_id', flat=True)
        you_might_like = Show.objects.filter(
            genre_id__in=liked_genres
        ).exclude(
            id__in=watched_shows
        ).distinct()[:10]

        data = {
            'continue_watching': ShowListSerializer(
                continue_watching, many=True, context={'request': request}
            ).data,
            'latest_releases': ShowListSerializer(
                latest_releases, many=True, context={'request': request}
            ).data,
            'coming_soon': ShowListSerializer(
                coming_soon, many=True, context={'request': request}
            ).data,
            'you_might_like': ShowListSerializer(
                you_might_like, many=True, context={'request': request}
            ).data,
        }

        return Response(data)


class ReserveShowView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        show_id = request.data.get('show_id')
        if not show_id:
            return Response(
                {"error": "Show ID is required"},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            show = Show.objects.get(id=show_id, is_coming_soon=True)
        except Show.DoesNotExist:
            return Response(
                {"error": "Show not found or is not a coming soon title"},
                status=status.HTTP_404_NOT_FOUND
            )

        reservation, created = Reservation.objects.get_or_create(
            user=request.user, show=show)

        if created:
            serializer = ReservationSerializer(reservation)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        else:
            return Response(
                {"message": "You have already reserved this show"},
                status=status.HTTP_200_OK
            )


class SearchView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        query = request.query_params.get('q', '')
        if not query:
            # Return trending searches if no query is provided
            trending = Show.objects.order_by(
                '-created_at')[:5]  # simple trending logic
            serializer = ShowListSerializer(
                trending, many=True, context={'request': request})
            return Response({'trending_searches': serializer.data})

        results = Show.objects.filter(title__icontains=query)
        serializer = ShowListSerializer(
            results, many=True, context={'request': request})
        return Response(serializer.data)
