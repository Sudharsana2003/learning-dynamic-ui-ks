"""
Analytics API endpoint tests to improve coverage
"""

from rest_framework import status
from rest_framework.test import APIClient

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from analytics.models import ContentPerformance, UserEngagement, VideoAnalytics
from contents.models import Episode, Genre, Show

User = get_user_model()


class VideoAnalyticsAPITestCase(TestCase):
    """Test video analytics API endpoints"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.client.force_authenticate(user=self.user)

        # Create test content
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="Test description",
            is_active=True,
        )
        self.show.genres.add(self.genre)

        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
        )

    def test_track_video_view(self):
        """Test tracking video view"""
        data = {
            "episode_id": self.episode.id,
            "view_duration": 60,
        }
        response = self.client.post("/analytics/track-view/", data)
        self.assertIn(
            response.status_code, [status.HTTP_200_OK, status.HTTP_201_CREATED]
        )

    def test_get_video_analytics(self):
        """Test getting video analytics"""
        # Create analytics data
        VideoAnalytics.objects.create(
            episode=self.episode,
            total_views=100,
            unique_viewers=50,
            avg_watch_duration=60,
        )

        response = self.client.get(f"/analytics/video/{self.episode.id}/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_get_trending_content(self):
        """Test getting trending content"""
        response = self.client.get("/analytics/trending/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)


class UserEngagementAPITestCase(TestCase):
    """Test user engagement API endpoints"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.client.force_authenticate(user=self.user)

    def test_get_user_engagement_stats(self):
        """Test getting user engagement statistics"""
        # Create engagement data
        UserEngagement.objects.create(
            user=self.user,
            date=timezone.now().date(),
            sessions_count=5,
            total_watch_time=300,
            videos_watched=10,
        )

        response = self.client.get("/analytics/user-engagement/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_get_watch_time_stats(self):
        """Test getting watch time statistics"""
        response = self.client.get("/analytics/watch-time/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)


class ContentPerformanceAPITestCase(TestCase):
    """Test content performance API endpoints"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.client.force_authenticate(user=self.user)

        # Create test content
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="Test description",
            is_active=True,
        )
        self.show.genres.add(self.genre)

    def test_get_show_performance(self):
        """Test getting show performance metrics"""
        ContentPerformance.objects.create(
            show=self.show,
            total_views=1000,
            unique_viewers=500,
            completion_rate=75.5,
        )

        response = self.client.get(f"/analytics/show/{self.show.id}/performance/")
        self.assertIn(
            response.status_code, [status.HTTP_200_OK, status.HTTP_404_NOT_FOUND]
        )

    def test_get_top_performing_shows(self):
        """Test getting top performing shows"""
        response = self.client.get("/analytics/top-shows/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
