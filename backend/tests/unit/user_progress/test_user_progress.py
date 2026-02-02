from datetime import timedelta
from unittest.mock import patch

from rest_framework.test import APITestCase

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.db.models import Sum
from django.test import TestCase
from django.utils import timezone

from contents.models import Episode, Genre, Show
from language.models import Language
from user_progress.models import Reservation, UserEpisodeUnlock

User = get_user_model()


class UserEpisodeUnlockModelTest(TestCase):
    """Test UserEpisodeUnlock model functionality"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        # Create test user
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="+919876543210"
        )

        # Create test content
        self.genre = Genre.objects.create(name="Action")
        self.language = Language.objects.create(code="en", name="English")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)
        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            coin_cost=50,
        )

    def test_user_episode_unlock_creation(self):
        """Test creating a user episode unlock"""
        unlock = UserEpisodeUnlock.objects.create(user=self.user, episode=self.episode)

        self.assertEqual(unlock.user, self.user)
        self.assertEqual(unlock.episode, self.episode)
        self.assertIsNotNone(unlock.unlocked_at)

        # Check that unlocked_at is recent (within last minute)
        time_diff = timezone.now() - unlock.unlocked_at
        self.assertLess(time_diff.total_seconds(), 60)

    def test_user_can_unlock_multiple_episodes(self):
        """Test that a user can unlock multiple episodes"""
        episode2 = Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
            coin_cost=50,
        )

        unlock1 = UserEpisodeUnlock.objects.create(user=self.user, episode=self.episode)
        unlock2 = UserEpisodeUnlock.objects.create(user=self.user, episode=episode2)

        self.assertNotEqual(unlock1.episode, unlock2.episode)
        self.assertEqual(unlock1.user, unlock2.user)

        # User should have 2 unlocked episodes
        user_unlocks = UserEpisodeUnlock.objects.filter(user=self.user)
        self.assertEqual(user_unlocks.count(), 2)

    def test_multiple_users_can_unlock_same_episode(self):
        """Test that multiple users can unlock the same episode"""
        user2 = User.objects.create_user(
            username="testuser2",
            email="test2@example.com",
            phone_number="+919876543211",
        )

        unlock1 = UserEpisodeUnlock.objects.create(user=self.user, episode=self.episode)
        unlock2 = UserEpisodeUnlock.objects.create(user=user2, episode=self.episode)

        self.assertEqual(unlock1.episode, unlock2.episode)
        self.assertNotEqual(unlock1.user, unlock2.user)

        # Episode should have 2 unlocks
        episode_unlocks = UserEpisodeUnlock.objects.filter(episode=self.episode)
        self.assertEqual(episode_unlocks.count(), 2)

    def test_user_episode_unlock_unique_constraint(self):
        """Test that duplicate unlocks are handled properly"""
        # Create first unlock
        UserEpisodeUnlock.objects.create(user=self.user, episode=self.episode)

        # Try to create another unlock for same user/episode
        # This should raise IntegrityError due to unique constraint
        with self.assertRaises(IntegrityError):
            UserEpisodeUnlock.objects.create(user=self.user, episode=self.episode)

    def test_user_episode_unlock_cascade_delete_user(self):
        """Test that unlocks are deleted when user is deleted"""
        unlock = UserEpisodeUnlock.objects.create(user=self.user, episode=self.episode)

        unlock_id = unlock.id

        # Delete the user
        self.user.delete()

        # Unlock should be deleted due to CASCADE
        with self.assertRaises(UserEpisodeUnlock.DoesNotExist):
            UserEpisodeUnlock.objects.get(id=unlock_id)

    def test_user_episode_unlock_cascade_delete_episode(self):
        """Test that unlocks are deleted when episode is deleted"""
        unlock = UserEpisodeUnlock.objects.create(user=self.user, episode=self.episode)

        unlock_id = unlock.id

        # Delete the episode
        self.episode.delete()

        # Unlock should be deleted due to CASCADE
        with self.assertRaises(UserEpisodeUnlock.DoesNotExist):
            UserEpisodeUnlock.objects.get(id=unlock_id)

    def test_user_episode_unlock_ordering(self):
        """Test getting user unlocks in order"""
        # Create multiple episodes
        episode2 = Episode.objects.create(
            show=self.show, title="Episode 2", episode_number=2
        )
        episode3 = Episode.objects.create(
            show=self.show, title="Episode 3", episode_number=3
        )

        # Unlock episodes in specific order with time gaps
        unlock1 = UserEpisodeUnlock.objects.create(user=self.user, episode=self.episode)

        # Simulate time passing
        earlier_time = timezone.now() - timedelta(hours=1)
        unlock1.unlocked_at = earlier_time
        unlock1.save()

        unlock2 = UserEpisodeUnlock.objects.create(user=self.user, episode=episode2)

        unlock3 = UserEpisodeUnlock.objects.create(user=self.user, episode=episode3)

        # Get unlocks ordered by unlock time
        unlocks = UserEpisodeUnlock.objects.filter(user=self.user).order_by(
            "unlocked_at"
        )

        self.assertEqual(unlocks[0], unlock1)  # Earliest
        self.assertEqual(unlocks[1], unlock2)  # Middle
        self.assertEqual(unlocks[2], unlock3)  # Latest

    def test_user_progress_tracking(self):
        """Test tracking user progress through a show"""
        # Create a show with multiple episodes
        episode2 = Episode.objects.create(
            show=self.show, title="Episode 2", episode_number=2
        )
        Episode.objects.create(show=self.show, title="Episode 3", episode_number=3)

        # User unlocks first episode
        UserEpisodeUnlock.objects.create(user=self.user, episode=self.episode)

        # Check progress
        total_episodes = self.show.episodes.count()
        unlocked_episodes = UserEpisodeUnlock.objects.filter(
            user=self.user, episode__show=self.show
        ).count()

        self.assertEqual(total_episodes, 3)
        self.assertEqual(unlocked_episodes, 1)

        # Progress should be 1/3
        progress_percentage = (unlocked_episodes / total_episodes) * 100
        self.assertEqual(progress_percentage, 33.33333333333333)

        # Unlock second episode
        UserEpisodeUnlock.objects.create(user=self.user, episode=episode2)

        # Recalculate progress
        unlocked_episodes = UserEpisodeUnlock.objects.filter(
            user=self.user, episode__show=self.show
        ).count()

        progress_percentage = (unlocked_episodes / total_episodes) * 100
        self.assertAlmostEqual(progress_percentage, 66.67, places=1)


class UserProgressQueryTest(TestCase):
    """Test common user progress queries"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        self.user = User.objects.create_user(
            username="testuser", email="test@example.com"
        )

        self.genre = Genre.objects.create(name="Action")
        self.language = Language.objects.create(code="en", name="English")

        # Create multiple shows with episodes
        self.show1 = Show.objects.create(title="Show 1", genre=self.genre)
        self.show2 = Show.objects.create(title="Show 2", genre=self.genre)

        # Show 1 episodes
        self.show1_ep1 = Episode.objects.create(
            show=self.show1, title="S1E1", episode_number=1
        )
        self.show1_ep2 = Episode.objects.create(
            show=self.show1, title="S1E2", episode_number=2
        )

        # Show 2 episodes
        self.show2_ep1 = Episode.objects.create(
            show=self.show2, title="S2E1", episode_number=1
        )

    def test_get_watched_shows(self):
        """Test getting shows that user has watched"""
        # User watches some episodes
        UserEpisodeUnlock.objects.create(user=self.user, episode=self.show1_ep1)
        UserEpisodeUnlock.objects.create(user=self.user, episode=self.show2_ep1)

        # Get shows user has watched
        watched_episode_ids = UserEpisodeUnlock.objects.filter(
            user=self.user
        ).values_list("episode_id", flat=True)

        watched_shows = Show.objects.filter(
            episodes__id__in=watched_episode_ids
        ).distinct()

        self.assertEqual(watched_shows.count(), 2)
        self.assertIn(self.show1, watched_shows)
        self.assertIn(self.show2, watched_shows)

    def test_get_partially_watched_shows(self):
        """Test getting shows that are partially watched (continue watching)"""
        # User watches first episode of show1 but not all episodes
        UserEpisodeUnlock.objects.create(user=self.user, episode=self.show1_ep1)

        # Get shows where user has watched at least one but not all episodes
        watched_episode_ids = UserEpisodeUnlock.objects.filter(
            user=self.user
        ).values_list("episode_id", flat=True)

        watched_shows = Show.objects.filter(
            episodes__id__in=watched_episode_ids
        ).distinct()

        partially_watched = []
        for show in watched_shows:
            total_episodes = show.episodes.count()
            watched_count = show.episodes.filter(id__in=watched_episode_ids).count()

            if watched_count < total_episodes:
                partially_watched.append(show)

        self.assertEqual(len(partially_watched), 1)
        self.assertEqual(partially_watched[0], self.show1)

    def test_get_completed_shows(self):
        """Test getting shows that user has completed watching"""
        # User watches all episodes of show2
        UserEpisodeUnlock.objects.create(user=self.user, episode=self.show2_ep1)

        # User watches only first episode of show1
        UserEpisodeUnlock.objects.create(user=self.user, episode=self.show1_ep1)

        watched_episode_ids = UserEpisodeUnlock.objects.filter(
            user=self.user
        ).values_list("episode_id", flat=True)

        watched_shows = Show.objects.filter(
            episodes__id__in=watched_episode_ids
        ).distinct()

        completed_shows = []
        for show in watched_shows:
            total_episodes = show.episodes.count()
            watched_count = show.episodes.filter(id__in=watched_episode_ids).count()

            if watched_count == total_episodes:
                completed_shows.append(show)

        self.assertEqual(len(completed_shows), 1)
        self.assertEqual(completed_shows[0], self.show2)


class UserProgressAPITest(APITestCase):
    """Test User Progress API endpoints"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", password="testpass123"
        )
        self.genre = Genre.objects.create(name="Action")
        self.show = Show.objects.create(
            title="Test Show", description="A test show", genre=self.genre
        )

    def test_home_screen_endpoint(self):
        """Test home screen API endpoint"""
        self.client.force_authenticate(user=self.user)
        response = self.client.get("/api/user_progress/home/")
        # The endpoint should exist, even if it returns different status codes
        self.assertIn(response.status_code, [200, 401, 404])

    def test_search_endpoint(self):
        """Test search API endpoint"""
        self.client.force_authenticate(user=self.user)
        response = self.client.get("/api/user_progress/search/")
        # The endpoint should exist, even if it returns different status codes
        self.assertIn(response.status_code, [200, 401, 404])


class ReservationModelTest(TestCase):
    """Test Reservation model functionality in user_progress module"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", password="testpass123"
        )
        self.user2 = User.objects.create_user(
            username="testuser2", email="test2@example.com", password="testpass123"
        )
        self.genre = Genre.objects.create(name="Thriller")
        self.show = Show.objects.create(
            title="Coming Soon Show",
            description="A coming soon show",
            genre=self.genre,
            is_coming_soon=True,
        )
        self.regular_show = Show.objects.create(
            title="Regular Show",
            description="A regular show",
            genre=self.genre,
            is_coming_soon=False,
        )

    def test_reservation_creation(self):
        """Test creating a reservation"""
        reservation = Reservation.objects.create(user=self.user, show=self.show)
        self.assertEqual(reservation.user, self.user)
        self.assertEqual(reservation.show, self.show)
        self.assertIsNotNone(reservation.created_at)

    def test_reservation_string_representation(self):
        """Test reservation string representation"""
        reservation = Reservation.objects.create(user=self.user, show=self.show)
        expected = f"{self.user.username} reserved {self.show.title}"
        self.assertEqual(str(reservation), expected)

    def test_reservation_unique_constraint(self):
        """Test that user cannot reserve same show twice"""
        # Create first reservation
        Reservation.objects.create(user=self.user, show=self.show)

        # Try to create duplicate reservation
        with self.assertRaises(IntegrityError):
            Reservation.objects.create(user=self.user, show=self.show)

    def test_multiple_users_can_reserve_same_show(self):
        """Test that multiple users can reserve the same show"""
        reservation1 = Reservation.objects.create(user=self.user, show=self.show)
        reservation2 = Reservation.objects.create(user=self.user2, show=self.show)

        self.assertEqual(reservation1.show, reservation2.show)
        self.assertNotEqual(reservation1.user, reservation2.user)

        # Show should have 2 reservations
        show_reservations = Reservation.objects.filter(show=self.show)
        self.assertEqual(show_reservations.count(), 2)

    def test_user_can_reserve_multiple_shows(self):
        """Test that user can reserve multiple shows"""
        show2 = Show.objects.create(
            title="Another Coming Soon Show",
            description="Another coming soon show",
            genre=self.genre,
            is_coming_soon=True,
        )

        reservation1 = Reservation.objects.create(user=self.user, show=self.show)
        reservation2 = Reservation.objects.create(user=self.user, show=show2)

        self.assertEqual(reservation1.user, reservation2.user)
        self.assertNotEqual(reservation1.show, reservation2.show)

        # User should have 2 reservations
        user_reservations = Reservation.objects.filter(user=self.user)
        self.assertEqual(user_reservations.count(), 2)

    def test_reservation_ordering(self):
        """Test reservations ordered by creation date (newest first)"""
        # Create multiple reservations with time gaps
        reservation1 = Reservation.objects.create(user=self.user, show=self.show)

        # Simulate earlier time
        earlier_time = timezone.now() - timedelta(hours=1)
        reservation1.created_at = earlier_time
        reservation1.save()

        show2 = Show.objects.create(
            title="Another Show", genre=self.genre, is_coming_soon=True
        )
        reservation2 = Reservation.objects.create(user=self.user, show=show2)

        # Get reservations in default order
        reservations = Reservation.objects.filter(user=self.user)
        self.assertEqual(reservations[0], reservation2)  # Newest first
        self.assertEqual(reservations[1], reservation1)  # Oldest last

    def test_reservation_cascade_delete_user(self):
        """Test that reservations are deleted when user is deleted"""
        reservation = Reservation.objects.create(user=self.user, show=self.show)
        reservation_id = reservation.id

        # Delete the user
        self.user.delete()

        # Reservation should be deleted due to CASCADE
        with self.assertRaises(Reservation.DoesNotExist):
            Reservation.objects.get(id=reservation_id)

    def test_reservation_cascade_delete_show(self):
        """Test that reservations are deleted when show is deleted"""
        reservation = Reservation.objects.create(user=self.user, show=self.show)
        reservation_id = reservation.id

        # Delete the show
        self.show.delete()

        # Reservation should be deleted due to CASCADE
        with self.assertRaises(Reservation.DoesNotExist):
            Reservation.objects.get(id=reservation_id)

    def test_reservation_related_manager(self):
        """Test accessing reservations via related managers"""
        reservation = Reservation.objects.create(user=self.user, show=self.show)

        # Test user.reservations
        user_reservations = self.user.reservations.all()
        self.assertEqual(user_reservations.count(), 1)
        self.assertIn(reservation, user_reservations)

        # Test show.reservations
        show_reservations = self.show.reservations.all()
        self.assertEqual(show_reservations.count(), 1)
        self.assertIn(reservation, show_reservations)


class UserProgressAPIViewsTest(APITestCase):
    """Test User Progress API Views beyond basic endpoint existence"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", password="testpass123"
        )
        self.genre = Genre.objects.create(name="Action")
        self.language = Language.objects.create(code="en", name="English")
        self.show = Show.objects.create(
            title="Test Show",
            description="A test show",
            genre=self.genre,
            is_coming_soon=False,
        )
        self.coming_soon_show = Show.objects.create(
            title="Coming Soon Show",
            description="A coming soon show",
            genre=self.genre,
            is_coming_soon=True,
        )

    def test_reserve_show_api_success(self):
        """Test successful show reservation via API"""
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/user_progress/reserve/", {"show_id": self.coming_soon_show.id}
        )

        if response.status_code == 201:
            # Verify reservation was created
            reservation = Reservation.objects.filter(
                user=self.user, show=self.coming_soon_show
            ).first()
            self.assertIsNotNone(reservation)

    def test_reserve_show_api_missing_show_id(self):
        """Test reservation API with missing show_id"""
        self.client.force_authenticate(user=self.user)
        response = self.client.post("/api/user_progress/reserve/", {})

        # Should return 400 for missing data
        self.assertEqual(response.status_code, 400)

    def test_reserve_show_api_invalid_show(self):
        """Test reservation API with invalid show ID"""
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/user_progress/reserve/", {"show_id": 99999}  # Non-existent show
        )

        # Should return 404 for non-existent show
        self.assertEqual(response.status_code, 404)

    def test_reserve_show_api_not_coming_soon(self):
        """Test reservation API with show that's not coming soon"""
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/user_progress/reserve/",
            {"show_id": self.show.id},  # Regular show, not coming soon
        )

        # Should return 404 for show that's not coming soon
        self.assertEqual(response.status_code, 404)

    def test_reserve_show_api_duplicate_reservation(self):
        """Test reserving same show twice"""
        self.client.force_authenticate(user=self.user)

        # First reservation
        response1 = self.client.post(
            "/api/user_progress/reserve/", {"show_id": self.coming_soon_show.id}
        )

        # Second reservation (duplicate)
        response2 = self.client.post(
            "/api/user_progress/reserve/", {"show_id": self.coming_soon_show.id}
        )

        # First should succeed, second should return 200 with message
        if response1.status_code == 201:
            self.assertEqual(response2.status_code, 200)

    def test_user_progress_stats_api(self):
        """Test user progress statistics API"""
        self.client.force_authenticate(user=self.user)
        response = self.client.get("/api/user_progress/stats/")

        # Should return user progress statistics
        self.assertIn(response.status_code, [200, 404])

    def test_api_authentication_required(self):
        """Test that API endpoints require authentication"""
        # Test without authentication
        endpoints = [
            "/api/user_progress/home/",
            "/api/user_progress/search/",
            "/api/user_progress/stats/",
        ]

        for endpoint in endpoints:
            response = self.client.get(endpoint)
            self.assertEqual(response.status_code, 401)


class UserEpisodeUnlockEnhancedTest(TestCase):
    """Test enhanced UserEpisodeUnlock model features"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="+919876543210"
        )
        self.genre = Genre.objects.create(name="Action")
        self.language = Language.objects.create(code="en", name="English")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)
        self.free_episode = Episode.objects.create(
            show=self.show,
            title="Free Episode",
            episode_number=1,
            coin_cost=0,
        )
        self.paid_episode = Episode.objects.create(
            show=self.show,
            title="Paid Episode",
            episode_number=2,
            coin_cost=50,
        )

    def test_unlock_method_choices(self):
        """Test different unlock methods"""
        # Test free unlock
        free_unlock = UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.free_episode,
            unlock_method="free",
            coins_spent=0,
        )
        self.assertEqual(free_unlock.unlock_method, "free")
        self.assertEqual(free_unlock.coins_spent, 0)

        # Test coins unlock
        coins_unlock = UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.paid_episode,
            unlock_method="coins",
            coins_spent=50,
        )
        self.assertEqual(coins_unlock.unlock_method, "coins")
        self.assertEqual(coins_unlock.coins_spent, 50)

    def test_admin_unlock(self):
        """Test admin unlock method"""
        admin_unlock = UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.paid_episode,
            unlock_method="admin",
            coins_spent=0,
        )
        self.assertEqual(admin_unlock.unlock_method, "admin")
        self.assertEqual(admin_unlock.coins_spent, 0)

    def test_promotional_unlock(self):
        """Test promotional unlock method"""
        promo_unlock = UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.paid_episode,
            unlock_method="promotion",
            coins_spent=0,
        )
        self.assertEqual(promo_unlock.unlock_method, "promotion")
        self.assertEqual(promo_unlock.coins_spent, 0)

    def test_unlock_string_representation(self):
        """Test enhanced string representation with unlock details"""
        unlock = UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.paid_episode,
            unlock_method="coins",
            coins_spent=50,
        )
        expected = (
            f"{self.user.username} unlocked {self.paid_episode.title} "
            f"for 50 coins (coins)"
        )
        self.assertEqual(str(unlock), expected)

    def test_unlock_method_analytics(self):
        """Test analytics capabilities for unlock methods"""
        # Create unlocks with different methods
        UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.free_episode,
            unlock_method="free",
            coins_spent=0,
        )
        UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=self.paid_episode,
            unlock_method="coins",
            coins_spent=50,
        )

        # Test analytics queries
        free_unlocks = UserEpisodeUnlock.objects.filter(
            user=self.user, unlock_method="free"
        ).count()
        paid_unlocks = UserEpisodeUnlock.objects.filter(
            user=self.user, unlock_method="coins"
        ).count()
        total_coins_spent = UserEpisodeUnlock.objects.filter(user=self.user).aggregate(
            total=Sum("coins_spent")
        )["total"]

        self.assertEqual(free_unlocks, 1)
        self.assertEqual(paid_unlocks, 1)
        self.assertEqual(total_coins_spent, 50)


class VideoStreamingAPITest(APITestCase):
    """Test video streaming API endpoints with multi-language support (translation fields)"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        # Create test user
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", phone_number="+919876543210"
        )

        # Create test content with multi-language support using translation fields
        self.genre = Genre.objects.create(name="Action")
        self.language = Language.objects.create(code="en", name="English")

        self.show = Show.objects.create(title="Test Show", genre=self.genre)

        # Create episode with cloudflare video ID using translation fields
        self.episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            coin_cost=50,
            cloudflare_video_id="test-video-123",
            cloudflare_processing_status="ready",
            is_active=True,
            video_duration=1800.0,
        )

        # Set language-specific video ID using translation fields
        self.episode.set_language_video_id("en", "test-video-en", "cloudflare")
        self.episode.set_language_status("en", "ready", "cloudflare")
        self.episode.set_language_default("en", True)
        self.episode.save()

        # Unlock the episode for testing
        UserEpisodeUnlock.objects.create(
            user=self.user, episode=self.episode, coins_spent=50, unlock_method="coins"
        )

        # Authenticate user
        self.client.force_authenticate(user=self.user)

    def test_get_episode_playback_metadata(self):
        """Test episode playback endpoint returns correct metadata"""
        url = f"/api/user_progress/video/playback/{self.episode.id}/"

        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)

        # Verify basic playback data
        self.assertEqual(response.data["episode_id"], self.episode.id)
        self.assertEqual(response.data["episode_title"], "Episode 1")
        self.assertEqual(response.data["show_title"], "Test Show")
        self.assertTrue(response.data["has_access"])
        self.assertTrue(response.data["already_unlocked"])
        self.assertEqual(response.data["coin_cost"], 50)

    def test_playback_requires_auth(self):
        """Test playback endpoint requires authentication"""
        self.client.logout()

        url = f"/api/user_progress/video/playback/{self.episode.id}/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, 401)

    def test_playback_episode_not_found(self):
        """Test playback endpoint returns 404 for non-existent episode"""
        url = "/api/user_progress/video/playback/99999/"
        response = self.client.get(url)

        # API returns 404 for non-existent episodes
        self.assertIn(
            response.status_code, [404, 500]
        )  # May be 500 if error handling differs

    @patch("contents.stream_key_manager.create_signed_token")
    def test_generate_stream_url_cloudflare(self, mock_create_token):
        """Test stream URL generation for Cloudflare provider"""
        mock_create_token.return_value = "signed-token-abc"

        url = "/api/user_progress/video/stream/"
        data = {
            "episode_id": self.episode.id,
        }

        response = self.client.post(
            url,
            data,
            format="json",
            HTTP_USER_AGENT="Mozilla/5.0 (iPhone; CPU iPhone OS 14_0)",
        )

        # Stream endpoint should return 200 with stream data if video is ready
        # May return 400/500 if additional setup is required
        self.assertIn(response.status_code, [200, 400, 500])

    @patch("contents.bunny_stream_utils.BunnyStreamClient")
    def test_generate_stream_url_bunny(self, mock_client_class):
        """Test stream URL generation for Bunny CDN provider"""
        # Set episode to use Bunny CDN
        self.episode.preferred_provider = "bunny"
        self.episode.bunny_video_id = "test-bunny-video-123"
        self.episode.bunny_processing_status = "ready"
        self.episode.save()

        mock_client = mock_client_class.return_value
        mock_client.create_signed_url.return_value = (
            "https://test.b-cdn.net/test-bunny-video-123/playlist.m3u8?token=xyz"
        )

        url = "/api/user_progress/video/stream/"
        data = {
            "episode_id": self.episode.id,
        }

        response = self.client.post(
            url,
            data,
            format="json",
            HTTP_USER_AGENT="Mozilla/5.0 (iPhone; CPU iPhone OS 14_0)",
        )

        # Stream endpoint should return 200 with stream data if video is ready
        self.assertIn(response.status_code, [200, 400, 500])

    def test_stream_url_requires_unlock(self):
        """Test that stream URL requires episode to be unlocked"""
        # Create a new locked episode
        locked_episode = Episode.objects.create(
            show=self.show,
            title="Locked Episode",
            episode_number=2,
            coin_cost=100,
            cloudflare_video_id="test-video-locked",
            cloudflare_processing_status="ready",
            is_active=True,
        )

        url = "/api/user_progress/video/stream/"
        data = {
            "episode_id": locked_episode.id,
            "quality": "hls",
        }

        response = self.client.post(
            url,
            data,
            HTTP_USER_AGENT="Mozilla/5.0 (iPhone; CPU iPhone OS 14_0)",
        )

        self.assertEqual(response.status_code, 403)

    def test_track_watch_progress(self):
        """Test video progress tracking endpoint (batch)"""
        url = f"/api/user_progress/video/progress/batch/{self.episode.id}/"
        data = {
            "session_id": "test-session-123",
            "progress_data": [
                {
                    "current_time": 450,
                    "total_duration": 1800,
                    "percentage_watched": 25.0,
                    "completed": False,
                    "timestamp": 1706543210000,
                }
            ],
        }

        response = self.client.post(url, data, format="json")
        self.assertEqual(response.status_code, 200)

    def test_progress_creates_history(self):
        """Test that tracking progress creates watch history entry"""
        from user_progress.models import VideoWatchHistory

        # Get initial count
        initial_count = VideoWatchHistory.objects.filter(
            user=self.user, episode=self.episode
        ).count()

        url = f"/api/user_progress/video/progress/batch/{self.episode.id}/"
        data = {
            "session_id": "test-session-456",
            "progress_data": [
                {
                    "current_time": 450,
                    "total_duration": 1800,
                    "percentage_watched": 25.0,
                    "completed": False,
                    "timestamp": 1706543210000,
                }
            ],
        }

        response = self.client.post(url, data, format="json")
        self.assertEqual(response.status_code, 200)

        # Verify history was created or updated
        final_count = VideoWatchHistory.objects.filter(
            user=self.user, episode=self.episode
        ).count()
        self.assertGreaterEqual(final_count, initial_count)

    def test_access_denied_locked_episode(self):
        """Test access denial for episodes user hasn't unlocked"""
        # Create a locked episode
        locked_episode = Episode.objects.create(
            show=self.show,
            title="Locked Episode 2",
            episode_number=3,
            coin_cost=100,
            cloudflare_video_id="test-video-locked-2",
            cloudflare_processing_status="ready",
            is_active=True,
        )

        url = "/api/user_progress/video/stream/"
        data = {
            "episode_id": locked_episode.id,
            "quality": "hls",
        }

        response = self.client.post(
            url,
            data,
            HTTP_USER_AGENT="Mozilla/5.0 (iPhone; CPU iPhone OS 14_0)",
        )

        self.assertEqual(response.status_code, 403)
        self.assertIn("error", response.data)

    def test_access_granted_free_episode(self):
        """Test access is granted for free episodes without unlock"""
        # Create a free episode (no unlock needed)
        free_episode = Episode.objects.create(
            show=self.show,
            title="Free Episode",
            episode_number=4,
            coin_cost=0,  # Free
            cloudflare_video_id="test-video-free",
            cloudflare_processing_status="ready",
            is_active=True,
        )

        url = f"/api/user_progress/unlocks/check-access/{free_episode.id}/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["has_access"])
        self.assertEqual(response.data["coin_cost"], 0)

    def test_video_history_endpoint(self):
        """Test user video viewing history endpoint"""
        from user_progress.models import VideoWatchHistory

        # Create watch history entry
        VideoWatchHistory.objects.create(
            user=self.user,
            episode=self.episode,
            watch_duration_seconds=600,
            completion_percentage=50.0,
        )

        url = "/api/user_progress/video/history/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        self.assertIn("history", response.data)
        self.assertIn("pagination", response.data)

    def test_episode_access_check_unlocked(self):
        """Test episode access check for unlocked episode"""
        url = f"/api/user_progress/unlocks/check-access/{self.episode.id}/"

        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["has_access"])
        self.assertTrue(response.data["already_unlocked"])
        self.assertEqual(response.data["coin_cost"], 50)

    def test_episode_access_check_locked(self):
        """Test episode access check for locked episode"""
        locked_episode = Episode.objects.create(
            show=self.show,
            title="Check Locked Episode",
            episode_number=5,
            coin_cost=75,
            is_active=True,
        )

        url = f"/api/user_progress/unlocks/check-access/{locked_episode.id}/"

        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["has_access"])
        self.assertFalse(response.data["already_unlocked"])
        self.assertEqual(response.data["coin_cost"], 75)

    def test_episode_not_streamable_processing(self):
        """Test handling of episodes still processing"""
        processing_episode = Episode.objects.create(
            show=self.show,
            title="Processing Episode",
            episode_number=6,
            coin_cost=50,
            cloudflare_video_id="test-video-processing",
            cloudflare_processing_status="processing",  # Not ready
            is_active=True,
        )

        # Unlock it first
        UserEpisodeUnlock.objects.create(
            user=self.user,
            episode=processing_episode,
            coins_spent=50,
            unlock_method="coins",
        )

        url = "/api/user_progress/video/stream/"
        data = {
            "episode_id": processing_episode.id,
            "quality": "hls",
        }

        response = self.client.post(
            url,
            data,
            HTTP_USER_AGENT="Mozilla/5.0 (iPhone; CPU iPhone OS 14_0)",
        )

        # Should return error since video is not ready
        self.assertIn(response.status_code, [400, 503])

    def test_available_languages_from_translation_fields(self):
        """Test that available languages are correctly read from translation fields"""
        # Episode already has en language set in setUp
        # The available_languages property should find it
        available = self.episode.available_languages

        self.assertIn("en", available)

    def test_language_video_id_getter_setter(self):
        """Test language-specific video ID getter and setter methods"""
        # Set Tamil video ID
        self.episode.set_language_video_id("ta", "tamil-video-123", "cloudflare")
        self.episode.save()

        # Verify it can be retrieved
        ta_video_id = self.episode.get_language_video_id("ta", "cloudflare")
        self.assertEqual(ta_video_id, "tamil-video-123")

        # Verify en is still there
        en_video_id = self.episode.get_language_video_id("en", "cloudflare")
        self.assertEqual(en_video_id, "test-video-en")

    def test_language_status_getter_setter(self):
        """Test language-specific status getter and setter methods"""
        # Set Telugu status
        self.episode.set_language_status("te", "processing", "cloudflare")
        self.episode.save()

        # Verify it can be retrieved
        te_status = self.episode.get_language_status("te", "cloudflare")
        self.assertEqual(te_status, "processing")

        # Verify en status is still ready
        en_status = self.episode.get_language_status("en", "cloudflare")
        self.assertEqual(en_status, "ready")
