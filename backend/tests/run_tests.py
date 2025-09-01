#!/usr/bin/env python
"""
Test runner script for KadhaiShorts backend tests.

Usage:
    python run_tests.py                    # Run all tests
    python run_tests.py unit              # Run only unit tests
    python run_tests.py integration       # Run only integration tests
    python run_tests.py functional        # Run only functional tests
    python run_tests.py user_management   # Run user management tests
    python run_tests.py --coverage        # Run with coverage report
    python run_tests.py --help            # Show help
"""

import argparse
import os
import sys
import subprocess
from pathlib import Path

# Add backend directory to Python path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.append(str(backend_dir))

# Test categories and their corresponding paths
TEST_CATEGORIES = {
    'all': 'tests',
    'unit': 'tests.unit',
    'integration': 'tests.integration',
    'functional': 'tests.functional',
    'user_management': 'tests.unit.user_management',
    'contents': 'tests.unit.contents',
    'payment': 'tests.unit.payment_integration',
    'coin_management': 'tests.unit.coin_management',
    'video_streaming': 'tests.unit.video_streaming',
    'bookmark': 'tests.unit.bookmark',
    'episodes': 'tests.unit.episodes',
    'language': 'tests.unit.language',
    'notification': 'tests.unit.notification',
    'user_progress': 'tests.unit.user_progress',
    'wrappers': 'tests.unit.wrappers',
    'api': 'tests.integration.api',
    'cloudflare': 'tests.integration.cloudflare',
    'security': 'tests.integration.security',
    'server': 'tests.functional.server',
    'streaming': 'tests.functional.streaming',
}


def run_tests(category='all', coverage=False, verbosity=2, failfast=False, keepdb=False):
    """Run tests for specified category"""

    # Validate category
    if category not in TEST_CATEGORIES:
        print(f"Error: Unknown test category '{category}'")
        print(f"Available categories: {', '.join(TEST_CATEGORIES.keys())}")
        return 1

    # Set Django settings
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')

    # Build command
    if coverage:
        cmd = ['coverage', 'run', '--source=.', 'manage.py', 'test']
    else:
        cmd = ['python', 'manage.py', 'test']

    # Add test path
    test_path = TEST_CATEGORIES[category]
    cmd.append(test_path)

    # Add verbosity
    cmd.extend(['-v', str(verbosity)])

    # Add other options
    if failfast:
        cmd.append('--failfast')

    if keepdb:
        cmd.append('--keepdb')

    print(f"Running tests for category: {category}")
    print(f"Command: {' '.join(cmd)}")
    print("-" * 60)

    # Run tests
    try:
        result = subprocess.run(cmd, cwd=backend_dir, check=False)

        # Generate coverage report if coverage was used
        if coverage and result.returncode == 0:
            print("\n" + "=" * 60)
            print("COVERAGE REPORT")
            print("=" * 60)
            subprocess.run(['coverage', 'report'], cwd=backend_dir)

            print("\nGenerating HTML coverage report...")
            subprocess.run(['coverage', 'html'], cwd=backend_dir)
            print("HTML coverage report generated in 'htmlcov/' directory")

        return result.returncode

    except KeyboardInterrupt:
        print("\nTests interrupted by user")
        return 130
    except Exception as e:
        print(f"Error running tests: {e}")
        return 1


def list_categories():
    """List all available test categories"""
    print("Available test categories:")
    print("=" * 40)

    for category, path in TEST_CATEGORIES.items():
        if category == 'all':
            print(f"  {category:<20} - Run all tests")
        elif path.startswith('tests.unit'):
            print(f"  {category:<20} - Unit tests: {path}")
        elif path.startswith('tests.integration'):
            print(f"  {category:<20} - Integration tests: {path}")
        elif path.startswith('tests.functional'):
            print(f"  {category:<20} - Functional tests: {path}")


def main():
    parser = argparse.ArgumentParser(
        description='Run KadhaiShorts backend tests',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__
    )

    parser.add_argument(
        'category',
        nargs='?',
        default='all',
        choices=TEST_CATEGORIES.keys(),
        help='Test category to run (default: all)'
    )

    parser.add_argument(
        '--coverage',
        action='store_true',
        help='Run tests with coverage analysis'
    )

    parser.add_argument(
        '--verbosity', '-v',
        type=int,
        choices=[0, 1, 2, 3],
        default=2,
        help='Verbosity level (default: 2)'
    )

    parser.add_argument(
        '--failfast',
        action='store_true',
        help='Stop on first test failure'
    )

    parser.add_argument(
        '--keepdb',
        action='store_true',
        help='Keep test database after tests'
    )

    parser.add_argument(
        '--list',
        action='store_true',
        help='List available test categories'
    )

    args = parser.parse_args()

    if args.list:
        list_categories()
        return 0

    return run_tests(
        category=args.category,
        coverage=args.coverage,
        verbosity=args.verbosity,
        failfast=args.failfast,
        keepdb=args.keepdb
    )


if __name__ == '__main__':
    sys.exit(main())
