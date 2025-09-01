# KadhaiShorts Backend Test Makefile
# Usage: make <target>

.PHONY: help test test-unit test-integration test-functional test-coverage clean-test

# Default target
help:
	@echo "KadhaiShorts Backend Test Commands"
	@echo "=================================="
	@echo ""
	@echo "Test Commands:"
	@echo "  test              - Run all tests"
	@echo "  test-unit         - Run unit tests only"
	@echo "  test-integration  - Run integration tests only"
	@echo "  test-functional   - Run functional tests only"
	@echo "  test-coverage     - Run tests with coverage report"
	@echo "  test-fast         - Run tests with fail-fast option"
	@echo ""
	@echo "Module-specific Tests:"
	@echo "  test-user         - Run user management tests"
	@echo "  test-content      - Run content management tests"
	@echo "  test-payment      - Run payment integration tests"
	@echo "  test-streaming    - Run video streaming tests"
	@echo "  test-api          - Run API integration tests"
	@echo "  test-security     - Run security tests"
	@echo ""
	@echo "Utility Commands:"
	@echo "  clean-test        - Clean test artifacts"
	@echo "  test-list         - List all available test categories"
	@echo ""

# Run all tests
test:
	@echo "Running all tests..."
	python tests/run_tests.py all

# Run unit tests
test-unit:
	@echo "Running unit tests..."
	python tests/run_tests.py unit

# Run integration tests
test-integration:
	@echo "Running integration tests..."
	python tests/run_tests.py integration

# Run functional tests
test-functional:
	@echo "Running functional tests..."
	python tests/run_tests.py functional

# Run tests with coverage
test-coverage:
	@echo "Running tests with coverage analysis..."
	python tests/run_tests.py all --coverage

# Run tests with fail-fast
test-fast:
	@echo "Running tests with fail-fast..."
	python tests/run_tests.py all --failfast

# Module-specific test targets
test-user:
	@echo "Running user management tests..."
	python tests/run_tests.py user_management

test-content:
	@echo "Running content management tests..."
	python tests/run_tests.py contents

test-payment:
	@echo "Running payment integration tests..."
	python tests/run_tests.py payment

test-streaming:
	@echo "Running video streaming tests..."
	python tests/run_tests.py video_streaming

test-api:
	@echo "Running API integration tests..."
	python tests/run_tests.py api

test-security:
	@echo "Running security tests..."
	python tests/run_tests.py security

test-cloudflare:
	@echo "Running Cloudflare integration tests..."
	python tests/run_tests.py cloudflare

# Utility targets
clean-test:
	@echo "Cleaning test artifacts..."
	find . -name "*.pyc" -delete
	find . -name "__pycache__" -type d -exec rm -rf {} + 2>/dev/null || true
	rm -rf htmlcov/
	rm -f .coverage
	rm -rf test-results/
	@echo "Test artifacts cleaned."

test-list:
	@echo "Available test categories:"
	python tests/run_tests.py --list

# Django management commands
migrate-test:
	@echo "Running test database migrations..."
	python manage.py migrate --settings=core.settings

shell-test:
	@echo "Opening Django shell with test settings..."
	python manage.py shell --settings=core.settings

# Pytest alternatives (if pytest is preferred)
pytest:
	@echo "Running tests with pytest..."
	pytest tests/

pytest-unit:
	@echo "Running unit tests with pytest..."
	pytest tests/unit/ -m unit

pytest-integration:
	@echo "Running integration tests with pytest..."
	pytest tests/integration/ -m integration

pytest-functional:
	@echo "Running functional tests with pytest..."
	pytest tests/functional/ -m functional

# CI/CD targets
ci-test:
	@echo "Running CI test suite..."
	python tests/run_tests.py all --coverage --failfast

# Development helpers
test-watch:
	@echo "Running tests in watch mode (requires pytest-watch)..."
	ptw -- tests/

install-test-deps:
	@echo "Installing test dependencies..."
	pip install pytest pytest-django pytest-cov pytest-watch coverage

# Debugging targets
test-debug:
	@echo "Running tests with debug output..."
	python tests/run_tests.py all --verbosity=3

test-keepdb:
	@echo "Running tests with keepdb option..."
	python tests/run_tests.py all --keepdb
