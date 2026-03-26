"""
Pytest configuration file for KadhaiShorts backend tests.

pytest-django handles Django setup and database creation automatically.
Database configuration is determined by core/auto_settings.py based on environment.
"""

import pytest

# Database setup is handled by auto_settings.py based on environment:
# - CI (DJANGO_ENVIRONMENT=testing + DATABASE_URL): Uses PostgreSQL
# - Local (no DATABASE_URL): Uses SQLite in-memory
# pytest-django handles test database creation and migrations automatically


@pytest.fixture
def api_client():
    """Provide DRF API client for testing."""
    from rest_framework.test import APIClient

    return APIClient()


@pytest.fixture
def authenticated_client(api_client, django_user_model):
    """Provide authenticated API client."""
    user = django_user_model.objects.create_user(
        username="testuser", email="test@example.com", password="testpass123"
    )
    api_client.force_authenticate(user=user)
    return api_client, user


@pytest.fixture
def sample_user(django_user_model):
    """Create a sample user for testing."""
    return django_user_model.objects.create_user(
        username="sampleuser", email="sample@example.com", password="samplepass123"
    )


@pytest.fixture
def sample_language():
    """Create a sample language for testing."""
    from language.models import Language

    return Language.objects.create(code="en", name="English")


@pytest.fixture
def sample_genre():
    """Create a sample genre for testing."""
    from contents.models import Genre

    return Genre.objects.create(name="Drama")


@pytest.fixture
def sample_show(sample_genre):
    """Create a sample show for testing."""
    from contents.models import Show

    return Show.objects.create(
        title="Sample Show", genre=sample_genre, description="A sample show for testing"
    )


@pytest.fixture
def sample_episode(sample_show):
    """Create a sample episode for testing."""
    from contents.models import Episode

    return Episode.objects.create(
        show=sample_show,
        title="Sample Episode",
        episode_number=1,
        cloudflare_video_id="sample_video_id",
        processing_status="ready",
        is_active=True,
        coin_cost=10,
    )


@pytest.fixture
def sample_coin_package():
    """Create a sample coin package (StoreProduct + CoinProductConfig) for testing."""
    from payment_integration.models import CoinProductConfig, StoreProduct

    product = StoreProduct.objects.create(
        product_id="basic_package",
        product_type="coin_package",
        name="Basic Package",
        price=9.99,
        currency="USD",
        is_active=True,
    )
    CoinProductConfig.objects.create(
        store_product=product,
        coins=100,
        bonus_coins=10,
    )
    return product


@pytest.fixture(autouse=True, scope="function")
def clear_cache():
    """Clear Django cache between tests to prevent stale cached responses."""
    from django.core.cache import cache

    cache.clear()
    yield
    cache.clear()


@pytest.fixture(autouse=True, scope="function")
def enable_coin_system(db):
    """
    Enable coin system feature flag for all tests by default.

    This fixture runs automatically for every test that uses the database.
    Tests that need to verify coin-disabled behavior can override by patching
    is_coin_system_enabled() to return False.

    Fixes: Tests were failing with 403 errors because coin system was disabled
    by default (no feature flag in test database).
    """
    from core.models import FeatureFlag

    flag, created = FeatureFlag.objects.get_or_create(
        key="enable_coin_system",
        defaults={
            "enabled": True,
            "scope": "global",
            "description": "Enable coin-based monetization (test default)",
            "allow_posthog_override": False,
        },
    )

    # Ensure it's enabled even if it already exists
    if not flag.enabled:
        flag.enabled = True
        flag.save()

    return flag


# Markers for test categorization
pytest.register_assert_rewrite("tests")


def pytest_collection_modifyitems(config, items):
    """Automatically mark tests based on their location."""
    for item in items:
        # Mark based on test file location
        if "unit" in str(item.fspath):
            item.add_marker(pytest.mark.unit)
        elif "integration" in str(item.fspath):
            item.add_marker(pytest.mark.integration)
        elif "functional" in str(item.fspath):
            item.add_marker(pytest.mark.functional)

        # Mark specific test types
        if "cloudflare" in str(item.fspath):
            item.add_marker(pytest.mark.cloudflare)
        if "payment" in str(item.fspath):
            item.add_marker(pytest.mark.payment)
        if "security" in str(item.fspath):
            item.add_marker(pytest.mark.security)
