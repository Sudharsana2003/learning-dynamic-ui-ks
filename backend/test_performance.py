#!/usr/bin/env python3
"""
Performance test for video streaming optimization

Tests the speed of video stream URL generation after our optimizations:
1. Removed 300ms frontend debounce delay
2. Background metadata sync (non-blocking)
3. Reduced cache buffer time
4. Longer token duration requests

Usage: python test_performance.py
"""

import json
from django.contrib.auth.models import AnonymousUser
from django.test import RequestFactory
from user_progress.views import EpisodeVideoStreamView
from contents.models import Episode
from django.contrib.auth import get_user_model
import os
import sys
import django
import time
from unittest.mock import patch, MagicMock

# Setup Django
sys.path.append('/Users/nishalsingh/Documents/sources/kadhaishorts/backend')
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
django.setup()


User = get_user_model()


def time_function(func, *args, **kwargs):
    """Time a function execution"""
    start = time.time()
    result = func(*args, **kwargs)
    end = time.time()
    return result, (end - start) * 1000  # Return result and milliseconds


def test_stream_performance():
    """Test video stream URL generation performance"""

    print("🚀 Video Streaming Performance Test")
    print("=" * 50)

    # Create test user and episode
    try:
        user = User.objects.filter(is_superuser=True).first()
        if not user:
            print("❌ No superuser found. Create one first.")
            return

        episode = Episode.objects.filter(is_active=True).first()
        if not episode:
            print("❌ No active episodes found.")
            return

        print(f"📺 Testing with Episode: {episode.id} - {episode.title}")
        print(f"👤 Testing with User: {user.username}")
        print()

        # Setup request
        factory = RequestFactory()
        request_data = {
            'episode_id': episode.id,
            'quality': 'auto',
            'language_code': 'en',
            'duration_seconds': 7200,  # 2 hours
            'platform': 'android'
        }

        request = factory.post('/api/video-stream/',
                               data=json.dumps(request_data),
                               content_type='application/json')
        request.user = user

        view = EpisodeVideoStreamView()
        view.request = request

        # Test 1: First request (might do metadata sync)
        print("🔄 Test 1: First stream request (potential metadata sync)")

        with patch('threading.Thread') as mock_thread:
            # Mock background thread to see if it's called
            response, duration = time_function(view.post, request)

            print(f"   ⏱️  Response time: {duration:.1f}ms")
            print(f"   📊 Status code: {response.status_code}")

            if mock_thread.called:
                print("   ⚡ Background metadata sync initiated (non-blocking)")
            else:
                print("   ✅ No metadata sync needed")

        # Test 2: Subsequent request (should be faster)
        print("\n🔄 Test 2: Cached episode request")
        response, duration = time_function(view.post, request)

        print(f"   ⏱️  Response time: {duration:.1f}ms")
        print(f"   📊 Status code: {response.status_code}")

        if response.status_code == 200:
            try:
                data = json.loads(response.content)
                stream_data = data.get('stream_data', {})
                print(f"   🎯 Token duration: {stream_data.get('duration_seconds', 0)}s")
                print(
                    f"   🔒 Stream URL generated: {'Yes' if stream_data.get('stream_url') else 'No'}")
            except:
                pass

        # Test 3: Multiple rapid requests (simulate mobile app behavior)
        print("\n🔄 Test 3: Rapid requests simulation")
        times = []

        for i in range(5):
            response, duration = time_function(view.post, request)
            times.append(duration)
            print(f"   Request {i+1}: {duration:.1f}ms")

        avg_time = sum(times) / len(times)
        print(f"\n   📈 Average time: {avg_time:.1f}ms")
        print(f"   🏃 Fastest time: {min(times):.1f}ms")
        print(f"   🐌 Slowest time: {max(times):.1f}ms")

        # Performance assessment
        print("\n" + "=" * 50)
        print("📋 PERFORMANCE ASSESSMENT")
        print("=" * 50)

        if avg_time < 200:
            print("🟢 EXCELLENT: Average response time under 200ms")
        elif avg_time < 500:
            print("🟡 GOOD: Average response time under 500ms")
        elif avg_time < 1000:
            print("🟠 ACCEPTABLE: Average response time under 1s")
        else:
            print("🔴 NEEDS OPTIMIZATION: Average response time over 1s")

        print(f"   Target: < 500ms for good mobile experience")
        print(f"   Actual: {avg_time:.1f}ms average")

        # Check if background sync is working
        if hasattr(episode, 'metadata_synced') and episode.metadata_synced:
            print("✅ Metadata already synced - future requests will be faster")
        else:
            print("⚡ Background metadata sync will improve future performance")

    except Exception as e:
        print(f"❌ Error during testing: {e}")
        import traceback
        traceback.print_exc()


if __name__ == "__main__":
    test_stream_performance()
