"""
Unit tests for analytics services to improve coverage
"""

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from analytics.models import ContentPerformance, UserEngagement, VideoAnalytics
from analytics.services import AnalyticsService
from contents.models import Episode, Genre, Show
from user_progress.models import VideoWatchHistory

User = get_user_model()


class AnalyticsServiceTestCase(TestCase):
    """Test AnalyticsService methods"""

    def setUp(self):
        """Set up test data"""
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )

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

        self.service = AnalyticsService()

    def test_track_video_view(self):
        """Test tracking video view"""
        result = self.service.track_video_view(
            user=self.user,
            episode=self.episode,
            watch_duration=60,
        )
        self.assertIsNotNone(result)

    def test_get_video_analytics(self):
        """Test getting video analytics"""
        # Create analytics data
        VideoAnalytics.objects.create(
            episode=self.episode,
            total_views=100,
            unique_viewers=50,
            avg_watch_duration=60,
        )

        analytics = self.service.get_video_analytics(self.episode)
        self.assertIsNotNone(analytics)

    def test_get_user_engagement(self):
        """Test getting user engagement data"""
        # Create engagement data
        UserEngagement.objects.create(
            user=self.user,
            date=timezone.now().date(),
            sessions_count=5,
            total_watch_time=300,
            videos_watched=10,
        )

        engagement = self.service.get_user_engagement(self.user)
        self.assertIsNotNone(engagement)

    def test_get_trending_content(self):
        """Test getting trending content"""
        # Create performance data
        ContentPerformance.objects.create(
            show=self.show,
            total_views=1000,
            unique_viewers=500,
            completion_rate=75.5,
            trending_score=95.0,
        )

        trending = self.service.get_trending_content(limit=10)
        self.assertIsNotNone(trending)

    def test_calculate_completion_rate(self):
        """Test calculating video completion rate"""
        # Create watch history
        VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration=120,
            total_duration=120,
            watch_percentage=100.0,
        )

        rate = self.service.calculate_completion_rate(self.episode)
        self.assertIsNotNone(rate)
        self.assertGreaterEqual(rate, 0)
        self.assertLessEqual(rate, 100)

    def test_get_popular_shows(self):
        """Test getting popular shows"""
        # Create performance data
        ContentPerformance.objects.create(
            show=self.show,
            total_views=5000,
            unique_viewers=2000,
            completion_rate=80.0,
        )

        popular = self.service.get_popular_shows(limit=10)
        self.assertIsNotNone(popular)

    def test_track_user_session(self):
        """Test tracking user session"""
        result = self.service.track_user_session(
            user=self.user,
            session_duration=600,
        )
        self.assertIsNotNone(result)

    def test_get_watch_time_stats(self):
        """Test getting watch time statistics"""
        # Create watch history
        for i in range(5):
            VideoWatchHistory.objects.create(
                user=self.user,
                episode=self.episode,
                watch_duration=60,
                total_duration=120,
                watch_percentage=50.0,
            )

        stats = self.service.get_watch_time_stats(self.user)
        self.assertIsNotNone(stats)

    def test_get_show_performance(self):
        """Test getting show performance metrics"""
        ContentPerformance.objects.create(
            show=self.show,
            total_views=1000,
            unique_viewers=500,
            completion_rate=75.5,
        )

        performance = self.service.get_show_performance(self.show)
        self.assertIsNotNone(performance)

    def test_update_trending_scores(self):
        """Test updating trending scores"""
        ContentPerformance.objects.create(
            show=self.show,
            total_views=1000,
            unique_viewers=500,
            completion_rate=75.5,
        )

        result = self.service.update_trending_scores()
        self.assertIsNotNone(result)


class VideoAnalyticsModelTestCase(TestCase):
    """Test VideoAnalytics model methods"""

    def setUp(self):
        """Set up test data"""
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

    def test_create_video_analytics(self):
        """Test creating video analytics"""
        analytics = VideoAnalytics.objects.create(
            episode=self.episode,
            total_views=100,
            unique_viewers=50,
            avg_watch_duration=60,
        )
        self.assertEqual(analytics.episode, self.episode)
        self.assertEqual(analytics.total_views, 100)

    def test_update_video_analytics(self):
        """Test updating video analytics"""
        analytics = VideoAnalytics.objects.create(
            episode=self.episode,
            total_views=100,
            unique_viewers=50,
            avg_watch_duration=60,
        )

        analytics.total_views += 10
        analytics.save()
        analytics.refresh_from_db()
        self.assertEqual(analytics.total_views, 110)


class UserEngagementModelTestCase(TestCase):
    """Test UserEngagement model methods"""

    def setUp(self):
        """Set up test data"""
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )

    def test_create_user_engagement(self):
        """Test creating user engagement"""
        engagement = UserEngagement.objects.create(
            user=self.user,
            date=timezone.now().date(),
            sessions_count=5,
            total_watch_time=300,
            videos_watched=10,
        )
        self.assertEqual(engagement.user, self.user)
        self.assertEqual(engagement.sessions_count, 5)

    def test_get_engagement_for_date_range(self):
        """Test getting engagement for date range"""
        today = timezone.now().date()
        yesterday = today - timedelta(days=1)

        UserEngagement.objects.create(
            user=self.user,
            date=today,
            sessions_count=5,
            total_watch_time=300,
            videos_watched=10,
        )
        UserEngagement.objects.create(
            user=self.user,
            date=yesterday,
            sessions_count=3,
            total_watch_time=200,
            videos_watched=7,
        )

        engagement = UserEngagement.objects.filter(
            user=self.user,
            date__gte=yesterday,
        )
        self.assertEqual(engagement.count(), 2)
