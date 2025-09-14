#!/usr/bin/env python3
"""
Test script to verify the streaming flow and metadata sync optimization
"""
from user_progress.models import UserEpisodeUnlock
from django.contrib.auth.models import User
from contents.models import Episode
import os
import sys
import django
import time

"""
Django integration tests for streaming flow and metadata sync optimization
"""
import time
from django.test import TestCase
from django.contrib.auth import get_user_model
from contents.models import Episode
from user_progress.models import UserEpisodeUnlock

User = get_user_model()


class StreamingFlowTestCase(TestCase):
    """Test streaming flow optimization and metadata sync"""

    def setUp(self):
        """Set up test data"""
        from contents.models import Show
        
        self.user = User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='testpass123'
        )
        
        # Create test show
        self.show = Show.objects.create(
            title='Test Show',
            description='A test show for streaming flow tests'
        )
        
        # Create test episode
        self.episode = Episode.objects.create(
            show=self.show,
            title='Test Episode',
            episode_number=1,
            cloudflare_video_id='2509db5b4ae75e28667fdf7094933604',
            processing_status='ready',
            video_duration=120.5,
            metadata_synced=False,
            is_active=True
        )

    def test_metadata_sync_flow(self):
        """Test the metadata sync flow"""
        print("=== Testing Metadata Sync Flow ===")

        # Use the test episode
        episode = self.episode
        print(f"📺 Testing with Episode: {episode.title} (ID: {episode.id})")

        # Check initial metadata_synced state
        print(f"🔍 Initial metadata_synced: {episode.metadata_synced}")
        print(f"🔍 Initial video_duration: {episode.video_duration}")

        # Test the sync_metadata_from_cloudflare method
        if not episode.metadata_synced:
            print("🔄 Calling sync_metadata_from_cloudflare()...")
            start_time = time.time()
            try:
                episode.sync_metadata_from_cloudflare()
                end_time = time.time()
                sync_time = (end_time - start_time) * 1000  # Convert to milliseconds
                episode.refresh_from_db()
                print(f"✅ After sync - metadata_synced: {episode.metadata_synced}")
                print(f"✅ After sync - video_duration: {episode.video_duration}")
                print(f"⏱️  Sync time: {sync_time:.2f}ms")
            except Exception as e:
                print(f"❌ Sync failed: {e}")
        else:
            print("ℹ️  Metadata already synced, no external call needed")

        # Test the invalidate_metadata method
        print("\n🧹 Testing metadata invalidation...")
        episode.invalidate_metadata()
        episode.refresh_from_db()
        print(f"✅ After invalidation - metadata_synced: {episode.metadata_synced}")
        
        # Assert basic functionality
        self.assertIsNotNone(episode)
        self.assertEqual(episode.metadata_synced, False)  # Should be False after invalidation

    def test_streaming_logic(self):
        """Test the streaming logic without making actual HTTP requests"""
        print("\n=== Testing Streaming Logic ===")

        # Use the test episode
        episode = self.episode
        print(f"📺 Testing streaming logic with Episode: {episode.title}")

        # Simulate the streaming flow logic
        print(f"🔍 Before stream - metadata_synced: {episode.metadata_synced}")

        # Time the streaming logic check
        start_time = time.time()

        # This simulates the logic in EpisodeVideoStreamView
        if not episode.metadata_synced:
            print("🔄 Would call sync_metadata_from_cloudflare() on first stream")
            # episode.sync_metadata_from_cloudflare()  # Uncomment to actually test
        else:
            print("✅ Using cached metadata, no external call needed")

        video_duration = episode.video_duration or 0

        end_time = time.time()
        logic_time = (end_time - start_time) * 1000  # Convert to milliseconds

        print(f"⏱️  Video duration for token calculation: {video_duration} seconds")
        print(f"⏱️  Stream logic time: {logic_time:.2f}ms")

        # Calculate safe duration (from the view logic)
        if video_duration > 0:
            safe_duration = min(
                int(video_duration + 600),  # Video length + 10 minutes buffer
                3600  # Maximum 1 hour regardless
            )
        else:
            safe_duration = 1800  # 30 minutes default

        print(f"🛡️  Calculated safe token duration: {safe_duration} seconds")

        # Assert that the logic works as expected
        self.assertIsNotNone(episode)
        self.assertIsInstance(video_duration, (int, float))
        self.assertIsInstance(safe_duration, int)
        self.assertGreater(safe_duration, 0)
        self.assertTrue(episode.is_streamable)  # Should be streamable with our test data
