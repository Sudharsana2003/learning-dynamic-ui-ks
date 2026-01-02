#!/usr/bin/env python
"""
Test script to verify Cloudflare Stream API specifically
"""
import os
import sys
from pathlib import Path

import requests

import django
from django.conf import settings

# Add the backend directory to Python path
backend_dir = Path(__file__).resolve().parent
sys.path.append(str(backend_dir))

# Set Django settings module
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")

# Setup Django
django.setup()


def test_stream_api_permissions():
    """Test Cloudflare Stream API permissions specifically"""
    print("=== Cloudflare Stream API Test ===")

    account_id = getattr(settings, "CLOUDFLARE_ACCOUNT_ID", "")
    api_token = getattr(settings, "CLOUDFLARE_API_TOKEN", "")

    if not account_id or not api_token:
        print("✗ Missing credentials")
        return False

    # Test Stream API endpoint
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/stream"
    headers = {
        "Authorization": f"Bearer {api_token}",
        "Content-Type": "application/json",
    }

    try:
        print(f"Testing Stream API: {url}")
        response = requests.get(url, headers=headers)

        print(f"HTTP Status: {response.status_code}")

        if response.status_code == 200:
            print("✓ Stream API access successful")
            data = response.json()
            if data.get("success"):
                videos = data.get("result", [])
                print(f"Found {len(videos)} videos in Stream")
                return True
            else:
                print(f"✗ API returned error: {data.get('errors', [])}")
                return False
        else:
            print(f"✗ Stream API failed: HTTP {response.status_code}")
            data = response.json() if response.content else {}
            print(f"Response: {data}")

            # Specific error handling
            if response.status_code == 403:
                print("\n🔍 Troubleshooting 403 Unauthorized:")
                print("1. Check if API token has 'Cloudflare Stream:Read' permission")
                print("2. Verify the account ID is correct")
                print("3. Ensure the token is not expired")
                print("4. Check if Cloudflare Stream is enabled for this account")

            return False

    except Exception as e:
        print(f"✗ Stream API test failed: {e}")
        return False


def test_token_verification():
    """Test token verification endpoint"""
    print("\n=== Token Verification Test ===")

    api_token = getattr(settings, "CLOUDFLARE_API_TOKEN", "")

    if not api_token:
        print("✗ Missing API token")
        return False

    # Test token verification endpoint
    url = "https://api.cloudflare.com/client/v4/user/tokens/verify"
    headers = {
        "Authorization": f"Bearer {api_token}",
        "Content-Type": "application/json",
    }

    try:
        response = requests.get(url, headers=headers)
        print(f"Token verification status: {response.status_code}")

        if response.status_code == 200:
            data = response.json()
            if data.get("success"):
                result = data.get("result", {})
                print("✓ Token is valid")
                print(f"Token ID: {result.get('id', 'Unknown')}")
                print(f"Status: {result.get('status', 'Unknown')}")
                return True
            else:
                print(f"✗ Token verification failed: {data.get('errors', [])}")
                return False
        else:
            print(f"✗ Token verification failed: HTTP {response.status_code}")
            return False

    except Exception as e:
        print(f"✗ Token verification failed: {e}")
        return False


if __name__ == "__main__":
    print("Testing Cloudflare Stream API access...\n")

    # Test token first
    token_ok = test_token_verification()

    # Test Stream API
    stream_ok = test_stream_api_permissions()

    print("\n=== Final Results ===")
    print(f"Token Valid: {'✓' if token_ok else '✗'}")
    print(f"Stream Access: {'✓' if stream_ok else '✗'}")

    if stream_ok:
        print("\n🎉 Cloudflare Stream API is working correctly!")
        print("You can now test the video streaming functionality.")
    else:
        print("\n❌ Stream API access failed.")
        print("Please check your API token permissions in Cloudflare dashboard.")
