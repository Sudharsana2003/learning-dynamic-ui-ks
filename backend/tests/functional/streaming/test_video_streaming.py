#!/usr/bin/env python
"""
Test script to verify video streaming URL generation
"""
import os
import sys
from pathlib import Path

import requests

import django

from contents.cloudflare_utils import CloudflareStreamClient

# Add the backend directory to Python path
backend_dir = Path(__file__).resolve().parent
sys.path.append(str(backend_dir))

# Set Django settings module
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")

# Setup Django
django.setup()


def get_first_video_id():
    """Get the first video ID from Cloudflare Stream for testing"""
    print("=== Getting Video List ===")

    try:
        client = CloudflareStreamClient()
        url = client.base_url
        response = requests.get(url, headers=client.headers)

        if response.status_code == 200:
            data = response.json()
            videos = data.get("result", [])

            if videos:
                video_id = videos[0]["uid"]
                video_meta = videos[0].get("meta", {})
                print(f"✓ Found video: {video_id}")
                print(f"Video name: {video_meta.get('name', 'Unknown')}")
                return video_id
            else:
                print("✗ No videos found in Stream")
                return None
        else:
            print(f"✗ Failed to get videos: HTTP {response.status_code}")
            return None

    except Exception as e:
        print(f"✗ Error getting videos: {e}")
        return None


def verify_signed_url_generation(video_id):
    """Test generating a signed URL for streaming"""
    print("\n=== Testing Signed URL Generation ===")
    print(f"Video ID: {video_id}")

    try:
        client = CloudflareStreamClient()

        # Test basic signed URL generation
        signed_url = client.create_signed_url(video_id)

        if signed_url:
            print("✓ Signed URL generated successfully")
            print(f"URL: {signed_url[:80]}...")

            # Verify URL structure
            if "videodelivery.net" in signed_url and video_id in signed_url:
                print("✓ URL structure looks correct")
                return True
            else:
                print("✗ URL structure appears incorrect")
                return False
        else:
            print("✗ Failed to generate signed URL")
            return False

    except Exception as e:
        print(f"✗ Error generating signed URL: {e}")
        return False


def verify_video_metadata(video_id):
    """Test getting video metadata"""
    print("\n=== Testing Video Metadata ===")

    try:
        client = CloudflareStreamClient()
        metadata = client.get_video_metadata(video_id)

        if metadata:
            print("✓ Video metadata retrieved successfully")
            print(f"Duration: {metadata.get('duration', 'Unknown')} seconds")
            print(f"Status: {metadata.get('status', {}).get('state', 'Unknown')}")
            print(f"Size: {metadata.get('size', 'Unknown')} bytes")

            # Check if video is ready for streaming
            status = metadata.get("status", {}).get("state", "")
            if status == "ready":
                print("✓ Video is ready for streaming")
                return True
            else:
                print(f"⚠ Video status: {status} (may not be ready for streaming)")
                return False
        else:
            print("✗ Failed to get video metadata")
            return False

    except Exception as e:
        print(f"✗ Error getting video metadata: {e}")
        return False


def verify_url_with_context():
    """Test signed URL with user context (simulating real usage)"""
    print("\n=== Testing URL with User Context ===")

    video_id = get_first_video_id()
    if not video_id:
        return False

    try:
        client = CloudflareStreamClient()

        # Simulate user context
        user_context = {
            "ip_address": "203.0.113.1",  # Example IP
        }

        signed_url = client.create_signed_url(
            video_id,
            user_context=user_context,
            expires_in=900,  # 15 minutes
            language_code="en",
        )

        if signed_url:
            print("✓ Signed URL with context generated successfully")
            print(f"URL: {signed_url[:80]}...")

            # Check for language parameter
            if "lang=en" in signed_url:
                print("✓ Language parameter included")
            else:
                print("ℹ Language parameter not found (may be normal)")

            return True
        else:
            print("✗ Failed to generate signed URL with context")
            return False

    except Exception as e:
        print(f"✗ Error generating URL with context: {e}")
        return False


if __name__ == "__main__":
    print("Testing Cloudflare Stream video functionality...\n")

    # Get a video ID for testing
    video_id = get_first_video_id()

    if not video_id:
        print("❌ Cannot proceed without a video ID")
        sys.exit(1)

    # Run tests
    metadata_ok = verify_video_metadata(video_id)
    signed_url_ok = verify_signed_url_generation(video_id)
    context_url_ok = verify_url_with_context()

    print("\n=== Test Summary ===")
    print(f"Video Metadata: {'✓' if metadata_ok else '✗'}")
    print(f"Signed URL: {'✓' if signed_url_ok else '✗'}")
    print(f"Context URL: {'✓' if context_url_ok else '✗'}")

    if all([metadata_ok, signed_url_ok, context_url_ok]):
        print("\n🎉 All video streaming tests passed!")
        print("Your Cloudflare Stream integration is working correctly.")
        print("The 400 error from the logs should now be resolved.")
    else:
        print("\n❌ Some video streaming tests failed.")
        print("Check the output above for specific issues.")
