import logging

from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response

from django.db import transaction
from django.shortcuts import get_object_or_404

from contents.models import Episode
from core.feature_flags import is_feature_enabled
from utils.etag_utils import etag_response

from .models import CoinTransaction, UserCoin
from .serializers import (
    CoinBalanceUpdateSerializer,
    CoinSpendSerializer,
    CoinTransactionSerializer,
    ConsumptionRecordSerializer,
    UserCoinSerializer,
)

logger = logging.getLogger(__name__)


class UserCoinViewSet(viewsets.ModelViewSet):
    """ViewSet for user coin management"""

    serializer_class = UserCoinSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return UserCoin.objects.filter(user=self.request.user)

    def get_object(self):
        """Get or create user coin account"""
        coin_account, created = UserCoin.objects.get_or_create(user=self.request.user)
        return coin_account

    def _check_coin_system_enabled(self):
        """
        Raise 403 if coin system is disabled.

        Admin endpoints are not checked - they remain accessible for cleanup
        and manual adjustments even when the coin system is disabled.
        """
        if not is_feature_enabled("enable_coin_system"):
            raise PermissionDenied(
                detail="Coin system is currently disabled. Please use subscription for access.",
                code="coin_system_disabled",
            )

    @action(detail=False, methods=["get"])
    def balance(self, request):
        """Get user's current coin balance"""
        self._check_coin_system_enabled()
        coin_account = self.get_object()
        return Response(
            {
                "balance": coin_account.balance,
                "lifetime_earned": coin_account.lifetime_earned,
                "lifetime_spent": coin_account.lifetime_spent,
            }
        )

    @action(detail=False, methods=["get"])
    def transactions(self, request):
        """Get user's coin transaction history"""
        self._check_coin_system_enabled()
        transactions = CoinTransaction.objects.filter(user=request.user).order_by(
            "-created_at"
        )[
            :50
        ]  # Last 50 transactions
        serializer = CoinTransactionSerializer(transactions, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=["post"], permission_classes=[IsAdminUser])
    def spend(self, request):
        """Admin endpoint to spend coins to unlock an episode"""
        serializer = CoinSpendSerializer(data=request.data)
        if serializer.is_valid():
            episode_id = serializer.validated_data["episode_id"]
            user_id = request.data.get("user_id")

            if not user_id:
                return Response(
                    {"error": "user_id is required for admin coin spending"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            try:
                from user_management.models import CustomUser
                from user_progress.services import EpisodeUnlockService

                user = get_object_or_404(CustomUser, id=user_id)
                episode = get_object_or_404(Episode, id=episode_id)

                # Use new episode unlock service
                unlock = EpisodeUnlockService.unlock_episode(
                    user=user,
                    episode=episode,
                    unlock_method="admin",
                    admin_user=request.user,
                )

                return Response(
                    {
                        "message": "Episode unlocked successfully",
                        "episode_title": episode.title,
                        "user": user.username,
                        "coins_spent": unlock.coins_spent,
                        "unlock_method": unlock.unlock_method,
                        "unlocked_at": unlock.unlocked_at,
                    }
                )

            except ValueError as e:
                return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
            except Exception as e:
                return Response(
                    {"error": f"Failed to unlock episode: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=False, methods=["post"], url_path="user_spend_coins")
    def user_spend_coins(self, request):
        """User endpoint to spend coins to unlock an episode for themselves.

        Returns stream_data in the response so the frontend can start playback
        immediately without a separate POST /stream/ round-trip.
        """
        self._check_coin_system_enabled()
        serializer = CoinSpendSerializer(data=request.data)
        if serializer.is_valid():
            episode_id = serializer.validated_data["episode_id"]
            language_code = serializer.validated_data.get("language_code")
            try:
                from user_progress.services import EpisodeUnlockService

                episode = get_object_or_404(Episode, id=episode_id)
                unlock = EpisodeUnlockService.unlock_episode(
                    user=request.user,
                    episode=episode,
                    unlock_method="coins",
                )

                response_data = {
                    "message": "Episode unlocked successfully",
                    "episode_title": episode.title,
                    "coins_spent": unlock.coins_spent,
                    "unlock_method": unlock.unlock_method,
                    "unlocked_at": unlock.unlocked_at,
                }

                # Generate stream_data so frontend can play immediately
                response_data["stream_data"] = self._generate_stream_data(
                    episode, language_code
                )

                return Response(response_data)
            except ValueError as e:
                return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
            except Exception as e:
                return Response(
                    {"error": f"Failed to unlock episode: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def _generate_stream_data(self, episode, language_code=None):
        """Generate a signed stream URL + metadata for immediate playback.

        Best-effort: returns None on failure so unlock still succeeds.
        """
        try:
            from django.utils import timezone

            from user_progress.views import (
                EpisodeVideoStreamView,
                get_provider_metadata,
            )

            # Resolve language (same logic as EpisodeVideoStreamView)
            preferred_language = language_code
            if not preferred_language:
                preferred_language = getattr(episode, "default_language", None) or "en"

            expires_in = 1800  # 30 min, matches POST /stream/

            # Reuse the same provider stream URL logic
            stream_view = EpisodeVideoStreamView()
            stream_url, active_provider = stream_view._create_provider_stream_url(
                episode=episode,
                expires_in=expires_in,
                language_code=preferred_language,
            )

            if not stream_url:
                return None

            video_metadata = {}
            try:
                video_metadata = get_provider_metadata(episode)
            except Exception:
                pass

            expires_at = timezone.now() + timezone.timedelta(seconds=expires_in)

            return {
                "stream_url": stream_url,
                "thumbnail_url": video_metadata.get("thumbnail"),
                "poster_url": video_metadata.get("poster"),
                "expires_at": expires_at,
                "duration_seconds": expires_in,
                "video_duration_seconds": episode.video_duration,
                "provider": active_provider,
                "language_code": preferred_language,
                "url_type": (
                    "bunny_playlist"
                    if active_provider == "bunny"
                    else "cloudflare_manifest"
                ),
            }
        except Exception as e:
            logger.warning(f"Failed to generate stream_data for unlock: {e}")
            return None

    @action(detail=False, methods=["post"], permission_classes=[IsAdminUser])
    def add_coins(self, request):
        """Admin endpoint to add coins to a user's account"""
        user_id = request.data.get("user_id")
        amount = request.data.get("amount")
        description = request.data.get("description", "Admin coin grant")
        transaction_type = request.data.get("transaction_type", "admin_adjustment")

        if not user_id:
            return Response(
                {"error": "user_id is required"}, status=status.HTTP_400_BAD_REQUEST
            )

        if not amount or amount <= 0:
            return Response(
                {"error": "amount must be a positive number"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            from user_management.models import CustomUser

            user = get_object_or_404(CustomUser, id=user_id)
            coin_account, created = UserCoin.objects.get_or_create(user=user)

            with transaction.atomic():
                coin_account.add_coins(
                    amount=amount,
                    transaction_type=transaction_type,
                    description=description,
                )

            return Response(
                {
                    "message": "Coins added successfully",
                    "amount_added": amount,
                    "new_balance": coin_account.balance,
                    "user": user.username,
                }
            )

        except Exception:
            return Response(
                {"error": "Failed to add coins"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=["post"], permission_classes=[IsAdminUser])
    def admin_update(self, request):
        """Admin endpoint to adjust user coin balance"""
        user_id = request.data.get("user_id")
        if not user_id:
            return Response(
                {"error": "user_id is required"}, status=status.HTTP_400_BAD_REQUEST
            )

        try:
            from user_management.models import CustomUser

            user = get_object_or_404(CustomUser, id=user_id)
            coin_account, created = UserCoin.objects.get_or_create(user=user)

            serializer = CoinBalanceUpdateSerializer(data=request.data)
            if serializer.is_valid():
                amount = serializer.validated_data["amount"]
                description = serializer.validated_data["description"]
                transaction_type = serializer.validated_data["transaction_type"]

                with transaction.atomic():
                    if amount > 0:
                        coin_account.add_coins(
                            amount=amount,
                            transaction_type=transaction_type,
                            description=description,
                        )
                    else:
                        coin_account.spend_coins(
                            amount=abs(amount), description=description
                        )

                return Response(
                    {
                        "message": "Balance updated successfully",
                        "new_balance": coin_account.balance,
                        "user": user.username,
                    }
                )

            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        except Exception as e:
            return Response(
                {"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @action(detail=False, methods=["get"], url_path="consumption-records")
    def consumption_records(self, request):
        """
        User endpoint to get user's paid episode consumption records
        """
        self._check_coin_system_enabled()
        queryset = CoinTransaction.objects.filter(
            user=request.user,
            transaction_type="spent",
            episode__isnull=False,
            amount__lt=0,
        ).order_by("-created_at")

        serializer = ConsumptionRecordSerializer(queryset, many=True)
        return etag_response(request, serializer.data)
