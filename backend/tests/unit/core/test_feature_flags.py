"""
Unit tests for core/feature_flags.py
"""

from unittest.mock import Mock

import pytest

from django.conf import settings
from django.core.cache import cache
from django.test import TestCase, override_settings


# Check if we're using DummyCache (no actual caching) at module level
def _is_dummy_cache():
    """Check if DummyCache is being used"""
    # Check the class name directly
    cache_class_name = cache.__class__.__name__
    if "Dummy" in cache_class_name:
        return True

    # Also check settings as fallback
    try:
        backend = settings.CACHES.get("default", {}).get("BACKEND", "")
        if "dummy" in backend.lower():
            return True
    except Exception:
        pass

    return False


USING_DUMMY_CACHE = _is_dummy_cache()


class TestIsFeatureEnabled(TestCase):
    """Test is_feature_enabled function"""

    def setUp(self):
        """Set up test fixtures"""
        # Clear cache before each test
        from django.core.cache import cache

        cache.clear()

    @pytest.mark.skipif(
        USING_DUMMY_CACHE,
        reason="Test requires actual cache backend (DummyCache doesn't cache)",
    )
    def test_returns_cached_value(self):
        """Test that cached values are returned without DB query"""
        from django.core.cache import cache

        from core.feature_flags import _get_cache_key, is_feature_enabled

        # Pre-populate cache
        cache_key = _get_cache_key("cached_flag", "anonymous")
        cache.set(cache_key, True, 300)

        result = is_feature_enabled("cached_flag")

        # Should return cached value
        assert result is True

    @override_settings(DEMO_PHONE_NUMBER="+919999999999")
    def test_demo_only_scope_returns_true_for_demo_user(self):
        """Test that demo_only scope returns True for demo users"""
        from django.core.cache import cache

        from core.feature_flags import is_feature_enabled
        from core.models import FeatureFlag

        cache.clear()

        # Create a real flag in the database (with PostHog override disabled)
        flag = FeatureFlag.objects.create(
            key="demo_only_test_flag",
            enabled=True,
            scope=FeatureFlag.SCOPE_DEMO_ONLY,
            description="Test flag",
            allow_posthog_override=False,
        )

        # Create mock demo user
        mock_user = Mock()
        mock_user.phone_number = "+919999999999"
        mock_user.id = 1
        mock_user.is_authenticated = True

        result = is_feature_enabled("demo_only_test_flag", mock_user)

        assert result is True

        # Cleanup
        flag.delete()

    @override_settings(DEMO_PHONE_NUMBER="+919999999999")
    def test_demo_only_scope_returns_false_for_regular_user(self):
        """Test that demo_only scope returns False for non-demo users"""
        from django.core.cache import cache

        from core.feature_flags import is_feature_enabled
        from core.models import FeatureFlag

        cache.clear()

        # Create a real flag in the database
        flag = FeatureFlag.objects.create(
            key="demo_only_test_flag2",
            enabled=True,
            scope=FeatureFlag.SCOPE_DEMO_ONLY,
            description="Test flag",
            allow_posthog_override=False,
        )

        # Create mock regular user (not demo)
        mock_user = Mock()
        mock_user.phone_number = "+918888888888"
        mock_user.id = 2
        mock_user.is_authenticated = True

        result = is_feature_enabled("demo_only_test_flag2", mock_user)

        assert result is False

        # Cleanup
        flag.delete()

    @override_settings(DEMO_PHONE_NUMBER="+919999999999")
    def test_non_demo_scope_returns_true_for_regular_user(self):
        """Test that non_demo scope returns True for non-demo users"""
        from django.core.cache import cache

        from core.feature_flags import is_feature_enabled
        from core.models import FeatureFlag

        cache.clear()

        # Create a real flag in the database
        flag = FeatureFlag.objects.create(
            key="non_demo_test_flag",
            enabled=True,
            scope=FeatureFlag.SCOPE_NON_DEMO,
            description="Test flag",
            allow_posthog_override=False,
        )

        # Create mock regular user
        mock_user = Mock()
        mock_user.phone_number = "+918888888888"
        mock_user.id = 2
        mock_user.is_authenticated = True

        result = is_feature_enabled("non_demo_test_flag", mock_user)

        assert result is True

        # Cleanup
        flag.delete()

    @override_settings(DEMO_PHONE_NUMBER="+919999999999")
    def test_non_demo_scope_returns_false_for_demo_user(self):
        """Test that non_demo scope returns False for demo users"""
        from django.core.cache import cache

        from core.feature_flags import is_feature_enabled
        from core.models import FeatureFlag

        cache.clear()

        # Create a real flag in the database
        flag = FeatureFlag.objects.create(
            key="non_demo_test_flag2",
            enabled=True,
            scope=FeatureFlag.SCOPE_NON_DEMO,
            description="Test flag",
            allow_posthog_override=False,
        )

        # Create mock demo user
        mock_user = Mock()
        mock_user.phone_number = "+919999999999"
        mock_user.id = 1
        mock_user.is_authenticated = True

        result = is_feature_enabled("non_demo_test_flag2", mock_user)

        assert result is False

        # Cleanup
        flag.delete()

    def test_global_scope_returns_true_for_any_user(self):
        """Test that global scope returns True for any user"""
        from django.core.cache import cache

        from core.feature_flags import is_feature_enabled
        from core.models import FeatureFlag

        cache.clear()

        # Create a real flag in the database
        flag = FeatureFlag.objects.create(
            key="global_test_flag",
            enabled=True,
            scope=FeatureFlag.SCOPE_GLOBAL,
            description="Test flag",
            allow_posthog_override=False,
        )

        # Create mock user
        mock_user = Mock()
        mock_user.phone_number = "+918888888888"
        mock_user.id = 2
        mock_user.is_authenticated = True

        result = is_feature_enabled("global_test_flag", mock_user)

        assert result is True

        # Cleanup
        flag.delete()

    def test_global_scope_returns_true_for_anonymous(self):
        """Test that global scope returns True for anonymous user"""
        from django.core.cache import cache

        from core.feature_flags import is_feature_enabled
        from core.models import FeatureFlag

        cache.clear()

        # Create a real flag in the database
        flag = FeatureFlag.objects.create(
            key="global_anon_test_flag",
            enabled=True,
            scope=FeatureFlag.SCOPE_GLOBAL,
            description="Test flag",
            allow_posthog_override=False,
        )

        result = is_feature_enabled("global_anon_test_flag")

        assert result is True

        # Cleanup
        flag.delete()

    def test_disabled_flag_returns_false(self):
        """Test that disabled flags return False regardless of scope"""
        from django.core.cache import cache

        from core.feature_flags import is_feature_enabled
        from core.models import FeatureFlag

        cache.clear()

        # Create a disabled flag in the database
        flag = FeatureFlag.objects.create(
            key="disabled_test_flag",
            enabled=False,
            scope=FeatureFlag.SCOPE_GLOBAL,
            description="Test flag",
            allow_posthog_override=False,
        )

        result = is_feature_enabled("disabled_test_flag")

        assert result is False

        # Cleanup
        flag.delete()

    def test_missing_flag_returns_false(self):
        """Test that non-existent flags return False"""
        from django.core.cache import cache

        from core.feature_flags import is_feature_enabled

        cache.clear()

        result = is_feature_enabled("this_flag_does_not_exist")

        assert result is False


class TestIsDemoUser(TestCase):
    """Test _is_demo_user helper function"""

    @override_settings(DEMO_PHONE_NUMBER="+919999999999")
    def test_returns_true_for_demo_phone(self):
        """Test demo phone detection"""
        from core.feature_flags import _is_demo_user

        mock_user = Mock()
        mock_user.phone_number = "+919999999999"

        result = _is_demo_user(mock_user)

        assert result is True

    @override_settings(DEMO_PHONE_NUMBER="+919999999999")
    def test_returns_false_for_non_demo_phone(self):
        """Test non-demo phone detection"""
        from core.feature_flags import _is_demo_user

        mock_user = Mock()
        mock_user.phone_number = "+918888888888"

        result = _is_demo_user(mock_user)

        assert result is False

    def test_returns_false_for_none_user(self):
        """Test None user returns False"""
        from core.feature_flags import _is_demo_user

        result = _is_demo_user(None)

        assert result is False

    def test_returns_false_for_user_without_phone(self):
        """Test user without phone_number returns False"""
        from core.feature_flags import _is_demo_user

        mock_user = Mock(spec=[])  # No phone_number attribute

        result = _is_demo_user(mock_user)

        assert result is False


class TestCacheInvalidation(TestCase):
    """Test cache invalidation functionality"""

    @pytest.mark.skipif(
        USING_DUMMY_CACHE,
        reason="Test requires actual cache backend (DummyCache doesn't cache)",
    )
    def test_invalidate_increments_version(self):
        """Test that invalidate_feature_flag_cache increments version key"""
        from django.core.cache import cache

        from core.feature_flags import invalidate_feature_flag_cache

        version_key = "feature_flag_version:test_flag"

        # Set initial version
        cache.set(version_key, 5, 600)

        # Invalidate
        invalidate_feature_flag_cache("test_flag")

        # Version should be incremented
        new_version = cache.get(version_key)
        assert new_version == 6


class TestGetCacheKey(TestCase):
    """Test _get_cache_key helper function"""

    def test_builds_correct_cache_key(self):
        """Test cache key format"""
        from core.feature_flags import _get_cache_key

        key = _get_cache_key("my_flag", "user_123")

        assert key == "feature_flag:my_flag:user_123"

    def test_uses_anonymous_for_no_user(self):
        """Test anonymous user default"""
        from core.feature_flags import _get_cache_key

        key = _get_cache_key("my_flag")

        assert key == "feature_flag:my_flag:anonymous"
