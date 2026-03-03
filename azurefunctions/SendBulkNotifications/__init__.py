"""
Azure Function: Queue-Triggered Bulk Notification Sender

Processes bulk notification requests from Azure Queue Storage.
Sends notifications in batches to prevent timeout and enable scaling.

Queue Message Format:
{
    "title": "Notification Title",
    "body": "Notification Body",
    "notification_type": "expo",  # or "fcm"
    "data": {"key": "value"},  # Optional extra data
    "batch_size": 500,  # Optional, default 500
    "user_ids": []  # Optional, if empty sends to all active users
}

Features:
- Auto-scaling: Azure automatically scales instances for large queues
- Batch processing: Sends in configurable batches (default 500)
- Error handling: Individual batch failures don't stop entire job
- Progress tracking: Logs success/failure counts
- Automatic retries: Azure Queue handles retries on failure
"""

import json
import logging
import os
from typing import Dict, List

import azure.functions as func
import requests

# Configure logging
logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)


def main(msg: func.QueueMessage) -> None:
    """
    Queue trigger function to send bulk notifications.

    Args:
        msg: Azure Queue message containing notification details
    """
    try:
        # Parse queue message
        message_body = msg.get_json()
        logger.info(
            f"Processing bulk notification request: {message_body.get('title', 'No title')}"
        )

        # Extract notification details
        title = message_body.get("title")
        body = message_body.get("body")
        notification_type = message_body.get("notification_type", "expo")
        data = message_body.get("data", {})
        batch_size = message_body.get("batch_size", 500)
        user_ids = message_body.get("user_ids", [])  # Empty = all users

        # Validate required fields
        if not title or not body:
            logger.error("Missing required fields: title and body")
            raise ValueError("title and body are required fields")

        # Get Django backend URL and secret from environment
        django_url = os.environ.get("DJANGO_API_URL")
        api_secret = os.environ.get("AZURE_FUNCTION_SECRET")

        if not django_url or not api_secret:
            logger.error(
                "Missing DJANGO_API_URL or AZURE_FUNCTION_SECRET environment variables"
            )
            raise ValueError("Environment variables not configured")

        # Call Django API to send notifications
        endpoint = f"{django_url.rstrip('/')}/notification/send-bulk-background/"

        payload = {
            "title": title,
            "body": body,
            "notification_type": notification_type,
            "data": data,
            "batch_size": batch_size,
            "user_ids": user_ids,
        }

        headers = {
            "Content-Type": "application/json",
            "X-Azure-Function-Key": api_secret,
        }

        logger.info(f"Calling Django API: {endpoint}")

        # Make API call with timeout
        response = requests.post(
            endpoint,
            json=payload,
            headers=headers,
            timeout=300,  # 5 minutes max per batch
        )

        # Check response
        if response.status_code == 200:
            result = response.json()
            logger.info(
                f"✅ Bulk notifications sent successfully. "
                f"Success: {result.get('total_success', 0)}, "
                f"Failure: {result.get('total_failure', 0)}, "
                f"Total: {result.get('total_sent', 0)}"
            )
        else:
            logger.error(
                f"❌ Django API returned error: {response.status_code} - {response.text[:500]}"
            )
            # Raise to trigger Azure retry
            raise Exception(f"Django API error: {response.status_code}")

    except json.JSONDecodeError as e:
        logger.error(f"Invalid JSON in queue message: {str(e)}")
        # Don't retry for invalid JSON
        return

    except requests.exceptions.Timeout:
        logger.error("Django API request timed out after 5 minutes")
        # Raise to trigger retry
        raise

    except requests.exceptions.RequestException as e:
        logger.error(f"Network error calling Django API: {str(e)}")
        # Raise to trigger retry
        raise

    except Exception as e:
        logger.error(
            f"Unexpected error processing bulk notification: {str(e)}", exc_info=True
        )
        # Raise to trigger retry
        raise
