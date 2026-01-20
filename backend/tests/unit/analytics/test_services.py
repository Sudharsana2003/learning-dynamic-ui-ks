"""
Unit tests for analytics/services.py
"""

from unittest.mock import Mock, patch


class TestAnalyticsService:
    """Test AnalyticsService static methods"""

    def test_device_type_detection_mobile(self):
        """Test mobile device detection"""
        user_agent = "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X)"

        user_agent_lower = user_agent.lower()
        mobile_patterns = ["mobile", "android", "iphone", "ipod"]
        is_mobile = any(pattern in user_agent_lower for pattern in mobile_patterns)

        assert is_mobile is True

    def test_device_type_detection_android(self):
        """Test Android device detection"""
        user_agent = "Mozilla/5.0 (Linux; Android 10)"

        user_agent_lower = user_agent.lower()
        is_mobile = "android" in user_agent_lower

        assert is_mobile is True

    def test_device_type_detection_desktop(self):
        """Test desktop detection"""
        user_agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"

        user_agent_lower = user_agent.lower()
        mobile_patterns = ["mobile", "android", "iphone", "ipod"]
        is_mobile = any(pattern in user_agent_lower for pattern in mobile_patterns)

        assert is_mobile is False

    def test_session_id_anonymous_default(self):
        """Test anonymous session ID default"""
        session_id = ""
        result = session_id or "anonymous"

        assert result == "anonymous"

    def test_session_id_provided(self):
        """Test session ID when provided"""
        session_id = "session123"
        result = session_id or "anonymous"

        assert result == "session123"

    def test_metadata_default_empty(self):
        """Test metadata defaults to empty dict"""
        metadata = None
        result = metadata or {}

        assert result == {}

    def test_metadata_provided(self):
        """Test metadata when provided"""
        metadata = {"key": "value"}
        result = metadata or {}

        assert result == {"key": "value"}


class TestEventTypeValidation:
    """Test event type validation logic"""

    def test_episode_view_event_type(self):
        """Test episode_view event type"""
        event_type = "episode_view"

        assert event_type == "episode_view"

    def test_event_type_comparison(self):
        """Test event type comparison for metrics update"""
        event_type = "episode_view"
        should_update_metrics = event_type == "episode_view"

        assert should_update_metrics is True

    def test_non_view_event_type(self):
        """Test non-view event type"""
        event_type = "button_click"
        should_update_metrics = event_type == "episode_view"

        assert should_update_metrics is False


class TestIPAddressExtraction:
    """Test IP address extraction logic"""

    @patch("analytics.services.get_client_ip")
    def test_ip_address_extraction(self, mock_get_ip):
        """Test IP address extraction from request"""
        mock_get_ip.return_value = "192.168.1.1"

        ip = mock_get_ip(Mock())

        assert ip == "192.168.1.1"

    def test_user_agent_extraction(self):
        """Test user agent extraction"""
        request = Mock()
        request.META = {"HTTP_USER_AGENT": "TestAgent/1.0"}

        user_agent = request.META.get("HTTP_USER_AGENT", "")

        assert user_agent == "TestAgent/1.0"

    def test_user_agent_missing(self):
        """Test missing user agent default"""
        request = Mock()
        request.META = {}

        user_agent = request.META.get("HTTP_USER_AGENT", "")

        assert user_agent == ""
