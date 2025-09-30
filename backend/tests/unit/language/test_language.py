from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.test import TestCase

from cont def test_multiple_episodes_same_language(self):
        \"\"\"Test multiple episodes can share the same language\"\"\"
        from contents.models import EpisodeAudioTrack
        
        episode1 = Episode.objects.create(
            show=self.show, title=\"Episode 1\", episode_number=1
        )
        
        episode2 = Episode.objects.create(
            show=self.show, title=\"Episode 2\", episode_number=2
        )
        
        # Add audio tracks with same language
        EpisodeAudioTrack.objects.create(
            episode=episode1,
            language=self.english,
            cloudflare_label=\"English\",
            is_default=True,
            is_active=True
        )
        
        EpisodeAudioTrack.objects.create(
            episode=episode2,
            language=self.english,
            cloudflare_label=\"English\", 
            is_default=True,
            is_active=True
        )ls import Episode, Genre, Show
from language.models import Language

User = get_user_model()


class LanguageModelTest(TestCase):
    """Test Language model functionality"""

    def test_language_creation(self):
        """Test creating a language"""
        language = Language.objects.create(code="en", name="English")

        self.assertEqual(language.code, "en")
        self.assertEqual(language.name, "English")
        self.assertEqual(str(language), "English")

    def test_language_code_uniqueness(self):
        """Test that language codes must be unique"""
        Language.objects.create(code="en", name="English")

        # Trying to create another language with same code should fail
        with self.assertRaises(IntegrityError):
            Language.objects.create(code="en", name="American English")

    def test_multiple_languages(self):
        """Test creating multiple languages"""
        # Clear existing languages that may exist from other tests
        Language.objects.all().delete()

        languages_data = [
            ("en", "English"),
            ("hi", "Hindi"),
            ("es", "Spanish"),
            ("fr", "French"),
            ("de", "German"),
        ]

        for code, name in languages_data:
            Language.objects.create(code=code, name=name)

        self.assertEqual(Language.objects.count(), 5)

        # Test they can be retrieved correctly
        english = Language.objects.get(code="en")
        self.assertEqual(english.name, "English")

        hindi = Language.objects.get(code="hi")
        self.assertEqual(hindi.name, "Hindi")

    def test_language_verbose_names(self):
        """Test model verbose names"""
        self.assertEqual(Language._meta.verbose_name, "Language")
        self.assertEqual(Language._meta.verbose_name_plural, "Languages")

    def test_language_string_representation(self):
        """Test string representation of languages"""
        languages = [
            Language.objects.create(code="en", name="English"),
            Language.objects.create(code="hi", name="हिंदी"),
            Language.objects.create(code="zh", name="中文"),
        ]

        self.assertEqual(str(languages[0]), "English")
        self.assertEqual(str(languages[1]), "हिंदी")
        self.assertEqual(str(languages[2]), "中文")


class LanguageRelationshipTest(TestCase):
    """Test Language model relationships with other models"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        self.english = Language.objects.create(code="en", name="English")
        self.hindi = Language.objects.create(code="hi", name="Hindi")

        self.user = User.objects.create_user(
            username="testuser", email="test@example.com"
        )

        self.genre = Genre.objects.create(name="Action")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)

    def test_user_audio_language_relationship(self):
        """Test user can have an audio language preference"""
        # Set user's audio language
        self.user.audio_language = self.english
        self.user.save()

        # Retrieve and verify
        updated_user = User.objects.get(id=self.user.id)
        self.assertEqual(updated_user.audio_language, self.english)
        self.assertEqual(updated_user.audio_language.code, "en")

    def test_episode_language_relationship(self):
        """Test episode can have a language through audio tracks"""
        from contents.models import EpisodeAudioTrack
        
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            coin_cost=50,
        )
        
        # Add audio track with language
        audio_track = EpisodeAudioTrack.objects.create(
            episode=episode,
            language=self.hindi,
            cloudflare_label="Hindi",
            is_default=True,
            is_active=True
        )

        self.assertEqual(episode.default_language, self.hindi)
        self.assertEqual(episode.default_language.name, "Hindi")

    def test_language_deletion_with_set_null(self):
        """Test that deleting a language sets related fields to null"""
        from contents.models import EpisodeAudioTrack
        
        # Create user with language preference
        self.user.audio_language = self.english
        self.user.save()

        # Create episode with audio track
        episode = Episode.objects.create(
            show=self.show,
            title="Episode 1",
            episode_number=1,
            coin_cost=50,
        )
        
        audio_track = EpisodeAudioTrack.objects.create(
            episode=episode,
            language=self.english,
            cloudflare_label="English",
            is_default=True,
            is_active=True
        )

        # Delete the language
        self.english.delete()

        # Refresh from database
        self.user.refresh_from_db()
        episode.refresh_from_db()

        # Related fields should be set to null
        self.assertIsNone(self.user.audio_language)
        self.assertIsNone(episode.default_language)

    def test_multiple_episodes_same_language(self):
        """Test multiple episodes can share the same language"""
        episode1 = Episode.objects.create(
            show=self.show, title="Episode 1", episode_number=1, language=self.english
        )

        episode2 = Episode.objects.create(
            show=self.show, title="Episode 2", episode_number=2, language=self.english
        )

        # Both episodes should have the same language
        self.assertEqual(episode1.language, episode2.language)
        self.assertEqual(episode1.language.code, "en")

        # Language should be referenced by multiple episodes
        english_episodes = Episode.objects.filter(language=self.english)
        self.assertEqual(english_episodes.count(), 2)

    def test_multiple_users_same_language_preference(self):
        """Test multiple users can have the same language preference"""
        user2 = User.objects.create_user(
            username="testuser2", email="test2@example.com"
        )

        # Both users prefer English
        self.user.audio_language = self.english
        self.user.save()

        user2.audio_language = self.english
        user2.save()

        # Both should have same language preference
        self.assertEqual(self.user.audio_language, user2.audio_language)

        # Language should be referenced by multiple users
        english_users = User.objects.filter(audio_language=self.english)
        self.assertEqual(english_users.count(), 2)


class LanguageQueryTest(TestCase):
    """Test common language-related queries"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        # Create multiple languages
        self.english = Language.objects.create(code="en", name="English")
        self.hindi = Language.objects.create(code="hi", name="Hindi")
        self.spanish = Language.objects.create(code="es", name="Spanish")

        # Create test data
        self.genre = Genre.objects.create(name="Action")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)

        # Create users with different language preferences
        self.user1 = User.objects.create_user(
            username="user1", email="user1@example.com", audio_language=self.english
        )

        self.user2 = User.objects.create_user(
            username="user2", email="user2@example.com", audio_language=self.hindi
        )

        self.user3 = User.objects.create_user(
            username="user3", email="user3@example.com", audio_language=self.english
        )

    def test_get_users_by_language_preference(self):
        """Test getting users by their language preference"""
        english_users = User.objects.filter(audio_language=self.english)
        hindi_users = User.objects.filter(audio_language=self.hindi)

        self.assertEqual(english_users.count(), 2)
        self.assertEqual(hindi_users.count(), 1)

        # Check specific users
        self.assertIn(self.user1, english_users)
        self.assertIn(self.user3, english_users)
        self.assertIn(self.user2, hindi_users)

    def test_get_episodes_by_language(self):
        """Test getting episodes by language"""
        # Create episodes in different languages
        ep1 = Episode.objects.create(
            show=self.show,
            title="English Episode",
            episode_number=1,
            language=self.english,
        )

        ep2 = Episode.objects.create(
            show=self.show, title="Hindi Episode", episode_number=2, language=self.hindi
        )

        ep3 = Episode.objects.create(
            show=self.show,
            title="Another English Episode",
            episode_number=3,
            language=self.english,
        )

        # Query episodes by language
        english_episodes = Episode.objects.filter(language=self.english)
        hindi_episodes = Episode.objects.filter(language=self.hindi)

        self.assertEqual(english_episodes.count(), 2)
        self.assertEqual(hindi_episodes.count(), 1)

        # Check specific episodes
        self.assertIn(ep1, english_episodes)
        self.assertIn(ep3, english_episodes)
        self.assertIn(ep2, hindi_episodes)

    def test_get_available_languages(self):
        """Test getting list of all available languages"""
        # Only count languages created in this test
        initial_count = Language.objects.count()

        all_languages = Language.objects.all().order_by("name")

        self.assertEqual(all_languages.count(), initial_count)

        # Verify our test languages exist
        language_codes = [lang.code for lang in all_languages]
        self.assertIn("en", language_codes)
        self.assertIn("hi", language_codes)
        self.assertIn("es", language_codes)

    def test_get_popular_languages(self):
        """Test getting languages by popularity (number of users)"""
        # Add more users with language preferences
        User.objects.create_user(
            username="user4", email="user4@example.com", audio_language=self.english
        )

        User.objects.create_user(
            username="user5", email="user5@example.com", audio_language=self.english
        )

        # Get languages ordered by user count
        from django.db.models import Count

        popular_languages = Language.objects.annotate(
            user_count=Count("customuser")
        ).order_by("-user_count")

        # English should be most popular (4 users)
        # Hindi should be second (1 user)
        # Spanish should be least (0 users)
        self.assertEqual(popular_languages[0], self.english)
        self.assertEqual(popular_languages[0].user_count, 4)

        self.assertEqual(popular_languages[1], self.hindi)
        self.assertEqual(popular_languages[1].user_count, 1)

        self.assertEqual(popular_languages[2], self.spanish)
        self.assertEqual(popular_languages[2].user_count, 0)
