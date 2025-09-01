"""
Pytest configuration file for KadhaiShorts backend tests.
"""

import os
import django
from django.conf import settings
from django.test.utils import get_runner
import pytest


def pytest_configure(config):
    """Configure pytest for Django."""
    import sys

    # Add the backend directory to Python path
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    if backend_dir not in sys.path:
        sys.path.append(backend_dir)

    # Set Django settings
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')

    # Setup Django
    django.setup()


@pytest.fixture(scope="session", autouse=True)
def django_db_setup():
    """Configure the test database."""
    settings.DATABASES['default'] = {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': ':memory:',
    }


@pytest.fixture
def api_client():
    """Provide DRF API client for testing."""
    from rest_framework.test import APIClient
    return APIClient()


@pytest.fixture
def authenticated_client(api_client, django_user_model):
    """Provide authenticated API client."""
    user = django_user_model.objects.create_user(
        username='testuser',
        email='test@example.com',
        password='testpass123'
    )
    api_client.force_authenticate(user=user)
    return api_client, user


@pytest.fixture
def sample_user(django_user_model):
    """Create a sample user for testing."""
    return django_user_model.objects.create_user(
        username='sampleuser',
        email='sample@example.com',
        password='samplepass123'
    )


@pytest.fixture
def sample_language():
    """Create a sample language for testing."""
    from language.models import Language
    return Language.objects.create(code='en', name='English')


@pytest.fixture
def sample_genre():
    """Create a sample genre for testing."""
    from contents.models import Genre
    return Genre.objects.create(name='Drama')


@pytest.fixture
def sample_show(sample_genre):
    """Create a sample show for testing."""
    from contents.models import Show
    return Show.objects.create(
        title='Sample Show',
        genre=sample_genre,
        description='A sample show for testing'
    )


@pytest.fixture
def sample_episode(sample_show):
    """Create a sample episode for testing."""
    from contents.models import Episode
    return Episode.objects.create(
        show=sample_show,
        title='Sample Episode',
        episode_number=1,
        cloudflare_video_id='sample_video_id',
        processing_status='ready',
        is_active=True,
        coin_cost=10
    )


@pytest.fixture
def sample_coin_package():
    """Create a sample coin package for testing."""
    from payment_integration.models import CoinPackage
    return CoinPackage.objects.create(
        name='Basic Package',
        coins=100,
        price=9.99,
        currency='USD',
        bonus_coins=10,
        is_active=True
    )


# Markers for test categorization
pytest.register_assert_rewrite('tests')


def pytest_collection_modifyitems(config, items):
    """Automatically mark tests based on their location."""
    for item in items:
        # Mark based on test file location
        if 'unit' in str(item.fspath):
            item.add_marker(pytest.mark.unit)
        elif 'integration' in str(item.fspath):
            item.add_marker(pytest.mark.integration)
        elif 'functional' in str(item.fspath):
            item.add_marker(pytest.mark.functional)

        # Mark specific test types
        if 'cloudflare' in str(item.fspath):
            item.add_marker(pytest.mark.cloudflare)
        if 'payment' in str(item.fspath):
            item.add_marker(pytest.mark.payment)
        if 'security' in str(item.fspath):
            item.add_marker(pytest.mark.security)
