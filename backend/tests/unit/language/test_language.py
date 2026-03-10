from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.test import TestCase

from contents.models import Genre, Show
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
            Language.objects.update_or_create(code="hi", defaults={"name": "हिंदी"})[0],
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
        self.hindi = Language.objects.get_or_create(
            code="hi", defaults={"name": "Hindi"}
        )[0]

        self.user = User.objects.create_user(
            username="testuser", email="test@example.com"
        )

        self.genre = Genre.objects.create(name="Action")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)

    def test_user_audio_language_relationship(self):
        """Test user can have an audio language preference via UserPreference"""
        # Set user's audio language via preference
        pref = self.user.pref
        pref.audio_language = self.english
        pref.save()

        # Retrieve and verify
        updated_user = User.objects.select_related("preference").get(id=self.user.id)
        self.assertEqual(updated_user.preference.audio_language, self.english)
        self.assertEqual(updated_user.preference.audio_language.code, "en")

    def test_language_deletion_with_set_null(self):
        """Test that deleting a language sets related fields to null"""
        # Create user with language preference
        pref = self.user.pref
        pref.audio_language = self.english
        pref.save()

        # Delete the language
        self.english.delete()

        # Refresh from database
        pref.refresh_from_db()

        # Related fields should be set to null
        self.assertIsNone(pref.audio_language)

    def test_multiple_users_same_language_preference(self):
        """Test multiple users can have the same language preference"""
        user2 = User.objects.create_user(
            username="testuser2", email="test2@example.com"
        )

        # Both users prefer English
        self.user.pref.audio_language = self.english
        self.user.pref.save()

        user2.pref.audio_language = self.english
        user2.pref.save()

        # Both should have same language preference
        self.assertEqual(self.user.pref.audio_language, user2.pref.audio_language)

        # Language should be referenced by multiple users via UserPreference
        from user_management.models import UserPreference

        english_users = UserPreference.objects.filter(audio_language=self.english)
        self.assertEqual(english_users.count(), 2)


class LanguageQueryTest(TestCase):
    """Test common language-related queries via UserPreference"""

    @patch("payment_integration.revenuecat_service.revenuecat_service.create_user")
    def setUp(self, mock_create_user):
        mock_create_user.return_value = True

        # Create multiple languages
        self.english = Language.objects.create(code="en", name="English")
        self.hindi = Language.objects.get_or_create(
            code="hi", defaults={"name": "Hindi"}
        )[0]
        self.spanish = Language.objects.create(code="es", name="Spanish")

        # Create test data
        self.genre = Genre.objects.create(name="Action")
        self.show = Show.objects.create(title="Test Show", genre=self.genre)

        # Create users and set language preferences via UserPreference
        self.user1 = User.objects.create_user(
            username="user1", email="user1@example.com"
        )
        self.user1.pref.audio_language = self.english
        self.user1.pref.save()

        self.user2 = User.objects.create_user(
            username="user2", email="user2@example.com"
        )
        self.user2.pref.audio_language = self.hindi
        self.user2.pref.save()

        self.user3 = User.objects.create_user(
            username="user3", email="user3@example.com"
        )
        self.user3.pref.audio_language = self.english
        self.user3.pref.save()

    def test_get_users_by_language_preference(self):
        """Test getting users by their language preference"""
        from user_management.models import UserPreference

        english_prefs = UserPreference.objects.filter(audio_language=self.english)
        hindi_prefs = UserPreference.objects.filter(audio_language=self.hindi)

        self.assertEqual(english_prefs.count(), 2)
        self.assertEqual(hindi_prefs.count(), 1)

        english_user_ids = english_prefs.values_list("user_id", flat=True)
        self.assertIn(self.user1.id, english_user_ids)
        self.assertIn(self.user3.id, english_user_ids)

        hindi_user_ids = hindi_prefs.values_list("user_id", flat=True)
        self.assertIn(self.user2.id, hindi_user_ids)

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
        from django.db.models import Count

        # Add more users with language preferences
        user4 = User.objects.create_user(username="user4", email="user4@example.com")
        user4.pref.audio_language = self.english
        user4.pref.save()

        user5 = User.objects.create_user(username="user5", email="user5@example.com")
        user5.pref.audio_language = self.english
        user5.pref.save()

        # Get languages ordered by user count via UserPreference
        test_language_ids = [self.english.id, self.hindi.id, self.spanish.id]
        popular_languages = (
            Language.objects.filter(id__in=test_language_ids)
            .annotate(user_count=Count("preferred_audio_by"))
            .order_by("-user_count", "name")
        )

        # English should be most popular (4 users)
        # Hindi should be second (1 user)
        # Spanish should be least (0 users)
        self.assertEqual(popular_languages[0], self.english)
        self.assertEqual(popular_languages[0].user_count, 4)

        self.assertEqual(popular_languages[1], self.hindi)
        self.assertEqual(popular_languages[1].user_count, 1)

        self.assertEqual(popular_languages[2], self.spanish)
        self.assertEqual(popular_languages[2].user_count, 0)
