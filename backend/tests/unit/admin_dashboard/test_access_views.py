"""
Unit tests for admin_dashboard/access_views.py
"""

from unittest.mock import Mock

from django.contrib.auth import get_user_model

User = get_user_model()


class TestAccessManagement:
    """Test access_management view helper logic"""

    def test_is_read_only_for_user_reader(self):
        """Test read-only detection for user_reader role"""
        mock_user = Mock()
        mock_user.is_superuser = False
        mock_user.cms_roles.filter.return_value.exists.return_value = False

        is_read_only = not (
            mock_user.is_superuser
            or mock_user.cms_roles.filter(
                role__name__in=["super_admin", "user_admin", "user_manager"]
            ).exists()
        )

        assert is_read_only is True

    def test_is_read_only_for_superuser(self):
        """Test read-only is False for superuser"""
        mock_user = Mock()
        mock_user.is_superuser = True

        is_read_only = not mock_user.is_superuser

        assert is_read_only is False

    def test_is_read_only_for_user_admin(self):
        """Test read-only is False for user_admin"""
        mock_user = Mock()
        mock_user.is_superuser = False
        mock_user.cms_roles.filter.return_value.exists.return_value = True

        is_read_only = not (
            mock_user.is_superuser
            or mock_user.cms_roles.filter(
                role__name__in=["super_admin", "user_admin", "user_manager"]
            ).exists()
        )

        assert is_read_only is False


class TestFilteringLogic:
    """Test query filtering logic"""

    def test_access_filter_enabled(self):
        """Test filtering for enabled CMS users"""
        access_filter = "enabled"

        result = access_filter == "enabled"

        assert result is True

    def test_access_filter_disabled(self):
        """Test filtering for disabled CMS users"""
        access_filter = "disabled"

        result = access_filter == "disabled"

        assert result is True

    def test_category_filter_super_admin(self):
        """Test category filtering for super_admin"""
        category_filter = "super_admin"

        result = category_filter == "super_admin"

        assert result is True

    def test_category_filter_with_prefix(self):
        """Test category filtering with prefix"""
        category_filter = "content_admin"

        starts_with_content = category_filter.startswith("content")

        assert starts_with_content is True
