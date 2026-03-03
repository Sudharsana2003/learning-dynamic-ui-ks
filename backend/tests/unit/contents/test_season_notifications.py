"""
Unit tests for new season release notifications.
Tests the signal that triggers when a Season's is_active changes from False to True.
"""

from unittest.mock import patch

from django.test import TestCase, override_settings

from contents.models import Season, Show
from user_management.models import CustomUser
from user_progress.models import SavedShow


class SeasonNotificationSignalTest(TestCase):
    """Test Season activation notification signals"""

    def setUp(self):
        """Set up test data"""
        # Create test show
        self.show = Show.objects.create(
            title="Test Show", is_active=True, is_coming_soon=False
        )

        # Create test users
        self.user1 = CustomUser.objects.create_user(
            phone_number="+1234567890", username="user1"
        )
        self.user2 = CustomUser.objects.create_user(
            phone_number="+1234567891", username="user2"
        )

        # Users follow the show
        SavedShow.objects.create(user=self.user1, show=self.show)
        SavedShow.objects.create(user=self.user2, show=self.show)

    @override_settings(
        CACHES={"default": {"BACKEND": "django.core.cache.backends.dummy.DummyCache"}}
    )
    @patch("core.feature_flags.is_feature_enabled")
    @patch("notification.services.NotificationService.notify_new_season_released")
    def test_season_activation_triggers_notification(self, mock_notify, mock_feature):
        """Test that activating an inactive season triggers notification"""
        # Enable feature flag
        mock_feature.return_value = True
        mock_notify.return_value = {"success": True, "target_users": 2}

        # Create inactive season
        season = Season.objects.create(
            show=self.show, number=2, title="Season 2", is_active=False
        )

        # Activate the season (should trigger notification)
        season.is_active = True
        season.save()

        # Verify notification was called
        mock_notify.assert_called_once_with(
            show_id=self.show.id,
            show_title=self.show.title,
            season_number=2,
            season_title="Season 2",
        )

    @override_settings(
        CACHES={"default": {"BACKEND": "django.core.cache.backends.dummy.DummyCache"}}
    )
    @patch("core.feature_flags.is_feature_enabled")
    @patch("notification.services.NotificationService.notify_new_season_released")
    def test_season_creation_does_not_trigger_notification(
        self, mock_notify, mock_feature
    ):
        """Test that creating a new season does NOT trigger notification"""
        mock_feature.return_value = True

        # Create new season (should NOT trigger notification)
        Season.objects.create(
            show=self.show, number=2, title="Season 2", is_active=True
        )

        # Verify notification was NOT called
        mock_notify.assert_not_called()

    @override_settings(
        CACHES={"default": {"BACKEND": "django.core.cache.backends.dummy.DummyCache"}}
    )
    @patch("core.feature_flags.is_feature_enabled")
    @patch("notification.services.NotificationService.notify_new_season_released")
    def test_season_deactivation_does_not_trigger_notification(
        self, mock_notify, mock_feature
    ):
        """Test that deactivating a season does NOT trigger notification"""
        mock_feature.return_value = True

        # Create active season
        season = Season.objects.create(
            show=self.show, number=2, title="Season 2", is_active=True
        )

        # Deactivate the season (should NOT trigger notification)
        season.is_active = False
        season.save()

        # Verify notification was NOT called
        mock_notify.assert_not_called()

    @override_settings(
        CACHES={"default": {"BACKEND": "django.core.cache.backends.dummy.DummyCache"}}
    )
    @patch("core.feature_flags.is_feature_enabled")
    @patch("notification.services.NotificationService.notify_new_season_released")
    def test_feature_flag_disabled_prevents_notification(
        self, mock_notify, mock_feature
    ):
        """Test that disabling feature flag prevents notification"""
        # Disable feature flag
        mock_feature.return_value = False

        # Create inactive season
        season = Season.objects.create(
            show=self.show, number=2, title="Season 2", is_active=False
        )

        # Activate the season (should NOT trigger notification due to flag)
        season.is_active = True
        season.save()

        # Verify notification was NOT called
        mock_notify.assert_not_called()

    @override_settings(
        CACHES={"default": {"BACKEND": "django.core.cache.backends.dummy.DummyCache"}}
    )
    @patch("core.feature_flags.is_feature_enabled")
    @patch("notification.services.NotificationService.notify_new_season_released")
    def test_updating_other_fields_does_not_trigger_notification(
        self, mock_notify, mock_feature
    ):
        """Test that updating other fields doesn't trigger notification"""
        mock_feature.return_value = True

        # Create active season
        season = Season.objects.create(
            show=self.show, number=2, title="Season 2", is_active=True
        )

        # Update title (should NOT trigger notification)
        season.title = "Season 2 Updated"
        season.save()

        # Verify notification was NOT called
        mock_notify.assert_not_called()
