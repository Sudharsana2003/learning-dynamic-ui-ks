"""
Tests for automatic notifications when reserved shows are released.
"""

from unittest.mock import patch

from django.test import TestCase

from contents.models import Episode, Show
from user_management.models import CustomUser
from user_progress.models import Reservation


class ShowReleaseNotificationTest(TestCase):
    """Test automatic notifications for reserved show releases"""

    def setUp(self):
        """Set up test data"""
        # Create test users
        self.user1 = CustomUser.objects.create_user(
            username="testuser1",
            email="test1@example.com",
            password="testpass123",
            notifications_enabled=True,
        )
        self.user2 = CustomUser.objects.create_user(
            username="testuser2",
            email="test2@example.com",
            password="testpass123",
            notifications_enabled=True,
        )

        # Create a "coming soon" show
        self.show = Show.objects.create(
            title="Test Show", is_coming_soon=True, is_active=True
        )

        # Create reservations
        Reservation.objects.create(user=self.user1, show=self.show)
        Reservation.objects.create(user=self.user2, show=self.show)

    @patch("core.feature_flags.is_feature_enabled")
    @patch("notification.services.NotificationService.notify_reserved_show_released")
    def test_notification_sent_when_show_released(self, mock_notify, mock_feature_flag):
        """Test that notification is queued when is_coming_soon changes from True to False"""
        # Enable feature flag
        mock_feature_flag.return_value = True

        # Configure mock
        mock_notify.return_value = {
            "success": True,
            "status": "queued",
            "target_users": 2,
            "batches": 1,
        }

        # Change show status from coming soon to released
        self.show.is_coming_soon = False
        self.show.save()

        # Verify feature flag was checked
        mock_feature_flag.assert_called_once_with(
            "enable_auto_reserved_show_notifications"
        )

        # Verify notification service was called
        mock_notify.assert_called_once_with(
            show_id=self.show.id, show_title=self.show.title
        )

    @patch("notification.services.NotificationService.notify_reserved_show_released")
    def test_no_notification_when_show_stays_coming_soon(self, mock_notify):
        """Test that no notification is sent when show remains coming soon"""
        # Update show but keep is_coming_soon True
        self.show.title = "Updated Title"
        self.show.save()

        # Verify notification service was NOT called
        mock_notify.assert_not_called()

    @patch("notification.services.NotificationService.notify_reserved_show_released")
    def test_no_notification_when_show_already_released(self, mock_notify):
        """Test that no notification is sent when updating an already released show"""
        # First release the show
        self.show.is_coming_soon = False
        self.show.save()

        # Reset mock
        mock_notify.reset_mock()

        # Update show again while it's already released
        self.show.title = "Updated Title"
        self.show.save()

        # Verify notification service was NOT called again
        mock_notify.assert_not_called()

    @patch("notification.services.NotificationService.notify_reserved_show_released")
    def test_no_notification_for_new_show(self, mock_notify):
        """Test that no notification is sent when creating a new show"""
        # Create a new show (not an update)
        Show.objects.create(title="New Show", is_coming_soon=False, is_active=True)

        # Verify notification service was NOT called
        mock_notify.assert_not_called()

    @patch("core.feature_flags.is_feature_enabled")
    @patch("notification.services.NotificationService.notify_reserved_show_released")
    def test_no_notification_when_feature_flag_disabled(
        self, mock_notify, mock_feature_flag
    ):
        """Test that no notification is sent when feature flag is disabled"""
        # Disable feature flag
        mock_feature_flag.return_value = False

        # Change show status from coming soon to released
        self.show.is_coming_soon = False
        self.show.save()

        # Verify feature flag was checked
        mock_feature_flag.assert_called_once_with(
            "enable_auto_reserved_show_notifications"
        )

        # Verify notification service was NOT called
        mock_notify.assert_not_called()


class NotificationServiceTest(TestCase):
    """Test the NotificationService for reserved shows"""

    def setUp(self):
        """Set up test data"""
        # Create test users
        self.user1 = CustomUser.objects.create_user(
            username="testuser1",
            email="test1@example.com",
            password="testpass123",
            notifications_enabled=True,
        )
        self.user2 = CustomUser.objects.create_user(
            username="testuser2",
            email="test2@example.com",
            password="testpass123",
            notifications_enabled=True,
        )

        # Create a show
        self.show = Show.objects.create(
            title="Test Show", is_coming_soon=True, is_active=True
        )

        # Create episode 1
        self.episode_1 = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            is_active=True,
            coin_cost=0,
        )

        # Create reservations
        Reservation.objects.create(user=self.user1, show=self.show)
        Reservation.objects.create(user=self.user2, show=self.show)

    def test_get_users_with_reservations(self):
        """Test getting list of users who reserved a show"""
        from notification.services import NotificationService

        user_ids = NotificationService.get_users_with_reservations(self.show.id)

        self.assertEqual(len(user_ids), 2)
        self.assertIn(self.user1.id, user_ids)
        self.assertIn(self.user2.id, user_ids)

    def test_get_reservation_count(self):
        """Test getting count of reservations for a show"""
        from notification.services import NotificationService

        count = NotificationService.get_reservation_count(self.show.id)
        self.assertEqual(count, 2)

    @patch("notification.services.queue_notification_batch")
    def test_notify_reserved_show_released_queued(self, mock_queue_batch):
        """Test queueing notifications to reserved users via Azure Queue"""
        from notification.services import NotificationService

        # Configure mock to simulate successful queueing
        mock_queue_batch.return_value = {
            "success": True,
            "status": "queued",
            "target_users": 2,
            "batches": 1,
            "message": "Notifications queued in 1 batches",
        }

        # Send notifications
        result = NotificationService.notify_reserved_show_released(
            show_id=self.show.id, show_title=self.show.title
        )

        # Verify the result shows queued status
        self.assertTrue(result["success"])
        self.assertEqual(result["status"], "queued")
        self.assertEqual(result["target_users"], 2)
        self.assertEqual(result["batches"], 1)

        # Verify queue_notification_batch was called correctly
        mock_queue_batch.assert_called_once()
        call_kwargs = mock_queue_batch.call_args.kwargs

        # Verify the arguments
        self.assertEqual(len(call_kwargs["user_ids"]), 2)
        self.assertIn(self.user1.id, call_kwargs["user_ids"])
        self.assertIn(self.user2.id, call_kwargs["user_ids"])
        self.assertIn("Available", call_kwargs["title"])
        self.assertIn(self.show.title, call_kwargs["body"])
        self.assertEqual(call_kwargs["notification_type"], "expo")

        # Check data payload
        self.assertEqual(call_kwargs["data"]["show_id"], str(self.show.id))
        self.assertEqual(
            call_kwargs["data"]["deeplink_path"], f"video/{self.episode_1.id}"
        )
        self.assertEqual(call_kwargs["data"]["episode_id"], str(self.episode_1.id))

    @patch("notification.services.queue_notification_batch")
    @patch("notification.services.ExpoPushService.send_to_users")
    def test_notify_reserved_show_released_fallback_sync(
        self, mock_send, mock_queue_batch
    ):
        """Test fallback to synchronous sending when Azure Queue fails"""
        from notification.services import NotificationService

        # Configure mock to simulate queue failure
        mock_queue_batch.side_effect = ValueError(
            "AZURE_STORAGE_CONNECTION_STRING not configured"
        )

        # Configure sync send mock
        mock_send.return_value = {
            "success": True,
            "sent_count": 2,
            "target_users": 2,
        }

        # Send notifications (should fallback to synchronous)
        result = NotificationService.notify_reserved_show_released(
            show_id=self.show.id, show_title=self.show.title
        )

        # Verify fallback to synchronous sending
        self.assertTrue(result["success"])
        self.assertEqual(result["status"], "sent_synchronously")
        self.assertEqual(result["sent_count"], 2)

        # Verify queue was attempted first
        mock_queue_batch.assert_called_once()

        # Verify ExpoPushService was called as fallback
        mock_send.assert_called_once()
        call_args = mock_send.call_args

        # Check that user_ids were passed
        self.assertEqual(len(call_args.kwargs["user_ids"]), 2)
        self.assertIn(self.user1.id, call_args.kwargs["user_ids"])
        self.assertIn(self.user2.id, call_args.kwargs["user_ids"])

        # Check notification content
        self.assertIn("Available", call_args.kwargs["title"])
        self.assertIn(self.show.title, call_args.kwargs["body"])
        self.assertEqual(call_args.kwargs["data"]["show_id"], str(self.show.id))

    def test_notify_when_no_reservations(self):
        """Test notification handling when show has no reservations"""
        from notification.services import NotificationService

        # Create a show with no reservations
        show_no_reservations = Show.objects.create(
            title="Show Without Reservations", is_coming_soon=True, is_active=True
        )

        # Send notifications
        result = NotificationService.notify_reserved_show_released(
            show_id=show_no_reservations.id, show_title=show_no_reservations.title
        )

        # Verify no notifications were sent
        self.assertTrue(result["success"])
        self.assertEqual(result["status"], "no_users")
        self.assertEqual(result["target_users"], 0)

    @patch("notification.services.queue_notification_batch")
    def test_notify_without_episode_1(self, mock_queue_batch):
        """Test notification handling when show has no episode 1"""
        from notification.services import NotificationService

        # Configure mock
        mock_queue_batch.return_value = {
            "success": True,
            "status": "queued",
            "target_users": 2,
            "batches": 1,
            "message": "Notifications queued in 1 batches",
        }

        # Create a show without episode 1
        show_no_episode = Show.objects.create(
            title="Show Without Episode 1", is_coming_soon=True, is_active=True
        )

        # Create reservations
        Reservation.objects.create(user=self.user1, show=show_no_episode)
        Reservation.objects.create(user=self.user2, show=show_no_episode)

        # Send notifications
        result = NotificationService.notify_reserved_show_released(
            show_id=show_no_episode.id, show_title=show_no_episode.title
        )

        # Verify notifications were queued (should not fail even without episode 1)
        self.assertTrue(result["success"])
        self.assertEqual(result["status"], "queued")

        # Verify queue_notification_batch was called
        mock_queue_batch.assert_called_once()
        call_kwargs = mock_queue_batch.call_args.kwargs

        # Verify deeplink fields are NOT present when episode 1 doesn't exist
        self.assertNotIn("deeplink_path", call_kwargs["data"])
        self.assertNotIn("episode_id", call_kwargs["data"])
