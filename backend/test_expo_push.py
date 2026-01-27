"""
Test script for Expo Push Notifications
Run this to test the Expo Push Service implementation
"""

import os
import sys

import django

from notification.expo_service import ExpoPushService

# Add the project root to Python path
sys.path.append("/Users/nishalsingh/Documents/sources/kadhaishorts/backend")

# Setup Django
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")
django.setup()


def test_expo_push_service():
    """Test the Expo Push Service with a dummy token"""
    print("🚀 Testing Expo Push Service...")

    # Test token validation
    valid_token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"  # nosec B105
    invalid_token = "invalid_token"  # nosec B105

    print(f"✅ Valid token test: {ExpoPushService._is_valid_expo_token(valid_token)}")
    print(
        f"❌ Invalid token test: {ExpoPushService._is_valid_expo_token(invalid_token)}"
    )

    # Test notification sending (will fail without real token, but tests the logic)
    print("\n📱 Testing notification sending logic...")
    result = ExpoPushService.send_notification(
        to=["ExponentPushToken[test_token_that_will_fail]"],
        title="Test Notification",
        body="This is a test notification from Django!",
    )

    print(f"Result: {result}")

    # Test bulk sending to all users
    print("\n📢 Testing bulk notification logic...")
    bulk_result = ExpoPushService.send_to_all_users(
        title="Bulk Test", body="Testing bulk notifications"
    )

    print(f"Bulk result: {bulk_result}")


if __name__ == "__main__":
    test_expo_push_service()
