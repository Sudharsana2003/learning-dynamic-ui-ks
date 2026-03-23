"""
API views for reward system endpoints.

Provides RESTful API for listing available rewards and claiming them.
All views require authentication.
"""

import logging

from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from coin_management.services import CoinAccountService
from utils.etag_utils import etag_response

from .referral_service import ReferralService
from .serializers import (
    AvailableRewardSerializer,
    ClaimRewardRequestSerializer,
    UnifiedHistorySerializer,
    UserRewardClaimSerializer,
)
from .services import RewardService

logger = logging.getLogger(__name__)


class AvailableRewardsView(APIView):
    """
    Lists all available reward tasks with user-specific claim status.

    Returns tasks ordered by display order with eligibility information.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Get all available reward tasks with claim status."""
        user = request.user

        try:
            available_tasks = RewardService.get_available_tasks(user)
            serializer = AvailableRewardSerializer(available_tasks, many=True)

            # Include user's current coin balance for frontend display
            coin_service = CoinAccountService()
            current_balance = coin_service.get_balance(user)

            return Response(
                {
                    "rewards": serializer.data,
                    "current_balance": current_balance,
                    "total_earned_from_rewards": RewardService.get_total_coins_earned(
                        user
                    ),
                },
                status=status.HTTP_200_OK,
            )

        except Exception as e:
            logger.error(f"Error fetching rewards for user {user.id}: {str(e)}")
            return Response(
                {"error": "Failed to fetch rewards"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class ClaimRewardView(APIView):
    """
    Allows users to claim a specific reward task.

    Validates eligibility, creates claim record, and disburses coins.
    Returns updated balance and claim details on success.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request):
        """Claim a reward task."""
        user = request.user

        # Validate request
        request_serializer = ClaimRewardRequestSerializer(data=request.data)
        if not request_serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "message": "Invalid request",
                    "errors": request_serializer.errors,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        task_type = request_serializer.validated_data["task_type"]

        # Claim reward via service
        try:
            success, message, claim = RewardService.claim_reward(user, task_type)

            if not success:
                logger.warning(
                    f"Claim failed for user {user.id}, task {task_type}: {message}"
                )
                return Response(
                    {
                        "success": False,
                        "message": message,
                        "coins_earned": None,
                        "new_balance": None,
                        "claim": None,
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
        except Exception as e:
            logger.error(
                f"Exception in claim_reward for user {user.id}, task {task_type}: {str(e)}",
                exc_info=True,
            )
            return Response(
                {
                    "success": False,
                    "message": f"Unexpected error: {str(e)}",
                    "coins_earned": None,
                    "new_balance": None,
                    "claim": None,
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        # Get updated balance
        # Standard claim response

        # Get updated balance
        coin_service = CoinAccountService()
        new_balance = coin_service.get_balance(user)

        # Serialize claim details
        claim_serializer = UserRewardClaimSerializer(claim)

        return Response(
            {
                "success": True,
                "message": message,
                "coins_earned": claim.coins_earned,
                "new_balance": new_balance,
                "claim": claim_serializer.data,
            },
            status=status.HTTP_200_OK,
        )


class RewardHistoryView(APIView):
    """
    Retrieves user's unified reward history including both reward claims and daily check-ins.

    Returns recent rewards ordered by date (newest first).
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Get user's unified reward history (rewards + daily check-ins) with pagination."""
        user = request.user
        page = int(request.query_params.get("page", 1))
        page_size = min(int(request.query_params.get("page_size", 20)), 100)

        try:
            result = RewardService.get_unified_reward_history(
                user, page=page, page_size=page_size
            )
            serializer = UnifiedHistorySerializer(result["items"], many=True)

            payload = {
                "history": serializer.data,
                "total_count": result["total_count"],
                "has_next": result["has_next"],
                "page": result["page"],
                "page_size": result["page_size"],
                "total_earned": RewardService.get_total_coins_earned(user),
            }

            # Use ETag caching only for page 1
            if page == 1:
                return etag_response(request, payload)
            return Response(payload)

        except Exception as e:
            logger.error(f"Error fetching reward history for user {user.id}: {str(e)}")
            return Response(
                {"error": "Failed to fetch reward history"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class ReferralStatsView(APIView):
    """
    Get user's referral statistics.

    Returns referral code, successful/pending counts, earnings, and remaining slots.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Get referral stats for authenticated user."""
        user = request.user

        try:
            stats = ReferralService.get_referral_stats(user)
            return Response(stats, status=status.HTTP_200_OK)

        except Exception as e:
            logger.error(f"Error fetching referral stats for user {user.id}: {str(e)}")
            return Response(
                {"error": "Failed to fetch referral statistics"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class ValidateReferralCodeView(APIView):
    """
    Validate a referral code before signup.

    Public endpoint (no authentication required) for pre-signup validation.
    """

    permission_classes = []  # Public endpoint

    def post(self, request):
        """Validate referral code."""
        code = request.data.get("code", "").strip()

        if not code:
            return Response(
                {
                    "is_valid": False,
                    "message": "Referral code is required",
                    "referrer_username": None,
                },
                status=status.HTTP_200_OK,
            )

        is_valid, error_msg, referrer = ReferralService.validate_referral_code(code)

        if is_valid:
            return Response(
                {
                    "is_valid": True,
                    "message": "",
                    "referrer_username": referrer.username,
                },
                status=status.HTTP_200_OK,
            )
        else:
            return Response(
                {
                    "is_valid": False,
                    "message": error_msg,
                    "referrer_username": None,
                },
                status=status.HTTP_200_OK,
            )
