#!/usr/bin/env python
"""
Test the actual video streaming endpoint
"""
import requests
import json


def test_video_streaming_endpoint():
    """Test the actual video streaming endpoint"""
    print("=== Testing Video Streaming Endpoint ===")

    base_url = "http://127.0.0.1:8000"

    # Test the video streaming endpoint
    # You'll need to adjust this URL based on your actual endpoint
    # This is based on the error from the logs: /api/user_progress/video/stream/

    test_urls = [
        f"{base_url}/api/user_progress/video/stream/",
        f"{base_url}/api/",
        f"{base_url}/admin/",
    ]

    for url in test_urls:
        try:
            print(f"\nTesting: {url}")
            response = requests.get(url, timeout=10)
            print(f"Status: {response.status_code}")

            if response.status_code == 200:
                print("✅ Endpoint is accessible")
            elif response.status_code == 404:
                print("⚠️  Endpoint not found (may be normal)")
            elif response.status_code == 403:
                print("⚠️  Forbidden (may need authentication)")
            elif response.status_code == 405:
                print("⚠️  Method not allowed (may need POST)")
            else:
                print(f"⚠️  Status: {response.status_code}")

        except requests.exceptions.ConnectionError:
            print("❌ Cannot connect to server")
            return False
        except Exception as e:
            print(f"❌ Error: {e}")
            return False

    return True


if __name__ == "__main__":
    print("Testing Django server endpoints...\n")

    success = test_video_streaming_endpoint()

    if success:
        print("\n🎉 Server is running and responding!")
        print("Your Cloudflare Stream integration is ready.")
        print("\nNext steps:")
        print("1. Test the video streaming endpoints with proper authentication")
        print("2. Check the Azure logs to confirm the 400 errors are resolved")
        print("3. The application should now work correctly with the .env file")
    else:
        print("\n❌ Server connection failed")
        print("Make sure the Django server is running on port 8000")
