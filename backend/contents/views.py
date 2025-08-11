from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from .models import Show, Reservation
from .serializers import ShowListSerializer, ReservationSerializer
from user_progress.models import UserEpisodeUnlock

class HomeScreenView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        
        # Continue Watching: Shows where the user has watched at least one episode but not all
        watched_episodes = UserEpisodeUnlock.objects.filter(user=user).values_list('episode_id', flat=True)
        watched_shows = Show.objects.filter(episodes__id__in=watched_episodes).distinct()
        
        continue_watching = []
        for show in watched_shows:
            total_episodes = show.episodes.count()
            watched_count = show.episodes.filter(id__in=watched_episodes).count()
            if watched_count < total_episodes:
                continue_watching.append(show)

        # Latest Releases: Recently added shows
        latest_releases = Show.objects.filter(is_coming_soon=False).order_by('-created_at')[:10]
        
        # Coming Soon: Shows that are not yet released
        coming_soon = Show.objects.filter(is_coming_soon=True).order_by('created_at')[:10]
        
        # You Might Like: Recommended shows based on genre and tags (simple implementation)
        liked_genres = Show.objects.filter(id__in=watched_shows).values_list('genre_id', flat=True)
        you_might_like = Show.objects.filter(genre_id__in=liked_genres).exclude(id__in=watched_shows).distinct()[:10]

        data = {
            'continue_watching': ShowListSerializer(continue_watching, many=True, context={'request': request}).data,
            'latest_releases': ShowListSerializer(latest_releases, many=True, context={'request': request}).data,
            'coming_soon': ShowListSerializer(coming_soon, many=True, context={'request': request}).data,
            'you_might_like': ShowListSerializer(you_might_like, many=True, context={'request': request}).data,
        }
        
        return Response(data)

class ReserveShowView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        show_id = request.data.get('show_id')
        if not show_id:
            return Response({"error": "Show ID is required"}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            show = Show.objects.get(id=show_id, is_coming_soon=True)
        except Show.DoesNotExist:
            return Response({"error": "Show not found or is not a coming soon title"}, status=status.HTTP_404_NOT_FOUND)
            
        reservation, created = Reservation.objects.get_or_create(user=request.user, show=show)
        
        if created:
            serializer = ReservationSerializer(reservation)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        else:
            return Response({"message": "You have already reserved this show"}, status=status.HTTP_200_OK)

class SearchView(APIView):
    def get(self, request):
        query = request.query_params.get('q', '')
        if not query:
            # Return trending searches if no query is provided
            trending = Show.objects.order_by('-created_at')[:5] # simple trending logic
            serializer = ShowListSerializer(trending, many=True, context={'request': request})
            return Response({'trending_searches': serializer.data})

        results = Show.objects.filter(title__icontains=query)
        serializer = ShowListSerializer(results, many=True, context={'request': request})
        return Response(serializer.data)
