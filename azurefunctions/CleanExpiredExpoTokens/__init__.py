"""
Azure Timer Trigger Function for Cleaning Expired Expo Tokens

This function runs on a scheduled timer (daily at 2:00 AM UTC)
and triggers the Django API to clean expired and inactive Expo push tokens.

Schedule: 0 0 2 * * * (2:00 AM UTC daily)
Endpoint: POST {DJANGO_API_URL}/api/notifications/clean-expired-expo-tokens/
Authentication: X-Azure-Function-Key header with shared secret

Cleanup Criteria:
- Tokens inactive for > 90 days
- Tokens marked as is_active=False
- Tokens with invalid format
"""

import datetime
import logging
import os
import requests
import azure.functions as func

# Configure logging
logger = logging.getLogger(__name__)


def main(mytimer: func.TimerRequest) -> None:
    """
    Azure Timer Trigger function to clean expired Expo tokens.

    This function is triggered by a timer (cron schedule) and calls
    the Django API endpoint to clean expired and inactive tokens.

    Args:
        mytimer: Timer trigger information from Azure Functions
    """
    utc_timestamp = (
        datetime.datetime.utcnow().replace(tzinfo=datetime.timezone.utc).isoformat()
    )

    # Check if function is running on schedule
    if mytimer.past_due:
        logger.warning("The timer is past due!")

    logger.info(f"Clean Expired Expo Tokens Trigger executed at: {utc_timestamp}")

    try:
        # Get configuration from environment
        api_url = os.getenv("DJANGO_API_URL")
        # Azure Connection Strings are prefixed with CUSTOMCONNSTR_
        api_key = os.getenv("CUSTOMCONNSTR_AZURE_FUNCTION_SECRET")

        # Validate configuration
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

        # Construct the endpoint URL
        endpoint = f"{api_url.rstrip('/')}/api/notifications/clean-expired-expo-tokens/"

        logger.info(f"Calling Django API endpoint: {endpoint}")

        # Make the API request
        response = requests.post(
            endpoint,
            headers={
                "X-Azure-Function-Key": api_key,
                "Content-Type": "application/json",
                "User-Agent": "Azure-Function-CleanExpoTokens/1.0",
            },
            timeout=120,  # 2 minute timeout for cleanup operations
        )

        # Check response status
        response.raise_for_status()

        # Log the result
        result = response.json()
        logger.info(
            f"Expo token cleanup completed successfully. "
            f"Status: {result.get('status')}, "
            f"Deleted: {result.get('deleted_count')}, "
            f"Remaining Active: {result.get('remaining_active_count')}"
        )

        # Log cleanup details
        if result.get("details"):
            details = result.get("details")
            logger.info(
                f"Cleanup details - "
                f"Inactive tokens: {details.get('inactive_deleted', 0)}, "
                f"Expired tokens (>90 days): {details.get('expired_deleted', 0)}, "
                f"Invalid format: {details.get('invalid_format_deleted', 0)}"
            )

        # Log any warnings
        if result.get("warnings"):
            for warning in result.get("warnings"):
                logger.warning(f"Cleanup warning: {warning}")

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
            f"Unexpected error in clean expired tokens trigger: {str(e)}", exc_info=True
        )
        raise
