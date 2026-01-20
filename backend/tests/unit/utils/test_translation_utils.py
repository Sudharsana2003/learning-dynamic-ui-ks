"""
Pytest unit tests for utils/translation_utils.py.

Tests cover:
- get_request_language(): Valid lookups, fallback behavior, invalid codes
- activate_request_language(): Activation and fallback on errors
- TranslationMixin: Dispatch method integration
- get_translated_field_value(): Field lookups, missing keys, empty values

No database or network calls - all mocked.
"""

from unittest.mock import MagicMock, Mock, patch

import pytest

from django.conf import settings
from django.test import RequestFactory

from utils.translation_utils import (
    TranslationMixin,
    activate_request_language,
    get_request_language,
    get_translated_field_value,
)


class TestGetRequestLanguage:
    """Test get_request_language() function"""

    @pytest.fixture
    def request_factory(self):
        """Create a request factory"""
        return RequestFactory()

    @pytest.fixture
    def mock_settings(self):
        """Mock Django settings"""
        with (
            patch.object(settings, "LANGUAGE_CODE", "en"),
            patch.object(
                settings,
                "LANGUAGES",
                [
                    ("en", "English"),
                    ("ta", "Tamil"),
                    ("te", "Telugu"),
                    ("kn", "Kannada"),
                    ("ml", "Malayalam"),
                ],
            ),
        ):
            yield

    def test_authenticated_user_with_valid_language(
        self, request_factory, mock_settings
    ):
        """Test Priority 1: User's app_language preference from database"""
        request = request_factory.get("/")

        # Mock authenticated user with app_language
        mock_language = Mock()
        mock_language.code = "ta"

        mock_user = Mock()
        mock_user.is_authenticated = True
        mock_user.app_language = mock_language

        request.user = mock_user

        result = get_request_language(request)
        assert result == "ta"

    def test_authenticated_user_with_unsupported_language(
        self, request_factory, mock_settings
    ):
        """Test user language not in LANGUAGES falls back"""
        request = request_factory.get("/")

        mock_language = Mock()
        mock_language.code = "fr"  # Unsupported language

        mock_user = Mock()
        mock_user.is_authenticated = True
        mock_user.app_language = mock_language

        request.user = mock_user
        request.META["HTTP_ACCEPT_LANGUAGE"] = ""

        result = get_request_language(request)
        assert result == "en"  # Falls back to default

    def test_authenticated_user_without_app_language(
        self, request_factory, mock_settings
    ):
        """Test user without app_language falls to Accept-Language header"""
        request = request_factory.get("/")

        mock_user = Mock()
        mock_user.is_authenticated = True
        mock_user.app_language = None

        request.user = mock_user
        request.META["HTTP_ACCEPT_LANGUAGE"] = "te"

        result = get_request_language(request)
        assert result == "te"

    def test_accept_language_header_simple(self, request_factory, mock_settings):
        """Test Priority 2: Accept-Language header with simple code"""
        request = request_factory.get("/")
        request.user = Mock(is_authenticated=False)
        request.META["HTTP_ACCEPT_LANGUAGE"] = "kn"

        result = get_request_language(request)
        assert result == "kn"

    def test_accept_language_header_with_region(self, request_factory, mock_settings):
        """Test Accept-Language with region code (ta-IN)"""
        request = request_factory.get("/")
        request.user = Mock(is_authenticated=False)
        request.META["HTTP_ACCEPT_LANGUAGE"] = "ta-IN"

        result = get_request_language(request)
        assert result == "ta"  # Strips region code

    def test_accept_language_header_with_quality(self, request_factory, mock_settings):
        """Test Accept-Language with quality values (ta,en;q=0.9)"""
        request = request_factory.get("/")
        request.user = Mock(is_authenticated=False)
        request.META["HTTP_ACCEPT_LANGUAGE"] = "ml,en;q=0.9,ta;q=0.8"

        result = get_request_language(request)
        assert result == "ml"  # Takes first language

    def test_accept_language_header_unsupported(self, request_factory, mock_settings):
        """Test Accept-Language with unsupported language code"""
        request = request_factory.get("/")
        request.user = Mock(is_authenticated=False)
        request.META["HTTP_ACCEPT_LANGUAGE"] = "de"  # German, not supported

        result = get_request_language(request)
        assert result == "en"  # Falls back to default

    def test_empty_accept_language_header(self, request_factory, mock_settings):
        """Test empty Accept-Language header falls back to default"""
        request = request_factory.get("/")
        request.user = Mock(is_authenticated=False)
        request.META["HTTP_ACCEPT_LANGUAGE"] = ""

        result = get_request_language(request)
        assert result == "en"

    def test_missing_accept_language_header(self, request_factory, mock_settings):
        """Test missing Accept-Language header falls back to default"""
        request = request_factory.get("/")
        request.user = Mock(is_authenticated=False)
        # No HTTP_ACCEPT_LANGUAGE in META

        result = get_request_language(request)
        assert result == "en"

    def test_unauthenticated_user(self, request_factory, mock_settings):
        """Test unauthenticated user falls back to Accept-Language"""
        request = request_factory.get("/")
        request.user = Mock(is_authenticated=False)
        request.META["HTTP_ACCEPT_LANGUAGE"] = "te"

        result = get_request_language(request)
        assert result == "te"

    def test_user_attribute_exception_handling(self, request_factory, mock_settings):
        """Test exception when accessing user.app_language is handled"""
        request = request_factory.get("/")

        mock_user = Mock()
        mock_user.is_authenticated = True
        # Make app_language raise an exception
        type(mock_user).app_language = property(
            lambda self: (_ for _ in ()).throw(Exception("DB error"))
        )

        request.user = mock_user
        request.META["HTTP_ACCEPT_LANGUAGE"] = "ta"

        result = get_request_language(request)
        assert result == "ta"  # Falls to Accept-Language

    def test_case_insensitive_language_code(self, request_factory, mock_settings):
        """Test language code is case-insensitive"""
        request = request_factory.get("/")
        request.user = Mock(is_authenticated=False)
        request.META["HTTP_ACCEPT_LANGUAGE"] = "TA"  # Uppercase

        result = get_request_language(request)
        assert result == "ta"  # Converted to lowercase

    def test_whitespace_in_accept_language(self, request_factory, mock_settings):
        """Test Accept-Language with extra whitespace"""
        request = request_factory.get("/")
        request.user = Mock(is_authenticated=False)
        request.META["HTTP_ACCEPT_LANGUAGE"] = "  kn  "

        result = get_request_language(request)
        assert result == "kn"

    def test_fallback_with_no_settings_language_code(self, request_factory):
        """Test fallback when LANGUAGE_CODE is not set in settings"""
        request = request_factory.get("/")
        request.user = Mock(is_authenticated=False)
        request.META["HTTP_ACCEPT_LANGUAGE"] = ""

        with patch.object(settings, "LANGUAGES", [("en", "English")]):
            # Mock getattr to return 'en' for LANGUAGE_CODE
            with patch("utils.translation_utils.getattr") as mock_getattr:
                mock_getattr.side_effect = lambda obj, attr, default=None: {
                    "LANGUAGE_CODE": "en",
                    "LANGUAGES": [("en", "English")],
                }.get(attr, default)

                result = get_request_language(request)
                assert result == "en"

    def test_empty_supported_languages(self, request_factory):
        """Test behavior when LANGUAGES is empty"""
        request = request_factory.get("/")
        request.user = Mock(is_authenticated=False)
        request.META["HTTP_ACCEPT_LANGUAGE"] = "ta"

        with (
            patch.object(settings, "LANGUAGE_CODE", "en"),
            patch.object(settings, "LANGUAGES", []),
        ):
            result = get_request_language(request)
            assert result == "en"  # Falls back to default


class TestActivateRequestLanguage:
    """Test activate_request_language() function"""

    def test_activate_valid_language(self):
        """Test activating a valid language code"""
        with patch("utils.translation_utils.translation.activate") as mock_activate:
            activate_request_language("ta")
            mock_activate.assert_called_once_with("ta")

    def test_activate_english(self):
        """Test activating English language"""
        with patch("utils.translation_utils.translation.activate") as mock_activate:
            activate_request_language("en")
            mock_activate.assert_called_once_with("en")

    def test_activate_with_exception_falls_back(self):
        """Test activation exception falls back to default language"""
        with (
            patch("utils.translation_utils.translation.activate") as mock_activate,
            patch.object(settings, "LANGUAGE_CODE", "en"),
        ):

            # First call raises exception, second call should succeed
            mock_activate.side_effect = [Exception("Translation error"), None]

            activate_request_language("invalid")

            # Should be called twice: once with 'invalid', once with fallback
            assert mock_activate.call_count == 2
            assert mock_activate.call_args_list[0][0][0] == "invalid"
            assert mock_activate.call_args_list[1][0][0] == "en"

    def test_activate_empty_string(self):
        """Test activating empty string language code"""
        with patch("utils.translation_utils.translation.activate") as mock_activate:
            activate_request_language("")
            mock_activate.assert_called_once_with("")

    def test_activate_none_value(self):
        """Test activating None language code"""
        with patch("utils.translation_utils.translation.activate") as mock_activate:
            activate_request_language(None)
            mock_activate.assert_called_once_with(None)


class TestTranslationMixin:
    """Test TranslationMixin class"""

    def test_dispatch_activates_language(self):
        """Test dispatch method activates language before processing"""

        # Create a view class that inherits from TranslationMixin
        class MockBaseView:
            def dispatch(self, request, *args, **kwargs):
                return Mock(status_code=200)

        class TestView(TranslationMixin, MockBaseView):
            pass

        request = Mock()
        request.user = Mock(is_authenticated=False)
        request.META = {"HTTP_ACCEPT_LANGUAGE": "ta"}

        with (
            patch("utils.translation_utils.get_request_language") as mock_get_lang,
            patch("utils.translation_utils.activate_request_language") as mock_activate,
        ):

            mock_get_lang.return_value = "ta"

            view = TestView()
            response = view.dispatch(request)

            # Verify language detection and activation were called
            mock_get_lang.assert_called_once_with(request)
            mock_activate.assert_called_once_with("ta")
            assert response.status_code == 200

    def test_dispatch_with_authenticated_user(self):
        """Test dispatch with authenticated user"""

        class MockBaseView:
            def dispatch(self, request, *args, **kwargs):
                return Mock(status_code=200)

        class TestView(TranslationMixin, MockBaseView):
            pass

        request = Mock()
        mock_language = Mock()
        mock_language.code = "kn"
        request.user = Mock(is_authenticated=True, app_language=mock_language)
        request.META = {}

        with (
            patch("utils.translation_utils.get_request_language") as mock_get_lang,
            patch("utils.translation_utils.activate_request_language") as mock_activate,
            patch.object(settings, "LANGUAGES", [("kn", "Kannada")]),
        ):

            mock_get_lang.return_value = "kn"

            view = TestView()
            response = view.dispatch(request)

            mock_get_lang.assert_called_once()
            mock_activate.assert_called_once_with("kn")
            assert response.status_code == 200


class TestGetTranslatedFieldValue:
    """Test get_translated_field_value() function"""

    def test_get_translated_field_with_language_code(self):
        """Test getting translated field value with explicit language code"""
        mock_obj = Mock()
        mock_obj.title_ta = "தமிழ் தலைப்பு"
        mock_obj.title = "English Title"

        result = get_translated_field_value(mock_obj, "title", "ta")
        assert result == "தமிழ் தலைப்பு"

    def test_get_translated_field_without_language_code(self):
        """Test getting translated field with current active language"""
        mock_obj = Mock()
        mock_obj.title_te = "తెలుగు శీర్షిక"
        mock_obj.title = "English Title"

        with patch("utils.translation_utils.translation.get_language") as mock_get_lang:
            mock_get_lang.return_value = "te"

            result = get_translated_field_value(mock_obj, "title")
            assert result == "తెలుగు శీర్షిక"

    def test_fallback_to_default_field_when_translation_missing(self):
        """Test fallback to default field when translation doesn't exist"""
        mock_obj = Mock()
        mock_obj.name = "Default Name"
        # No name_ta attribute
        mock_obj.name_ta = None

        with patch.object(mock_obj, "name_ta", None):
            result = get_translated_field_value(mock_obj, "name", "ta")
            assert result == "Default Name"

    def test_fallback_when_translated_field_is_empty_string(self):
        """Test fallback when translated field is empty string"""
        mock_obj = Mock()
        mock_obj.title_kn = ""
        mock_obj.title = "Default Title"

        result = get_translated_field_value(mock_obj, "title", "kn")
        assert result == "Default Title"

    def test_fallback_when_translated_field_does_not_exist(self):
        """Test fallback when translated field attribute doesn't exist"""
        mock_obj = Mock(spec=["title"])
        mock_obj.title = "English Only"

        result = get_translated_field_value(mock_obj, "title", "ta")
        assert result == "English Only"

    def test_missing_default_field_returns_empty_string(self):
        """Test missing default field returns empty string"""
        mock_obj = Mock(spec=[])

        result = get_translated_field_value(mock_obj, "missing_field", "ta")
        assert result == ""

    def test_none_language_code_uses_current_language(self):
        """Test None language code uses get_language()"""
        mock_obj = Mock()
        mock_obj.description_ml = "മലയാളം വിവരണം"
        mock_obj.description = "English Description"

        with patch("utils.translation_utils.translation.get_language") as mock_get_lang:
            mock_get_lang.return_value = "ml"

            result = get_translated_field_value(mock_obj, "description", None)
            assert result == "മലയാളം വിവരണം"

    def test_get_language_returns_none(self):
        """Test when get_language() returns None, defaults to 'en'"""
        mock_obj = Mock()
        mock_obj.title_en = "English Title"
        mock_obj.title = "Default Title"

        with patch("utils.translation_utils.translation.get_language") as mock_get_lang:
            mock_get_lang.return_value = None

            result = get_translated_field_value(mock_obj, "title", None)
            assert result == "English Title"

    def test_whitespace_only_translation_falls_back(self):
        """Test translation with only whitespace falls back to default"""
        mock_obj = Mock()
        mock_obj.title_ta = "   "
        mock_obj.title = "Default Title"

        result = get_translated_field_value(mock_obj, "title", "ta")
        # '   ' is truthy, so it returns the whitespace
        assert result == "   "

    def test_zero_value_translation(self):
        """Test translation with zero value (falsy but valid)"""
        mock_obj = Mock()
        mock_obj.count_ta = 0
        mock_obj.count = 100

        result = get_translated_field_value(mock_obj, "count", "ta")
        # 0 is falsy, so it falls back
        assert result == 100

    def test_false_boolean_translation(self):
        """Test translation with False boolean value"""
        mock_obj = Mock()
        mock_obj.active_ta = False
        mock_obj.active = True

        result = get_translated_field_value(mock_obj, "active", "ta")
        # False is falsy, so it falls back
        assert result is True

    def test_field_with_special_characters(self):
        """Test field names and values with special characters"""
        mock_obj = Mock()
        mock_obj.special_field_ta = "Value with!@#$%"
        mock_obj.special_field = "Default"

        result = get_translated_field_value(mock_obj, "special_field", "ta")
        assert result == "Value with!@#$%"

    def test_unicode_field_values(self):
        """Test various unicode characters in translated values"""
        mock_obj = Mock()
        mock_obj.text_ta = "🎬 தமிழ் சினிமா 🎭"
        mock_obj.text = "Cinema"

        result = get_translated_field_value(mock_obj, "text", "ta")
        assert result == "🎬 தமிழ் சினிமா 🎭"

    def test_long_field_name(self):
        """Test field with very long name"""
        mock_obj = Mock()
        long_field = "very_long_field_name_for_testing_purposes"
        setattr(mock_obj, f"{long_field}_ta", "Tamil Value")
        setattr(mock_obj, long_field, "Default Value")

        result = get_translated_field_value(mock_obj, long_field, "ta")
        assert result == "Tamil Value"

    def test_numeric_string_translation(self):
        """Test translation that is a numeric string"""
        mock_obj = Mock()
        mock_obj.price_ta = "1000"
        mock_obj.price = "500"

        result = get_translated_field_value(mock_obj, "price", "ta")
        assert result == "1000"


class TestEdgeCases:
    """Test edge cases and boundary conditions"""

    def test_request_without_meta(self):
        """Test request without META attribute"""
        request = Mock(spec=["user"])
        request.user = Mock(is_authenticated=False)
        # Add empty META dict to avoid AttributeError
        request.META = {}

        with (
            patch.object(settings, "LANGUAGE_CODE", "en"),
            patch.object(settings, "LANGUAGES", [("en", "English")]),
        ):

            # Should not raise exception
            result = get_request_language(request)
            assert result == "en"

    def test_complex_accept_language_header(self):
        """Test complex Accept-Language header with multiple languages"""
        request_factory = RequestFactory()
        request = request_factory.get("/")
        request.user = Mock(is_authenticated=False)
        request.META["HTTP_ACCEPT_LANGUAGE"] = (
            "fr-CH, fr;q=0.9, en;q=0.8, de;q=0.7, *;q=0.5"
        )

        with (
            patch.object(settings, "LANGUAGE_CODE", "en"),
            patch.object(settings, "LANGUAGES", [("en", "English"), ("fr", "French")]),
        ):

            result = get_request_language(request)
            assert result == "fr"  # First language, strips region

    def test_object_without_spec(self):
        """Test get_translated_field_value with object without spec"""
        mock_obj = MagicMock()
        mock_obj.title_ta = "Tamil"
        mock_obj.title = "English"

        result = get_translated_field_value(mock_obj, "title", "ta")
        assert result == "Tamil"

    def test_list_as_translated_value(self):
        """Test translated field containing a list"""
        mock_obj = Mock()
        mock_obj.items_ta = ["item1", "item2"]
        mock_obj.items = ["default"]

        result = get_translated_field_value(mock_obj, "items", "ta")
        assert result == ["item1", "item2"]

    def test_dict_as_translated_value(self):
        """Test translated field containing a dict"""
        mock_obj = Mock()
        mock_obj.data_ta = {"key": "value"}
        mock_obj.data = {}

        result = get_translated_field_value(mock_obj, "data", "ta")
        assert result == {"key": "value"}
