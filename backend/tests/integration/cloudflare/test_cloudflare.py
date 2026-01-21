#!/usr/bin/env python
"""
Test script to verify Cloudflare integration with the .env file
"""
import os
import sys
from pathlib import Path

import django
from django.conf import settings

from contents.cloudflare_utils import CloudflareStreamClient

# Add the backend directory to Python path
backend_dir = Path(__file__).resolve().parent
sys.path.append(str(backend_dir))

# Set Django settings module
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")

# Setup Django
django.setup()


def test_cloudflare_credentials():
    """Test if Cloudflare credentials are loaded correctly"""
    print("=== Cloudflare Credentials Test ===")

    account_id = getattr(settings, "CLOUDFLARE_ACCOUNT_ID", "")
    api_token = getattr(settings, "CLOUDFLARE_API_TOKEN", "")

    print(f"CLOUDFLARE_ACCOUNT_ID: {'✓ Present' if account_id else '✗ Missing'}")
    print(f"CLOUDFLARE_API_TOKEN: {'✓ Present' if api_token else '✗ Missing'}")

    if account_id:
        print(f"Account ID (first 8 chars): {account_id[:8]}...")
    if api_token:
        print(f"API Token (first 8 chars): {api_token[:8]}...")

    return bool(account_id and api_token)


def test_cloudflare_client():
    """Test CloudflareStreamClient initialization"""
    print("\n=== Cloudflare Client Test ===")

    try:
        client = CloudflareStreamClient()
        print("✓ Client created successfully")
        print(f"Base URL: {client.base_url}")
        print(f"Headers configured: {'Authorization' in client.headers}")
        return True
    except Exception as e:
        print(f"✗ Client creation failed: {e}")
        return False


def test_cloudflare_api_connection():
    """Test actual connection to Cloudflare API"""
    print("\n=== Cloudflare API Connection Test ===")

    try:
        client = CloudflareStreamClient()

        # Try to make a simple API call to test connectivity
        # We'll try to get account details (this should work with valid credentials)
        import requests

        url = f"https://api.cloudflare.com/client/v4/accounts/{client.account_id}"
        response = requests.get(url, headers=client.headers)

        if response.status_code == 200:
            print("✓ API connection successful")
            data = response.json()
            if data.get("success"):
                account_name = data.get("result", {}).get("name", "Unknown")
                print(f"Connected to account: {account_name}")
                return True
            else:
                print(f"✗ API returned error: {data.get('errors', [])}")
                return False
        else:
            print(f"✗ API connection failed: HTTP {response.status_code}")
            print(f"Response: {response.text[:200]}...")
            return False

    except Exception as e:
        print(f"✗ API connection test failed: {e}")
        return False


if __name__ == "__main__":
    print("Testing Cloudflare integration...\n")

    # Test 1: Credentials
    creds_ok = test_cloudflare_credentials()

    # Test 2: Client initialization
    client_ok = test_cloudflare_client()

    # Test 3: API connection (only if credentials and client are OK)
    api_ok = False
    if creds_ok and client_ok:
        api_ok = test_cloudflare_api_connection()

    print("\n=== Test Summary ===")
    print(f"Credentials: {'✓' if creds_ok else '✗'}")
    print(f"Client Init: {'✓' if client_ok else '✗'}")
    print(f"API Connection: {'✓' if api_ok else '✗'}")

    if all([creds_ok, client_ok, api_ok]):
        print("\n🎉 All tests passed! Cloudflare integration is working correctly.")
    else:
        print("\n❌ Some tests failed. Check the output above for details.")
        sys.exit(1)
