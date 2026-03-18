"""
Azure Timer Trigger Function for Daily Check-In Reminder Notifications

This function runs on a scheduled timer (daily at 12:30 PM UTC = 6:00 PM IST)
and triggers the Django API to send push notifications to users who haven't
claimed their daily check-in reward.

Schedule: 0 30 12 * * * (12:30 PM UTC daily)
Endpoint: POST {DJANGO_API_URL}/api/daily-checkin/send-reminders/
Authentication: X-Azure-Function-Key header with shared secret
"""

import datetime
import logging
import os

import azure.functions as func
import requests

logger = logging.getLogger(__name__)


def main(mytimer: func.TimerRequest) -> None:
    """
    Azure Timer Trigger function to send daily check-in reminders.

    Calls the Django API endpoint which queries unclaimed users and
    sends personalized push notifications via the active provider.

    Args:
        mytimer: Timer trigger information from Azure Functions
    """
    utc_timestamp = (
        datetime.datetime.utcnow().replace(tzinfo=datetime.timezone.utc).isoformat()
    )

    if mytimer.past_due:
        logger.warning("The timer is past due!")

    logger.info(f"SendCheckInReminders executed at: {utc_timestamp}")

    try:
        api_url = os.getenv("DJANGO_API_URL")
        api_key = os.getenv("CUSTOMCONNSTR_AZURE_FUNCTION_SECRET")

        if not api_url:
            logger.error("DJANGO_API_URL environment variable not set")
            raise ValueError("Missing DJANGO_API_URL configuration")

        if not api_key:
            logger.error(
                "CUSTOMCONNSTR_AZURE_FUNCTION_SECRET environment variable not set"
            )
            raise ValueError(
                "Missing CUSTOMCONNSTR_AZURE_FUNCTION_SECRET configuration"
            )

        endpoint = f"{api_url.rstrip('/')}/api/daily-checkin/send-reminders/"

        logger.info(f"Calling Django API endpoint: {endpoint}")

        response = requests.post(
            endpoint,
            headers={
                "X-Azure-Function-Key": api_key,
                "Content-Type": "application/json",
                "User-Agent": "Azure-Function-SendCheckInReminders/1.0",
            },
            timeout=120,
        )

        response.raise_for_status()
        result = response.json()

        logger.info(
            f"Check-in reminders completed. "
            f"Status: {result.get('status')}, "
            f"Unclaimed: {result.get('total_unclaimed', 0)}, "
            f"Notifiable: {result.get('notifiable_users', 0)}, "
            f"Sent: {result.get('sent_count', 0)}, "
            f"Provider: {result.get('provider', 'unknown')}"
        )

        if result.get("errors"):
            for error in result["errors"]:
                logger.warning(f"Reminder send error: {error}")

    except requests.HTTPError as e:
        logger.error(
            f"HTTP error calling Django API: {e.response.status_code} - {e.response.text}",
            exc_info=True,
        )
        raise

    except requests.Timeout:
        logger.error("Request to Django API timed out after 120 seconds")
        raise

    except requests.RequestException as e:
        logger.error(f"Network error calling Django API: {str(e)}", exc_info=True)
        raise

    except Exception as e:
        logger.error(
            f"Unexpected error in SendCheckInReminders: {str(e)}", exc_info=True
        )
        raise
