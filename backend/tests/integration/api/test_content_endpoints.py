"""
Content API endpoint tests to improve coverage
"""

from rest_framework import status
from rest_framework.test import APIClient

from django.contrib.auth import get_user_model
from django.test import TestCase

from contents.models import Episode, Genre, Show

User = get_user_model()


class ShowAPITestCase(TestCase):
    """Test show API endpoints"""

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

        # Create test genres
        self.genre1 = Genre.objects.create(name="Drama")
        self.genre2 = Genre.objects.create(name="Action")

    def test_get_shows_success(self):
        """Test getting list of shows"""
        show1 = Show.objects.create(
            title="Show 1",
            description="Description 1",
            is_active=True,
        )
        show1.genres.add(self.genre1)

        show2 = Show.objects.create(
            title="Show 2",
            description="Description 2",
            is_active=True,
        )
        show2.genres.add(self.genre2)

        response = self.client.get("/contents/shows/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(response.data), 2)

    def test_get_shows_filter_by_genre(self):
        """Test filtering shows by genre"""
        show1 = Show.objects.create(
            title="Drama Show",
            description="Drama description",
            is_active=True,
        )
        show1.genres.add(self.genre1)

        show2 = Show.objects.create(
            title="Action Show",
            description="Action description",
            is_active=True,
        )
        show2.genres.add(self.genre2)

        response = self.client.get(f"/contents/shows/?genre={self.genre1.id}")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_get_show_detail_success(self):
        """Test getting show detail"""
        show = Show.objects.create(
            title="Test Show",
            description="Test description",
            is_active=True,
        )
        show.genres.add(self.genre1)

        response = self.client.get(f"/contents/shows/{show.id}/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["title"], "Test Show")

    def test_get_show_detail_not_found(self):
        """Test getting non-existent show"""
        response = self.client.get("/contents/shows/99999/")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_get_inactive_shows_excluded(self):
        """Test that inactive shows are not returned"""
        Show.objects.create(
            title="Active Show",
            description="Active",
            is_active=True,
        )
        Show.objects.create(
            title="Inactive Show",
            description="Inactive",
            is_active=False,
        )

        response = self.client.get("/contents/shows/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        titles = [show["title"] for show in response.data]
        self.assertIn("Active Show", titles)
        self.assertNotIn("Inactive Show", titles)


class EpisodeAPITestCase(TestCase):
    """Test episode API endpoints"""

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

        # Create test show
        self.genre = Genre.objects.create(name="Drama")
        self.show = Show.objects.create(
            title="Test Show",
            description="Test description",
            is_active=True,
        )
        self.show.genres.add(self.genre)

    def test_get_episodes_for_show_success(self):
        """Test getting episodes for a show"""
        Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
        )
        Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
            video_duration=150,
        )

        response = self.client.get(f"/contents/shows/{self.show.id}/episodes/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 2)

    def test_get_episodes_ordered_by_number(self):
        """Test episodes are ordered by episode number"""
        Episode.objects.create(
            show=self.show,
            title="Episode 3",
            episode_number=3,
            video_duration=120,
        )
        Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=150,
        )
        Episode.objects.create(
            show=self.show,
            title="Episode 2",
            episode_number=2,
            video_duration=130,
        )

        response = self.client.get(f"/contents/shows/{self.show.id}/episodes/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        episode_numbers = [ep["episode_number"] for ep in response.data]
        self.assertEqual(episode_numbers, [1, 2, 3])

    def test_get_episode_detail_success(self):
        """Test getting episode detail"""
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            video_duration=120,
        )

        response = self.client.get(f"/contents/episodes/{episode.id}/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["title"], "Episode 1")

    def test_get_episode_detail_not_found(self):
        """Test getting non-existent episode"""
        response = self.client.get("/contents/episodes/99999/")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class GenreAPITestCase(TestCase):
    """Test genre API endpoints"""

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

    def test_get_genres_success(self):
        """Test getting list of genres"""
        Genre.objects.create(name="Drama")
        Genre.objects.create(name="Action")
        Genre.objects.create(name="Comedy")

        response = self.client.get("/contents/genres/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 3)

    def test_get_genres_empty(self):
        """Test getting genres when none exist"""
        response = self.client.get("/contents/genres/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 0)
