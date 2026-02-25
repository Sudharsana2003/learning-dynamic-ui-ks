"""
Unit tests for analytics models and services

Tests cover:
- AnalyticsEvent model creation and validation
- ViewMetrics model and update_metrics() method
- UserEngagementMetrics model and calculate_engagement_score()
- RetentionCohort model
"""

from datetime import timedelta
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone

from analytics.models import (
    AnalyticsEvent,
    RetentionCohort,
    UserEngagementMetrics,
    ViewMetrics,
)
from contents.models import Episode, Genre, Show
from user_management.models import CustomUser


class AnalyticsEventModelTestCase(TestCase):
    """Test AnalyticsEvent model functionality"""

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
            coin_cost=50,
        )

    def test_create_episode_view_event(self):
        """Test creating an episode view analytics event"""
        event = AnalyticsEvent.objects.create(
            event_type="episode_view",
            user=self.user,
            session_id="test-session-123",
            episode=self.episode,
            show=self.show,
        )

        self.assertEqual(event.event_type, "episode_view")
        self.assertEqual(event.user, self.user)
        self.assertEqual(event.episode, self.episode)
        self.assertEqual(event.session_id, "test-session-123")
        self.assertIsNotNone(event.timestamp)

    def test_create_episode_complete_event(self):
        """Test creating an episode complete event"""
        event = AnalyticsEvent.objects.create(
            event_type="episode_complete",
            user=self.user,
            session_id="test-session-456",
            episode=self.episode,
            metadata={"completion_time": 1800, "watch_percentage": 100},
        )

        self.assertEqual(event.event_type, "episode_complete")
        self.assertEqual(event.metadata["completion_time"], 1800)
        self.assertEqual(event.metadata["watch_percentage"], 100)

    def test_create_user_login_event(self):
        """Test creating a user login event"""
        event = AnalyticsEvent.objects.create(
            event_type="user_login",
            user=self.user,
            session_id="login-session",
            device_type="mobile",
            user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 14_0)",
        )

        self.assertEqual(event.event_type, "user_login")
        self.assertEqual(event.device_type, "mobile")
        self.assertIn("iPhone", event.user_agent)

    def test_create_coin_purchase_event(self):
        """Test creating a coin purchase event"""
        event = AnalyticsEvent.objects.create(
            event_type="coin_purchase",
            user=self.user,
            session_id="purchase-session",
            metadata={
                "package_id": "coins_100",
                "amount": 100,
                "price_usd": 0.99,
            },
        )

        self.assertEqual(event.event_type, "coin_purchase")
        self.assertEqual(event.metadata["package_id"], "coins_100")
        self.assertEqual(event.metadata["amount"], 100)

    def test_event_with_metadata_json(self):
        """Test event with complex JSON metadata"""
        metadata = {
            "quality": "1080p",
            "bandwidth_mbps": 15.5,
            "device_info": {
                "model": "iPhone 12",
                "os_version": "14.5",
            },
            "tags": ["premium", "mobile"],
        }

        event = AnalyticsEvent.objects.create(
            event_type="episode_view",
            user=self.user,
            session_id="test-session",
            episode=self.episode,
            metadata=metadata,
        )

        self.assertEqual(event.metadata["quality"], "1080p")
        self.assertEqual(event.metadata["device_info"]["model"], "iPhone 12")
        self.assertIn("premium", event.metadata["tags"])

    def test_event_timestamp_auto_set(self):
        """Test that timestamp is automatically set to current time"""
        before_create = timezone.now()
        event = AnalyticsEvent.objects.create(
            event_type="app_open",
            user=self.user,
            session_id="test-session",
        )
        after_create = timezone.now()

        self.assertGreaterEqual(event.timestamp, before_create)
        self.assertLessEqual(event.timestamp, after_create)

    def test_anonymous_event(self):
        """Test creating an event without a user (anonymous)"""
        event = AnalyticsEvent.objects.create(
            event_type="screen_view",
            user=None,  # Anonymous
            session_id="anon-session-123",
            metadata={"screen_name": "home"},
        )

        self.assertIsNone(event.user)
        self.assertEqual(event.session_id, "anon-session-123")

    def test_event_str_representation(self):
        """Test event string representation"""
        event = AnalyticsEvent.objects.create(
            event_type="episode_view",
            user=self.user,
            session_id="test-session",
            episode=self.episode,
        )

        str_repr = str(event)
        self.assertIn(self.user.username, str_repr)
        self.assertIn(self.episode.title, str_repr)

    def test_event_str_representation_anonymous(self):
        """Test event string representation for anonymous user"""
        event = AnalyticsEvent.objects.create(
            event_type="app_open",
            user=None,
            session_id="anon-session",
        )

        str_repr = str(event)
        self.assertIn("Anonymous", str_repr)


class ViewMetricsModelTestCase(TestCase):
    """Test ViewMetrics model and update_metrics() method"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user1 = CustomUser.objects.create_user(
            username="user1", email="user1@example.com"
        )
        self.user2 = CustomUser.objects.create_user(
            username="user2", email="user2@example.com"
        )
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)
        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
        )

    def test_create_view_metrics_for_episode(self):
        """Test creating view metrics for an episode"""
        metrics = ViewMetrics.objects.create(
            episode=self.episode,
            total_views=100,
            unique_views=80,
            completion_rate=65.5,
        )

        self.assertEqual(metrics.episode, self.episode)
        self.assertEqual(metrics.total_views, 100)
        self.assertEqual(metrics.unique_views, 80)
        self.assertEqual(metrics.completion_rate, 65.5)

    def test_create_view_metrics_for_show(self):
        """Test creating view metrics for a show"""
        metrics = ViewMetrics.objects.create(
            show=self.show,
            total_views=500,
            unique_views=300,
        )

        self.assertEqual(metrics.show, self.show)
        self.assertEqual(metrics.total_views, 500)

    def test_update_metrics_from_events(self):
        """Test update_metrics() recalculates from analytics events"""
        # Create some analytics events
        for i in range(5):
            AnalyticsEvent.objects.create(
                event_type="episode_view",
                user=self.user1 if i < 3 else self.user2,
                session_id=f"session-{i}",
                episode=self.episode,
            )

        # Create completion events
        AnalyticsEvent.objects.create(
            event_type="episode_complete",
            user=self.user1,
            session_id="complete-1",
            episode=self.episode,
        )
        AnalyticsEvent.objects.create(
            event_type="episode_complete",
            user=self.user2,
            session_id="complete-2",
            episode=self.episode,
        )

        # Create metrics and update
        metrics = ViewMetrics.objects.create(episode=self.episode)
        metrics.update_metrics()

        self.assertEqual(metrics.total_views, 5)
        self.assertEqual(metrics.unique_views, 2)  # 2 distinct users
        self.assertEqual(metrics.completion_rate, 40.0)  # 2/5 * 100

    def test_views_today_calculation(self):
        """Test views_today is calculated correctly"""
        # Pin to midday to avoid midnight boundary issues in CI
        today = timezone.now().replace(hour=12, minute=0, second=0, microsecond=0)
        for i in range(3):
            AnalyticsEvent.objects.create(
                event_type="episode_view",
                user=self.user1,
                session_id=f"today-{i}",
                episode=self.episode,
                timestamp=today,
            )

        # Create event yesterday (should not be counted)
        yesterday = today - timedelta(days=1)
        AnalyticsEvent.objects.create(
            event_type="episode_view",
            user=self.user1,
            session_id="yesterday",
            episode=self.episode,
            timestamp=yesterday,
        )

        metrics = ViewMetrics.objects.create(episode=self.episode)
        metrics.update_metrics()

        self.assertEqual(metrics.views_today, 3)
        self.assertEqual(metrics.total_views, 4)

    def test_bounce_rate_default(self):
        """Test bounce rate has default value"""
        metrics = ViewMetrics.objects.create(episode=self.episode)
        self.assertEqual(metrics.bounce_rate, 0.0)

    def test_metrics_str_representation(self):
        """Test metrics string representation"""
        metrics = ViewMetrics.objects.create(
            episode=self.episode,
            total_views=100,
        )

        str_repr = str(metrics)
        self.assertIn("100 views", str_repr)


class UserEngagementMetricsTestCase(TestCase):
    """Test UserEngagementMetrics model and calculate_engagement_score()"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user = CustomUser.objects.create_user(
            username="engageduser",
            email="engaged@example.com",
        )
        self.genre = Genre.objects.create(name="Comedy")
        self.show = Show.objects.create(title="Funny Show", genre=self.genre)
        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
        )

    def test_create_engagement_metrics(self):
        """Test creating user engagement metrics"""
        metrics = UserEngagementMetrics.objects.create(
            user=self.user,
            total_sessions=50,
            total_watch_time=36000,  # 10 hours
            episodes_watched=20,
            episodes_completed=15,
        )

        self.assertEqual(metrics.user, self.user)
        self.assertEqual(metrics.total_sessions, 50)
        self.assertEqual(metrics.episodes_watched, 20)

    def test_calculate_engagement_score_high_activity(self):
        """Test engagement score calculation for highly active user"""
        metrics = UserEngagementMetrics.objects.create(
            user=self.user,
            days_since_registration=30,
            days_active=25,  # Very active
            episodes_watched=50,
            episodes_completed=45,  # High completion rate
            total_sessions=60,  # Frequent sessions
            last_active_date=timezone.now().date(),  # Active today
        )

        score = metrics.calculate_engagement_score()

        # Should have high score (close to 100)
        self.assertGreater(score, 70)
        self.assertLessEqual(score, 100)

    def test_calculate_engagement_score_low_activity(self):
        """Test engagement score calculation for inactive user"""
        metrics = UserEngagementMetrics.objects.create(
            user=self.user,
            days_since_registration=100,
            days_active=5,  # Low activity ratio
            episodes_watched=10,
            episodes_completed=2,  # Low completion rate
            total_sessions=5,  # Few sessions
            last_active_date=timezone.now().date() - timedelta(days=30),  # Inactive
        )

        score = metrics.calculate_engagement_score()

        # Should have low score
        self.assertLess(score, 30)

    def test_update_metrics_from_events(self):
        """Test update_metrics() recalculates from user's analytics events"""
        # Create app_open events for sessions
        for i in range(5):
            AnalyticsEvent.objects.create(
                event_type="app_open",
                user=self.user,
                session_id=f"session-{i}",
            )

        # Create episode view events
        for i in range(3):
            ep = Episode.objects.create(
                show=self.show,
                title=f"Episode {i+2}",
                episode_number=i + 2,
            )
            AnalyticsEvent.objects.create(
                event_type="episode_view",
                user=self.user,
                session_id=f"view-{i}",
                episode=ep,
            )

        # Create completion event
        AnalyticsEvent.objects.create(
            event_type="episode_complete",
            user=self.user,
            session_id="complete-1",
            episode=self.episode,
        )

        metrics = UserEngagementMetrics.objects.create(user=self.user)
        metrics.update_metrics()

        self.assertEqual(metrics.total_sessions, 5)
        self.assertEqual(metrics.episodes_watched, 3)
        self.assertEqual(metrics.episodes_completed, 1)

    def test_preferred_watch_time_choices(self):
        """Test preferred watch time field accepts valid choices"""
        for time_choice in ["morning", "afternoon", "evening", "night"]:
            metrics = UserEngagementMetrics.objects.create(
                user=CustomUser.objects.create_user(
                    username=f"user_{time_choice}",
                    email=f"{time_choice}@example.com",
                ),
                preferred_watch_time=time_choice,
            )
            self.assertEqual(metrics.preferred_watch_time, time_choice)

    def test_engagement_score_bounds(self):
        """Test engagement score stays within 0-100 bounds"""
        # Test with extreme high values
        metrics = UserEngagementMetrics.objects.create(
            user=self.user,
            days_since_registration=1,
            days_active=100,  # More than days registered (edge case)
            episodes_watched=100,
            episodes_completed=200,  # More completed than watched (edge case)
            total_sessions=1000,
            last_active_date=timezone.now().date(),
        )

        score = metrics.calculate_engagement_score()
        self.assertLessEqual(score, 100)
        self.assertGreaterEqual(score, 0)


class RetentionCohortTestCase(TestCase):
    """Test RetentionCohort model"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        # Create users for cohort
        self.cohort_month = timezone.now().date().replace(day=1)

    def test_create_retention_cohort(self):
        """Test creating a retention cohort"""
        cohort = RetentionCohort.objects.create(
            cohort_month=self.cohort_month,
            cohort_size=100,
            retention_data={
                1: 85.0,
                7: 60.0,
                30: 35.0,
            },
        )

        self.assertEqual(cohort.cohort_size, 100)
        self.assertEqual(cohort.retention_data[1], 85.0)
        self.assertEqual(cohort.retention_data[7], 60.0)

    def test_cohort_str_representation(self):
        """Test cohort string representation"""
        cohort = RetentionCohort.objects.create(
            cohort_month=self.cohort_month,
            cohort_size=50,
        )

        str_repr = str(cohort)
        self.assertIn("50 users", str_repr)

    def test_calculate_retention_with_users(self):
        """Test calculate_retention() with actual users"""
        # Create users who registered this month
        for i in range(5):
            user = CustomUser.objects.create_user(
                username=f"cohort_user_{i}",
                email=f"cohort{i}@example.com",
            )
            # Set date_joined to cohort month
            user.date_joined = timezone.now().replace(
                year=self.cohort_month.year,
                month=self.cohort_month.month,
                day=15,
            )
            user.save()

            # Create activity event for some users
            if i < 3:  # 3 users are active
                AnalyticsEvent.objects.create(
                    event_type="app_open",
                    user=user,
                    session_id=f"cohort-session-{i}",
                    timestamp=timezone.now(),
                )

        cohort = RetentionCohort.objects.create(
            cohort_month=self.cohort_month,
            cohort_size=0,
        )
        cohort.calculate_retention()

        self.assertEqual(cohort.cohort_size, 5)

    def test_retention_data_json_structure(self):
        """Test retention data JSON field stores period data correctly"""
        retention = {
            1: 90.0,
            3: 80.0,
            7: 70.0,
            14: 55.0,
            30: 40.0,
            60: 25.0,
            90: 15.0,
            180: 8.0,
        }

        cohort = RetentionCohort.objects.create(
            cohort_month=self.cohort_month,
            cohort_size=200,
            retention_data=retention,
        )

        # Reload from database
        cohort.refresh_from_db()

        # JSON keys become strings when retrieved
        self.assertIn("1", cohort.retention_data)
        self.assertEqual(cohort.retention_data["30"], 40.0)
