"""
Integration tests for analytics API endpoints

Tests cover:
- POST /api/analytics/events/ - Log analytics events
- GET /api/analytics/dashboard/ - Dashboard metrics
- GET /api/analytics/realtime/ - Real-time stats
- GET /api/analytics/top-content/ - Top performing content
"""

from unittest.mock import patch

from rest_framework import status
from rest_framework.test import APITestCase

from django.utils import timezone

from analytics.models import AnalyticsEvent
from contents.models import Episode, Genre, Show
from user_management.models import CustomUser


class AnalyticsEventAPITestCase(APITestCase):
    """Test analytics event logging endpoint"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user = CustomUser.objects.create_user(
            username="testuser",
            email="test@example.com",
            password="testpass123",
        )
        self.genre = Genre.objects.create(name="Action")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)
        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
        )

    def test_log_event_success(self):
        """Test successfully logging an analytics event"""
        url = "/api/analytics/events/"
        data = {
            "event_type": "episode_view",
            "user_id": self.user.id,
            "session_id": "test-session-123",
            "episode_id": self.episode.id,
            "metadata": {"quality": "1080p"},
        }

        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data["success"])
        self.assertIn("event_id", response.data)

        # Verify event was created
        event = AnalyticsEvent.objects.get(id=response.data["event_id"])
        self.assertEqual(event.event_type, "episode_view")
        self.assertEqual(event.user, self.user)
        self.assertEqual(event.episode, self.episode)

    def test_log_event_missing_event_type(self):
        """Test logging event without required event_type fails"""
        url = "/api/analytics/events/"
        data = {
            "user_id": self.user.id,
            "session_id": "test-session",
        }

        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("event_type", response.data.get("error", ""))

    def test_log_event_anonymous(self):
        """Test logging event without authentication (anonymous)"""
        url = "/api/analytics/events/"
        data = {
            "event_type": "screen_view",
            "session_id": "anon-session-123",
            "metadata": {"screen_name": "home"},
        }

        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        # Verify anonymous event was created
        event = AnalyticsEvent.objects.get(id=response.data["event_id"])
        self.assertIsNone(event.user)

    def test_log_batch_events(self):
        """Test logging multiple events in a batch"""
        url = "/api/analytics/events/"
        data = {
            "events": [
                {
                    "event_type": "app_open",
                    "session_id": "batch-session",
                    "user_id": self.user.id,
                },
                {
                    "event_type": "screen_view",
                    "session_id": "batch-session",
                    "user_id": self.user.id,
                    "metadata": {"screen_name": "home"},
                },
                {
                    "event_type": "episode_view",
                    "session_id": "batch-session",
                    "user_id": self.user.id,
                    "episode_id": self.episode.id,
                },
            ]
        }

        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["processed"], 3)
        self.assertEqual(response.data["failed"], 0)

    def test_log_batch_events_partial_failure(self):
        """Test batch logging with some invalid events"""
        url = "/api/analytics/events/"
        data = {
            "events": [
                {
                    "event_type": "app_open",
                    "session_id": "batch-session",
                },
                {
                    # Missing event_type - should fail
                    "session_id": "batch-session",
                },
                {
                    "event_type": "screen_view",
                    "session_id": "batch-session",
                },
            ]
        }

        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["processed"], 2)
        self.assertEqual(response.data["failed"], 1)

    def test_log_event_with_show_context(self):
        """Test logging event with show context"""
        url = "/api/analytics/events/"
        data = {
            "event_type": "show_viewed",
            "session_id": "test-session",
            "show_id": self.show.id,
        }

        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        event = AnalyticsEvent.objects.get(id=response.data["event_id"])
        self.assertEqual(event.show, self.show)


class DashboardMetricsAPITestCase(APITestCase):
    """Test dashboard metrics endpoint"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user = CustomUser.objects.create_user(
            username="testuser",
            email="test@example.com",
            password="testpass123",
        )
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)
        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
        )

    def test_get_dashboard_metrics(self):
        """Test retrieving dashboard metrics"""
        # Create some analytics events
        for i in range(5):
            AnalyticsEvent.objects.create(
                event_type="episode_view",
                user=self.user,
                session_id=f"session-{i}",
                episode=self.episode,
            )

        url = "/api/analytics/dashboard/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertIn("metrics", response.data)

    def test_dashboard_metrics_with_days_param(self):
        """Test dashboard metrics with custom days parameter"""
        url = "/api/analytics/dashboard/?days=7"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])


class RealtimeStatsAPITestCase(APITestCase):
    """Test real-time statistics endpoint"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user = CustomUser.objects.create_user(
            username="testuser",
            email="test@example.com",
        )
        self.genre = Genre.objects.create(name="Comedy")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)
        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
        )

    def test_get_realtime_stats(self):
        """Test retrieving real-time statistics"""
        # Create recent events
        for i in range(3):
            AnalyticsEvent.objects.create(
                event_type="episode_view",
                user=self.user,
                session_id=f"realtime-{i}",
                episode=self.episode,
                timestamp=timezone.now(),
            )

        url = "/api/analytics/realtime/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertIn("data", response.data)
        self.assertIn("views_today", response.data["data"])
        self.assertIn("active_users", response.data["data"])
        self.assertIn("completion_rate", response.data["data"])

    def test_realtime_stats_recent_events(self):
        """Test that realtime stats include recent events"""
        # Create a recent event
        AnalyticsEvent.objects.create(
            event_type="episode_view",
            user=self.user,
            session_id="recent-session",
            episode=self.episode,
            timestamp=timezone.now(),
        )

        url = "/api/analytics/realtime/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("recent_events", response.data["data"])


class TopContentAPITestCase(APITestCase):
    """Test top content endpoint"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user = CustomUser.objects.create_user(
            username="testuser",
            email="test@example.com",
        )
        self.genre = Genre.objects.create(name="Action")
        self.show = Show.objects.create(title="Popular Show", genre=self.genre)
        self.episode1 = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
        )
        self.episode2 = Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
        )

    def test_get_top_episodes(self):
        """Test retrieving top episodes by views"""
        # Create more views for episode1
        for i in range(10):
            AnalyticsEvent.objects.create(
                event_type="episode_view",
                user=self.user,
                session_id=f"ep1-view-{i}",
                episode=self.episode1,
                show=self.show,
                timestamp=timezone.now(),
            )

        # Create fewer views for episode2
        for i in range(3):
            AnalyticsEvent.objects.create(
                event_type="episode_view",
                user=self.user,
                session_id=f"ep2-view-{i}",
                episode=self.episode2,
                show=self.show,
                timestamp=timezone.now(),
            )

        url = "/api/analytics/top-content/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertIn("top_episodes", response.data["data"])
        self.assertIn("top_shows", response.data["data"])

        # Episode1 should be first (more views)
        top_episodes = response.data["data"]["top_episodes"]
        if len(top_episodes) > 0:
            self.assertEqual(top_episodes[0]["episode__id"], self.episode1.id)

    def test_get_top_shows(self):
        """Test retrieving top shows by views"""
        # Create show view events
        for i in range(5):
            AnalyticsEvent.objects.create(
                event_type="show_viewed",
                user=self.user,
                session_id=f"show-view-{i}",
                show=self.show,
                timestamp=timezone.now(),
            )

        url = "/api/analytics/top-content/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        top_shows = response.data["data"]["top_shows"]
        self.assertGreater(len(top_shows), 0)

    def test_top_content_with_days_param(self):
        """Test top content with custom days parameter"""
        url = "/api/analytics/top-content/?days=14"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["data"]["period_days"], 14)


class QualityChoiceAnalyticsAPITestCase(APITestCase):
    """Test quality choice analytics endpoint"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user = CustomUser.objects.create_user(
            username="testuser",
            email="test@example.com",
        )
        self.genre = Genre.objects.create(name="Action")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)
        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            is_active=True,
        )

    def test_record_quality_choice(self):
        """Test recording video quality choice"""
        url = "/api/analytics/video/quality-choice/"
        data = {
            "episode_id": self.episode.id,
            "quality_chosen": "720p",
            "bandwidth_hint": 5.0,
        }

        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])

    def test_record_quality_choice_missing_fields(self):
        """Test quality choice with missing required fields"""
        url = "/api/analytics/video/quality-choice/"
        data = {
            "episode_id": self.episode.id,
            # Missing quality_chosen
        }

        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_record_quality_choice_invalid_episode(self):
        """Test quality choice with non-existent episode"""
        url = "/api/analytics/video/quality-choice/"
        data = {
            "episode_id": 99999,
            "quality_chosen": "1080p",
        }

        response = self.client.post(url, data, format="json")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
