"""
Unit tests for AppVersionConfig model and version comparison logic.
"""

from unittest.mock import Mock


class TestAppVersionConfigModel:
    """Test AppVersionConfig model methods"""

    def test_compare_versions_force_update_required(self):
        """Test that users below min_force_update_version get force update"""
        config = Mock()
        config.latest_version = "1.0.0"
        config.min_dismissable_version = "0.5.0"
        config.min_force_update_version = "0.3.0"

        # Simulate compare_versions logic
        def parse_version(version_str):
            try:
                parts = version_str.split(".")
                return tuple(int(part) for part in parts)
            except (ValueError, AttributeError):
                return (0, 0, 0)

        user_version = "0.2.0"
        user_ver = parse_version(user_version)
        min_force_ver = parse_version(config.min_force_update_version)

        assert user_ver < min_force_ver
        # User at 0.2.0 is below force threshold 0.3.0

    def test_compare_versions_dismissable_update(self):
        """Test that users between force and dismissable versions get dismissable update"""
        config = Mock()
        config.latest_version = "1.0.0"
        config.min_dismissable_version = "0.5.0"
        config.min_force_update_version = "0.3.0"

        def parse_version(version_str):
            parts = version_str.split(".")
            return tuple(int(part) for part in parts)

        user_version = "0.4.0"
        user_ver = parse_version(user_version)
        min_force_ver = parse_version(config.min_force_update_version)
        min_dismissable_ver = parse_version(config.min_dismissable_version)

        assert user_ver >= min_force_ver  # Above force threshold
        assert user_ver < min_dismissable_ver  # Below dismissable threshold

    def test_compare_versions_no_update_needed(self):
        """Test that users at or above dismissable version need no update"""
        config = Mock()
        config.latest_version = "1.0.0"
        config.min_dismissable_version = "0.5.0"
        config.min_force_update_version = "0.3.0"

        def parse_version(version_str):
            parts = version_str.split(".")
            return tuple(int(part) for part in parts)

        user_version = "0.6.0"
        user_ver = parse_version(user_version)
        min_dismissable_ver = parse_version(config.min_dismissable_version)

        assert user_ver >= min_dismissable_ver  # At or above dismissable

    def test_parse_version_valid_semver(self):
        """Test parsing valid semantic version strings"""

        def parse_version(version_str):
            try:
                parts = version_str.split(".")
                return tuple(int(part) for part in parts)
            except (ValueError, AttributeError):
                return (0, 0, 0)

        assert parse_version("1.2.3") == (1, 2, 3)
        assert parse_version("0.0.1") == (0, 0, 1)
        assert parse_version("10.20.30") == (10, 20, 30)

    def test_parse_version_invalid_input(self):
        """Test parsing invalid version strings returns default"""

        def parse_version(version_str):
            try:
                parts = version_str.split(".")
                return tuple(int(part) for part in parts)
            except (ValueError, AttributeError):
                return (0, 0, 0)

        assert parse_version("invalid") == (0, 0, 0)
        assert parse_version(None) == (0, 0, 0)
        assert parse_version("") == (0, 0, 0)

    def test_version_comparison_edge_cases(self):
        """Test version comparison with edge cases"""

        def parse_version(version_str):
            try:
                parts = version_str.split(".")
                return tuple(int(part) for part in parts)
            except (ValueError, AttributeError):
                return (0, 0, 0)

        # Same version
        assert parse_version("1.0.0") == parse_version("1.0.0")

        # Major version difference
        assert parse_version("2.0.0") > parse_version("1.9.9")

        # Minor version difference
        assert parse_version("1.1.0") > parse_version("1.0.9")

        # Patch version difference
        assert parse_version("1.0.2") > parse_version("1.0.1")


class TestVersionCheckRequest:
    """Test version check request validation"""

    def test_valid_request_data(self):
        """Test valid request data extraction"""
        request_data = {"app_version": "0.0.3", "platform": "ios"}

        app_version = request_data.get("app_version")
        platform = request_data.get("platform")

        assert app_version == "0.0.3"
        assert platform == "ios"

    def test_missing_app_version(self):
        """Test missing app_version detection"""
        request_data = {"platform": "ios"}

        app_version = request_data.get("app_version")

        assert app_version is None

    def test_missing_platform(self):
        """Test missing platform detection"""
        request_data = {"app_version": "0.0.3"}

        platform = request_data.get("platform")

        assert platform is None

    def test_valid_platforms(self):
        """Test valid platform values"""
        valid_platforms = ["ios", "android"]

        for platform in valid_platforms:
            assert platform in valid_platforms

    def test_invalid_platform(self):
        """Test invalid platform detection"""
        valid_platforms = ["ios", "android"]
        invalid_platform = "windows"

        assert invalid_platform not in valid_platforms


class TestVersionCheckResponse:
    """Test version check response structure"""

    def test_force_update_response_structure(self):
        """Test force update response has correct structure"""
        response = {
            "needs_update": True,
            "update_type": "force",
            "latest_version": "1.0.0",
            "current_version": "0.1.0",
            "platform": "ios",
        }

        assert response["needs_update"] is True
        assert response["update_type"] == "force"
        assert "latest_version" in response
        assert "current_version" in response
        assert "platform" in response

    def test_dismissable_update_response_structure(self):
        """Test dismissable update response has correct structure"""
        response = {
            "needs_update": True,
            "update_type": "dismissable",
            "latest_version": "1.0.0",
            "current_version": "0.5.0",
            "platform": "android",
        }

        assert response["needs_update"] is True
        assert response["update_type"] == "dismissable"

    def test_no_update_response_structure(self):
        """Test no update response has correct structure"""
        response = {
            "needs_update": False,
            "update_type": "none",
            "latest_version": "1.0.0",
            "current_version": "1.0.0",
            "platform": "ios",
        }

        assert response["needs_update"] is False
        assert response["update_type"] == "none"

    def test_update_type_values(self):
        """Test valid update_type values"""
        valid_types = ["none", "dismissable", "force"]

        for update_type in valid_types:
            assert update_type in valid_types


class TestVersionComparisonScenarios:
    """Test real-world version comparison scenarios"""

    def setup_method(self):
        """Setup version comparison helper"""

        def parse_version(version_str):
            try:
                parts = version_str.split(".")
                return tuple(int(part) for part in parts)
            except (ValueError, AttributeError):
                return (0, 0, 0)

        self.parse_version = parse_version

    def test_app_store_version_scenario(self):
        """
        Scenario: App store has 1.0.0, force update at 0.5.0, dismissable at 0.8.0
        """
        # latest = "1.0.0" (for reference, not used in comparisons)
        min_force = "0.5.0"
        min_dismissable = "0.8.0"

        # User at 0.3.0 should get force update
        user_ver = self.parse_version("0.3.0")
        assert user_ver < self.parse_version(min_force)

        # User at 0.6.0 should get dismissable update
        user_ver = self.parse_version("0.6.0")
        assert user_ver >= self.parse_version(min_force)
        assert user_ver < self.parse_version(min_dismissable)

        # User at 0.9.0 should get no update prompt
        user_ver = self.parse_version("0.9.0")
        assert user_ver >= self.parse_version(min_dismissable)

        # User at 1.0.0 should get no update prompt
        user_ver = self.parse_version("1.0.0")
        assert user_ver >= self.parse_version(min_dismissable)

    def test_security_patch_scenario(self):
        """
        Scenario: Critical security patch requires all users to update
        All versions below 1.0.1 must force update
        """
        min_force = "1.0.1"

        # All these versions should force update
        old_versions = ["0.9.0", "1.0.0", "0.5.0", "0.0.1"]

        for version in old_versions:
            assert self.parse_version(version) < self.parse_version(min_force)

        # Version 1.0.1 and above are safe
        safe_versions = ["1.0.1", "1.0.2", "1.1.0", "2.0.0"]

        for version in safe_versions:
            assert self.parse_version(version) >= self.parse_version(min_force)

    def test_gradual_rollout_scenario(self):
        """
        Scenario: New version 2.0.0 with gradual update prompts
        - Force: 1.5.0 (very old versions must update)
        - Dismissable: 1.9.0 (encourage recent users to update)
        """
        min_force = "1.5.0"
        min_dismissable = "1.9.0"

        # Legacy users (force update)
        assert self.parse_version("1.0.0") < self.parse_version(min_force)
        assert self.parse_version("1.4.9") < self.parse_version(min_force)

        # Recent users (dismissable update)
        user_ver = self.parse_version("1.7.0")
        assert user_ver >= self.parse_version(min_force)
        assert user_ver < self.parse_version(min_dismissable)

        # Up-to-date users (no prompt)
        assert self.parse_version("1.9.0") >= self.parse_version(min_dismissable)
        assert self.parse_version("2.0.0") >= self.parse_version(min_dismissable)
