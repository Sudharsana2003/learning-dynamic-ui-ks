# Contents module tests - purely for model functionality
from django.test import TestCase
from django.contrib.auth import get_user_model

from .models import Genre, Show, Episode

User = get_user_model()


class GenreModelTest(TestCase):
    """Test Genre model functionality"""

    def test_genre_creation(self):
        """Test creating a genre"""
        genre = Genre.objects.create(name="Action")
        self.assertEqual(str(genre), "Action")
        self.assertEqual(genre.name, "Action")


class ShowModelTest(TestCase):
    """Test Show model functionality"""

    def setUp(self):
        self.genre = Genre.objects.create(name="Drama")

    def test_show_creation(self):
        """Test creating a show"""
        show = Show.objects.create(
            title="Test Show",
            description="A test show",
            genre=self.genre
        )
        self.assertEqual(show.title, "Test Show")
        self.assertEqual(show.genre, self.genre)


class EpisodeModelTest(TestCase):
    """Test Episode model functionality"""

    def setUp(self):
        self.genre = Genre.objects.create(name="Comedy")
        self.show = Show.objects.create(
            title="Test Show",
            description="A test show",
            genre=self.genre
        )

    def test_episode_creation(self):
        """Test creating an episode"""
        episode = Episode.objects.create(
            title="Test Episode",
            show=self.show,
            episode_number=1,
            coin_cost=5
        )
        self.assertEqual(episode.show, self.show)
        self.assertEqual(episode.episode_number, 1)
        self.assertEqual(episode.coin_cost, 5)
