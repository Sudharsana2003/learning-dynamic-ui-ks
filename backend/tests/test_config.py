"""
Test configuration and utilities for KadhaiShorts backend tests.
"""

import os

import django
from django.conf import settings
from django.test.utils import get_runner


class TestConfig:
    """Configuration class for test execution"""

    # Test discovery patterns
    TEST_PATTERNS = {
        "unit": "tests.unit.*",
        "integration": "tests.integration.*",
        "functional": "tests.functional.*",
    }

    # Module-specific test patterns
    MODULE_PATTERNS = {
        "user_management": "tests.unit.user_management.*",
        "contents": "tests.unit.contents.*",
        "payment": "tests.unit.payment_integration.*",
        "coin_management": "tests.unit.coin_management.*",
        "video_streaming": "tests.unit.video_streaming.*",
        "api": "tests.integration.api.*",
        "cloudflare": "tests.integration.cloudflare.*",
        "security": "tests.integration.security.*",
    }


def setup_test_environment():
    """Setup Django test environment"""
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")
    django.setup()


def run_tests(pattern=None, verbosity=2, keepdb=False):
    """
    Run tests with specified pattern

    Args:
        pattern (str): Test pattern to run (from TEST_PATTERNS or MODULE_PATTERNS)
        verbosity (int): Verbosity level (0-3)
        keepdb (bool): Keep test database after run
    """
    setup_test_environment()

    TestRunner = get_runner(settings)
    test_runner = TestRunner(verbosity=verbosity, keepdb=keepdb)

    if pattern:
        if pattern in TestConfig.TEST_PATTERNS:
            test_labels = [TestConfig.TEST_PATTERNS[pattern]]
        elif pattern in TestConfig.MODULE_PATTERNS:
            test_labels = [TestConfig.MODULE_PATTERNS[pattern]]
        else:
            test_labels = [pattern]
    else:
        test_labels = ["tests"]

    return test_runner.run_tests(test_labels)


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 1:
        pattern = sys.argv[1]
    else:
        pattern = None

    failures = run_tests(pattern)
    sys.exit(bool(failures))
