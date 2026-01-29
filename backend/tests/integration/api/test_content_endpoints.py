"""
Content API endpoint tests

Tests cover:
- GET /api/contents/genres/ - List active genres
- GET /api/contents/episodes/<id>/detail/ - Episode detail
- GET /api/contents/shows/<id>/seasons/ - Show seasons with episodes
- POST /api/contents/trailers/<id>/like/ - Toggle trailer like
"""

from unittest.mock import patch

from rest_framework import status
from rest_framework.test import APITestCase

from contents.models import Episode, Genre, Season, Show, Trailer, TrailerLike
from user_management.models import CustomUser


class GenreAPITestCase(APITestCase):
    """Test genre list endpoint"""

    def setUp(self):
        # Create genres with shows
        self.genre1 = Genre.objects.create(
            name="Action",
            is_active=True,
            display_order=1,
        )
        self.genre2 = Genre.objects.create(
            name="Drama",
            is_active=True,
            display_order=2,
        )
        self.inactive_genre = Genre.objects.create(
            name="Inactive Genre",
            is_active=False,
            display_order=3,
        )

        # Create shows associated with genres
        self.show1 = Show.objects.create(
            title="Action Show",
            genre=self.genre1,
            is_active=True,
        )
        self.show2 = Show.objects.create(
            title="Drama Show",
            genre=self.genre2,
            is_active=True,
        )

    def test_get_genres_success(self):
        """Test successfully retrieving active genres"""
        url = "/api/contents/genres/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 2)

        # Should be ordered by display_order
        self.assertEqual(response.data[0]["name"], "Action")
        self.assertEqual(response.data[1]["name"], "Drama")

    def test_get_genres_excludes_inactive(self):
        """Test that inactive genres are not returned"""
        url = "/api/contents/genres/"
        response = self.client.get(url)

        genre_names = [g["name"] for g in response.data]
        self.assertNotIn("Inactive Genre", genre_names)

    def test_get_genres_excludes_empty_genres(self):
        """Test that genres without shows are not returned"""
        # Create a genre without any shows
        Genre.objects.create(
            name="Empty Genre",
            is_active=True,
            display_order=0,
        )

        url = "/api/contents/genres/"
        response = self.client.get(url)

        genre_names = [g["name"] for g in response.data]
        self.assertNotIn("Empty Genre", genre_names)

    def test_get_genres_empty_database(self):
        """Test genres endpoint with no data"""
        Genre.objects.all().delete()

        url = "/api/contents/genres/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 0)

    def test_genres_ordered_by_display_order(self):
        """Test that genres are ordered by display_order then name"""
        # Update display orders
        self.genre2.display_order = 0
        self.genre2.save()

        url = "/api/contents/genres/"
        response = self.client.get(url)

        # Drama should now come first (display_order=0)
        self.assertEqual(response.data[0]["name"], "Drama")
        self.assertEqual(response.data[1]["name"], "Action")


class EpisodeDetailAPITestCase(APITestCase):
    """Test episode detail endpoint"""

    def setUp(self):
        self.genre = Genre.objects.create(name="Action", is_active=True)
        self.show = Show.objects.create(
            title="Test Show",
            genre=self.genre,
            description="A great show",
            is_active=True,
        )
        self.episode = Episode.objects.create(
            show=self.show,
            title="First Episode",
            episode_number=1,
            coin_cost=50,
            is_active=True,
        )

    def test_get_episode_detail_success(self):
        """Test successfully retrieving episode detail"""
        url = f"/api/contents/episodes/{self.episode.id}/detail/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["id"], self.episode.id)
        self.assertEqual(response.data["title"], "First Episode")
        self.assertEqual(response.data["episode_number"], 1)
        self.assertIn("show", response.data)
        self.assertEqual(response.data["show"]["id"], self.show.id)

    def test_episode_detail_not_found(self):
        """Test episode detail with non-existent episode"""
        url = "/api/contents/episodes/99999/detail/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertIn("Episode not found", response.data.get("detail", ""))

    def test_episode_detail_includes_show_info(self):
        """Test that episode detail includes full show information"""
        url = f"/api/contents/episodes/{self.episode.id}/detail/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        show_data = response.data["show"]
        self.assertIn("id", show_data)
        self.assertIn("title", show_data)


class ShowSeasonsAPITestCase(APITestCase):
    """Test show seasons endpoint"""

    def setUp(self):
        self.genre = Genre.objects.create(name="Drama", is_active=True)
        self.show = Show.objects.create(
            title="Season Show",
            genre=self.genre,
            description="A show with seasons",
            is_active=True,
        )

        # Create seasons
        self.season1 = Season.objects.create(
            show=self.show,
            number=1,
            title="Season 1",
            is_active=True,
        )
        self.season2 = Season.objects.create(
            show=self.show,
            number=2,
            title="Season 2",
            is_active=True,
        )

        # Create episodes for season 1
        self.ep1 = Episode.objects.create(
            show=self.show,
            season=self.season1,
            title="S1E1",
            episode_number=1,
        )
        self.ep2 = Episode.objects.create(
            show=self.show,
            season=self.season1,
            title="S1E2",
            episode_number=2,
        )

        # Create episode for season 2
        self.ep3 = Episode.objects.create(
            show=self.show,
            season=self.season2,
            title="S2E1",
            episode_number=3,
        )

    def test_get_show_seasons_success(self):
        """Test successfully retrieving show seasons"""
        url = f"/api/contents/shows/{self.show.id}/seasons/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("show", response.data)
        self.assertIn("seasons", response.data)
        self.assertEqual(response.data["show"]["id"], self.show.id)
        self.assertEqual(len(response.data["seasons"]), 2)

    def test_show_seasons_ordered_by_number(self):
        """Test that seasons are ordered by number"""
        url = f"/api/contents/shows/{self.show.id}/seasons/"
        response = self.client.get(url)

        seasons = response.data["seasons"]
        self.assertEqual(seasons[0]["number"], 1)
        self.assertEqual(seasons[1]["number"], 2)

    def test_show_seasons_include_episodes(self):
        """Test that seasons include their episodes"""
        url = f"/api/contents/shows/{self.show.id}/seasons/"
        response = self.client.get(url)

        # Season 1 should have 2 episodes
        season1_data = response.data["seasons"][0]
        self.assertEqual(len(season1_data.get("episodes", [])), 2)

        # Season 2 should have 1 episode
        season2_data = response.data["seasons"][1]
        self.assertEqual(len(season2_data.get("episodes", [])), 1)

    def test_show_not_found(self):
        """Test show seasons with non-existent show"""
        url = "/api/contents/shows/99999/seasons/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertIn("Show not found", response.data.get("detail", ""))

    def test_inactive_show_not_found(self):
        """Test that inactive shows return not found"""
        self.show.is_active = False
        self.show.save()

        url = f"/api/contents/shows/{self.show.id}/seasons/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_show_with_no_seasons(self):
        """Test show with no seasons returns empty list"""
        new_show = Show.objects.create(
            title="No Seasons Show",
            genre=self.genre,
            is_active=True,
        )

        url = f"/api/contents/shows/{new_show.id}/seasons/"
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["seasons"]), 0)


class TrailerLikeAPITestCase(APITestCase):
    """Test trailer like toggle endpoint"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True
        self.user = CustomUser.objects.create_user(
            username="testuser",
            email="test@example.com",
            password="testpass123",
        )
        self.genre = Genre.objects.create(name="Action", is_active=True)
        self.show = Show.objects.create(
            title="Test Show",
            genre=self.genre,
            is_active=True,
        )
        self.trailer = Trailer.objects.create(
            show=self.show,
            title="Official Trailer",
            is_active=True,
        )

    def test_like_trailer_success(self):
        """Test successfully liking a trailer"""
        self.client.force_authenticate(user=self.user)

        url = f"/api/contents/trailers/{self.trailer.id}/like/"
        response = self.client.post(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertTrue(response.data["is_liked"])
        self.assertEqual(response.data["message"], "Trailer liked")

        # Verify like was created
        self.assertTrue(
            TrailerLike.objects.filter(user=self.user, trailer=self.trailer).exists()
        )

    def test_unlike_trailer_success(self):
        """Test successfully unliking a trailer"""
        self.client.force_authenticate(user=self.user)

        # First like the trailer
        TrailerLike.objects.create(user=self.user, trailer=self.trailer)

        url = f"/api/contents/trailers/{self.trailer.id}/like/"
        response = self.client.post(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertFalse(response.data["is_liked"])
        self.assertEqual(response.data["message"], "Trailer unliked")

        # Verify like was removed
        self.assertFalse(
            TrailerLike.objects.filter(user=self.user, trailer=self.trailer).exists()
        )

    def test_like_trailer_requires_auth(self):
        """Test that liking requires authentication"""
        url = f"/api/contents/trailers/{self.trailer.id}/like/"
        response = self.client.post(url)

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_like_trailer_not_found(self):
        """Test liking non-existent trailer"""
        self.client.force_authenticate(user=self.user)

        url = "/api/contents/trailers/99999/like/"
        response = self.client.post(url)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_like_inactive_trailer(self):
        """Test liking inactive trailer returns not found"""
        self.client.force_authenticate(user=self.user)

        self.trailer.is_active = False
        self.trailer.save()

        url = f"/api/contents/trailers/{self.trailer.id}/like/"
        response = self.client.post(url)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_toggle_like_twice(self):
        """Test toggling like twice returns to unliked state"""
        self.client.force_authenticate(user=self.user)

        url = f"/api/contents/trailers/{self.trailer.id}/like/"

        # First toggle - like
        response1 = self.client.post(url)
        self.assertTrue(response1.data["is_liked"])

        # Second toggle - unlike
        response2 = self.client.post(url)
        self.assertFalse(response2.data["is_liked"])

        # Third toggle - like again
        response3 = self.client.post(url)
        self.assertTrue(response3.data["is_liked"])
