"""
Daily Check-In API Views

RESTful endpoints for check-in functionality with:
- JWT authentication
- Comprehensive error handling
- PostHog analytics integration
"""

import logging

from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.posthog_client import capture_event
from notification.permissions import IsAzureFunctionRequest

from .notification_service import CheckInReminderService
from .services import DailyCheckInService

logger = logging.getLogger(__name__)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def perform_checkin(request):
    """
    Perform daily check-in for authenticated user.

    Endpoint: POST /daily-checkin/checkin/

    Returns:
        200: Check-in successful with reward details
        400: Already checked in today or validation error
        500: Server error

    Response:
        {
            "success": true,
            "message": "Check-in successful!",
            "data": {
                "coins_earned": 10,
                "current_streak": 2,
                "day_number": 2,
                "next_checkin_available": "2024-01-16"
            }
        }
    """
    try:
        # Perform check-in
        result = DailyCheckInService.perform_checkin(request.user)

        # Track successful check-in view (separate from service layer tracking)
        try:
            capture_event(
                user_id=str(request.user.id),
                event_name="checkin_api_success",
                properties={
                    "coins_earned": result["coins_earned"],
                    "day_number": result["day_number"],
                },
            )
        except Exception as e:
            logger.warning(f"Failed to track API analytics: {e}")

        return Response(
            {
                "success": True,
                "message": "Check-in successful! You earned {} coins.".format(
                    result["coins_earned"]
                ),
                "data": result,
            },
            status=status.HTTP_200_OK,
        )

    except ValueError as e:
        # User already checked in today
        return Response(
            {"success": False, "message": str(e), "error": "ALREADY_CHECKED_IN"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    except Exception as e:
        logger.error(f"Check-in error for user {request.user.id}: {e}", exc_info=True)

        # Track error event
        try:
            capture_event(
                user_id=str(request.user.id),
                event_name="checkin_api_error",
                properties={"error_message": str(e)},
            )
        except Exception:
            pass

        return Response(
            {
                "success": False,
                "message": "Failed to process check-in. Please try again.",
                "error": "SERVER_ERROR",
            },
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_checkin_status(request):
    """
    Get current check-in status and reward schedule.

    Endpoint: GET /daily-checkin/status/

    Returns:
        200: Check-in status with reward schedule
        500: Server error

    Response:
        {
            "success": true,
            "data": {
                "can_checkin": true,
                "has_checked_in_today": false,
                "current_streak": 2,
                "last_checkin_date": "2024-01-14",
                "next_day_number": 3,
                "next_reward": 30,
                "reward_schedule": [
                    {"day": 1, "coins": 10, "is_completed": true},
                    {"day": 2, "coins": 10, "is_completed": true},
                    {"day": 3, "coins": 30, "is_completed": false},
                    ...
                ],
                "recent_history": [...]
            }
        }
    """
    try:
        status_data = DailyCheckInService.get_checkin_status(request.user)

        return Response(
            {"success": True, "data": status_data}, status=status.HTTP_200_OK
        )

    except Exception as e:
        logger.error(
            f"Failed to get check-in status for user {request.user.id}: {e}",
            exc_info=True,
        )

        return Response(
            {
                "success": False,
                "message": "Failed to retrieve check-in status",
                "error": "SERVER_ERROR",
            },
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_reward_config(request):
    """
    Get current reward configuration.

    Endpoint: GET /daily-checkin/rewards/

    Returns:
        200: Reward configuration
        500: Server error

    Response:
        {
            "success": true,
            "data": {
                "rewards": {
                    "1": 10,
                    "2": 10,
                    "3": 30,
                    "4": 20,
                    "5": 25,
                    "6": 30,
                    "7": 50
                }
            }
        }
    """
    try:
        rewards = DailyCheckInService.get_reward_config()

        return Response(
            {"success": True, "data": {"rewards": rewards}}, status=status.HTTP_200_OK
        )

    except Exception as e:
        logger.error(f"Failed to get reward config: {e}", exc_info=True)

        return Response(
            {
                "success": False,
                "message": "Failed to retrieve reward configuration",
                "error": "SERVER_ERROR",
            },
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


@api_view(["POST"])
@permission_classes([IsAzureFunctionRequest])
def send_checkin_reminders(request):
    """
    Trigger daily check-in reminder notifications.

    Called by Azure Timer Function at 6:00 PM IST (12:30 PM UTC).
    Authentication: X-Azure-Function-Key header.

    Endpoint: POST /daily-checkin/send-reminders/
    """
    try:
        result = CheckInReminderService.send_checkin_reminders()
        return Response(result, status=status.HTTP_200_OK)
    except Exception as e:
        logger.error(f"Error sending check-in reminders: {e}", exc_info=True)
        return Response(
            {"status": "error", "error": str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
