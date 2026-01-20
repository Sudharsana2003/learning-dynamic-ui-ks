"""
Pytest unit tests for user_management signals.

Tests cover:
- Signal triggers on user login
- LoginHistory object creation with all fields
- Signal does NOT trigger on user update
- parse_user_agent function with various user agents
- Edge cases: missing optional fields, exception handling
"""

from unittest.mock import patch

import pytest

from django.contrib.auth import get_user_model
from django.contrib.auth.signals import user_logged_in
from django.test import RequestFactory

from user_management.models import LoginHistory
from user_management.signals import parse_user_agent

User = get_user_model()


@pytest.mark.django_db
class TestParseUserAgent:
    """Test the parse_user_agent utility function"""

    def test_mobile_chrome_android(self):
        """Test parsing mobile Chrome on Android"""
        user_agent = "Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 Chrome/91.0 Mobile Safari/537.36"
        device_type, browser, os = parse_user_agent(user_agent)

        assert device_type == "mobile"
        assert browser == "Chrome"
        assert os == "Android"

    def test_desktop_chrome_windows(self):
        """Test parsing desktop Chrome on Windows"""
        user_agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/91.0 Safari/537.36"
        device_type, browser, os = parse_user_agent(user_agent)

        assert device_type == "desktop"
        assert browser == "Chrome"
        assert os == "Windows"

    def test_iphone_safari_ios(self):
        """Test parsing iPhone Safari on iOS"""
        user_agent = "Mozilla/5.0 (iPhone; CPU iPhone OS 14_6 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1"
        device_type, browser, os = parse_user_agent(user_agent)

        assert device_type == "mobile"
        assert browser == "Safari"
        assert os == "iOS"

    def test_ipad_safari_ios(self):
        """Test parsing iPad Safari on iOS"""
        user_agent = "Mozilla/5.0 (iPad; CPU OS 14_6 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1"
        device_type, browser, os = parse_user_agent(user_agent)

        assert device_type == "tablet"
        assert browser == "Safari"
        assert os == "iOS"

    def test_desktop_firefox_linux(self):
        """Test parsing desktop Firefox on Linux"""
        user_agent = (
            "Mozilla/5.0 (X11; Linux x86_64; rv:89.0) Gecko/20100101 Firefox/89.0"
        )
        device_type, browser, os = parse_user_agent(user_agent)

        assert device_type == "desktop"
        assert browser == "Firefox"
        assert os == "Linux"

    def test_desktop_edge_windows(self):
        """Test parsing Microsoft Edge on Windows"""
        user_agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/91.0 Edg/91.0"
        device_type, browser, os = parse_user_agent(user_agent)

        assert device_type == "desktop"
        assert browser == "Edge"
        assert os == "Windows"

    def test_desktop_opera_macos(self):
        """Test parsing Opera on macOS"""
        user_agent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Opera/77.0"
        device_type, browser, os = parse_user_agent(user_agent)

        assert device_type == "desktop"
        assert browser == "Opera"
        assert os == "macOS"

    def test_desktop_safari_macos(self):
        """Test parsing Safari on macOS (no Chrome in user agent)"""
        user_agent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15"
        device_type, browser, os = parse_user_agent(user_agent)

        assert device_type == "desktop"
        assert browser == "Safari"
        assert os == "macOS"

    def test_unknown_user_agent(self):
        """Test parsing unknown user agent"""
        user_agent = "SomeUnknownBot/1.0"
        device_type, browser, os = parse_user_agent(user_agent)

        assert device_type == "desktop"
        assert browser == "Unknown"
        assert os == "Unknown"

    def test_empty_user_agent(self):
        """Test parsing empty user agent string"""
        device_type, browser, os = parse_user_agent("")

        assert device_type == "desktop"
        assert browser == "Unknown"
        assert os == "Unknown"

    def test_case_insensitive_parsing(self):
        """Test that parsing is case-insensitive"""
        user_agent_upper = "MOZILLA/5.0 (LINUX; ANDROID 10) CHROME/91.0 MOBILE"
        device_type, browser, os = parse_user_agent(user_agent_upper)

        assert device_type == "mobile"
        assert browser == "Chrome"
        assert os == "Android"


@pytest.mark.django_db
class TestLogUserLoginSignal:
    """Test the log_user_login signal receiver"""

    @pytest.fixture
    def user(self, db):
        """Create a test user"""
        import uuid

        unique_id = str(uuid.uuid4())[:8]
        with patch(
            "payment_integration.revenuecat_service.revenuecat_service.create_user"
        ):
            return User.objects.create_user(
                username=f"testuser_{unique_id}",
                email=f"test_{unique_id}@example.com",
                password="testpass123",
            )

    @pytest.fixture
    def request_factory(self):
        """Create a request factory"""
        return RequestFactory()

    def test_signal_creates_login_history_on_login(self, user, request_factory):
        """Test that signal creates LoginHistory on user login"""
        # Create a mock request
        request = request_factory.post("/login/")
        request.META["HTTP_USER_AGENT"] = (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/91.0"
        )
        request.META["REMOTE_ADDR"] = "192.168.1.1"

        # Ensure no login history exists
        assert LoginHistory.objects.filter(user=user).count() == 0

        # Trigger the signal
        user_logged_in.send(sender=User, request=request, user=user)

        # Verify LoginHistory was created
        assert LoginHistory.objects.filter(user=user).count() == 1

        login_record = LoginHistory.objects.get(user=user)
        assert login_record.ip_address == "192.168.1.1"
        assert login_record.device_type == "desktop"
        assert login_record.browser == "Chrome"
        assert login_record.os == "Windows"
        assert login_record.success is True

    def test_signal_parses_mobile_user_agent(self, user, request_factory):
        """Test signal correctly parses mobile user agent"""
        request = request_factory.post("/login/")
        request.META["HTTP_USER_AGENT"] = (
            "Mozilla/5.0 (iPhone; CPU iPhone OS 14_6) Safari/604.1 Mobile"
        )
        request.META["REMOTE_ADDR"] = "10.0.0.1"

        user_logged_in.send(sender=User, request=request, user=user)

        login_record = LoginHistory.objects.get(user=user)
        assert login_record.device_type == "mobile"
        assert login_record.browser == "Safari"
        assert login_record.os == "iOS"

    def test_signal_handles_missing_user_agent(self, user, request_factory):
        """Test signal handles missing HTTP_USER_AGENT header"""
        request = request_factory.post("/login/")
        request.META["REMOTE_ADDR"] = "127.0.0.1"
        # No HTTP_USER_AGENT in META

        user_logged_in.send(sender=User, request=request, user=user)

        login_record = LoginHistory.objects.get(user=user)
        assert login_record.user_agent == ""
        assert login_record.device_type == "desktop"
        assert login_record.browser == "Unknown"
        assert login_record.os == "Unknown"

    def test_signal_handles_x_forwarded_for(self, user, request_factory):
        """Test signal extracts IP from X-Forwarded-For header"""
        request = request_factory.post("/login/")
        request.META["HTTP_USER_AGENT"] = "Chrome/91.0"
        request.META["HTTP_X_FORWARDED_FOR"] = "203.0.113.1, 198.51.100.1"
        request.META["REMOTE_ADDR"] = "192.168.1.1"

        user_logged_in.send(sender=User, request=request, user=user)

        login_record = LoginHistory.objects.get(user=user)
        # get_client_ip should extract first IP from X-Forwarded-For
        assert login_record.ip_address == "203.0.113.1"

    def test_signal_does_not_trigger_on_user_update(self, user):
        """Test signal does NOT trigger when user is updated"""
        initial_count = LoginHistory.objects.filter(user=user).count()

        # Update user (should not trigger user_logged_in signal)
        user.full_name = "Updated Name"
        user.save()

        # Verify no new LoginHistory was created
        assert LoginHistory.objects.filter(user=user).count() == initial_count

    def test_signal_does_not_trigger_on_user_creation(self):
        """Test signal does NOT trigger on user creation (only on login)"""
        with patch(
            "payment_integration.revenuecat_service.revenuecat_service.create_user"
        ):
            user = User.objects.create_user(
                username="newuser", email="new@example.com", password="pass123"
            )

        # Verify no LoginHistory was created
        assert LoginHistory.objects.filter(user=user).count() == 0

    def test_multiple_logins_create_multiple_records(self, user, request_factory):
        """Test multiple logins create multiple LoginHistory records"""
        # First login
        request1 = request_factory.post("/login/")
        request1.META["HTTP_USER_AGENT"] = "Chrome/91.0"
        request1.META["REMOTE_ADDR"] = "192.168.1.1"
        user_logged_in.send(sender=User, request=request1, user=user)

        # Second login
        request2 = request_factory.post("/login/")
        request2.META["HTTP_USER_AGENT"] = "Firefox/89.0"
        request2.META["REMOTE_ADDR"] = "192.168.1.2"
        user_logged_in.send(sender=User, request=request2, user=user)

        # Verify two records exist
        assert LoginHistory.objects.filter(user=user).count() == 2

        records = LoginHistory.objects.filter(user=user).order_by("login_time")
        assert records[0].browser == "Chrome"
        assert records[1].browser == "Firefox"

    @patch("user_management.signals.LoginHistory.objects.create")
    def test_signal_handles_exception_gracefully(
        self, mock_create, user, request_factory
    ):
        """Test signal handles exception without breaking login process"""
        # Make create() raise an exception
        mock_create.side_effect = Exception("Database error")

        request = request_factory.post("/login/")
        request.META["HTTP_USER_AGENT"] = "Chrome/91.0"
        request.META["REMOTE_ADDR"] = "192.168.1.1"

        # Signal should not raise exception (caught and logged)
        try:
            user_logged_in.send(sender=User, request=request, user=user)
        except Exception:
            pytest.fail("Signal should not raise exception on error")

    @patch("user_management.signals.get_client_ip")
    def test_signal_with_ipv6_address(self, mock_get_client_ip, user, request_factory):
        """Test signal handles IPv6 addresses"""
        # Django's GenericIPAddressField normalizes IPv6 addresses (compresses zeros)
        mock_get_client_ip.return_value = "2001:db8:85a3::8a2e:370:7334"

        request = request_factory.post("/login/")
        request.META["HTTP_USER_AGENT"] = "Safari/14.0"

        user_logged_in.send(sender=User, request=request, user=user)

        login_record = LoginHistory.objects.get(user=user)
        # IPv6 addresses are normalized/compressed by Django
        assert login_record.ip_address == "2001:db8:85a3::8a2e:370:7334"

    def test_signal_stores_complete_user_agent_string(self, user, request_factory):
        """Test signal stores complete user agent string"""
        long_user_agent = (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/91.0.4472.124 Safari/537.36 Edg/91.0.864.59"
        )

        request = request_factory.post("/login/")
        request.META["HTTP_USER_AGENT"] = long_user_agent
        request.META["REMOTE_ADDR"] = "127.0.0.1"

        user_logged_in.send(sender=User, request=request, user=user)

        login_record = LoginHistory.objects.get(user=user)
        assert login_record.user_agent == long_user_agent

    def test_signal_with_tablet_user_agent(self, user, request_factory):
        """Test signal correctly identifies tablet devices"""
        request = request_factory.post("/login/")
        request.META["HTTP_USER_AGENT"] = "Mozilla/5.0 (iPad; CPU OS 14_6) Safari/604.1"
        request.META["REMOTE_ADDR"] = "127.0.0.1"

        user_logged_in.send(sender=User, request=request, user=user)

        login_record = LoginHistory.objects.get(user=user)
        assert login_record.device_type == "tablet"

    @patch("user_management.signals.get_client_ip")
    def test_signal_logs_error_on_exception(
        self, mock_get_client_ip, user, request_factory
    ):
        """Test signal logs error when exception occurs"""
        # Make get_client_ip raise an exception
        mock_get_client_ip.side_effect = Exception("Network error")

        request = request_factory.post("/login/")
        request.META["HTTP_USER_AGENT"] = "Chrome/91.0"
        request.META["REMOTE_ADDR"] = "127.0.0.1"

        # Should not raise, but should log error
        user_logged_in.send(sender=User, request=request, user=user)

        # Verify no LoginHistory was created due to exception
        assert LoginHistory.objects.filter(user=user).count() == 0


@pytest.mark.django_db
class TestEdgeCases:
    """Test edge cases and boundary conditions"""

    @pytest.fixture
    def user(self, db):
        """Create a test user"""
        import uuid

        unique_id = str(uuid.uuid4())[:8]
        with patch(
            "payment_integration.revenuecat_service.revenuecat_service.create_user"
        ):
            return User.objects.create_user(
                username=f"edgeuser_{unique_id}",
                email=f"edge_{unique_id}@example.com",
                password="pass123",
            )

    @pytest.fixture
    def request_factory(self):
        return RequestFactory()

    def test_parse_user_agent_with_special_characters(self):
        """Test parsing user agent with special characters"""
        user_agent = "Mozilla/5.0 (X11; Linux; ~!@#$%^&*()) Gecko/20100101"
        device_type, browser, os = parse_user_agent(user_agent)

        # Should not crash, returns defaults
        assert device_type in ["desktop", "mobile", "tablet"]
        assert browser in ["Unknown", "Firefox", "Chrome", "Safari", "Edge", "Opera"]

    def test_signal_with_missing_remote_addr(self, user, request_factory):
        """Test signal when REMOTE_ADDR is missing"""
        request = request_factory.post("/login/")
        request.META["HTTP_USER_AGENT"] = "Chrome/91.0"
        # No REMOTE_ADDR in META

        user_logged_in.send(sender=User, request=request, user=user)

        # Should create record even without IP
        assert LoginHistory.objects.filter(user=user).count() == 1

    def test_parse_user_agent_with_very_long_string(self):
        """Test parsing extremely long user agent string"""
        long_ua = "Mozilla/5.0 " + "A" * 10000 + " Chrome/91.0"
        device_type, browser, os = parse_user_agent(long_ua)

        # Should handle gracefully
        assert browser == "Chrome"
        assert device_type is not None

    def test_signal_success_field_always_true(self, user, request_factory):
        """Test that success field is always True for login signal"""
        request = request_factory.post("/login/")
        request.META["HTTP_USER_AGENT"] = "Chrome/91.0"
        request.META["REMOTE_ADDR"] = "127.0.0.1"

        user_logged_in.send(sender=User, request=request, user=user)

        login_record = LoginHistory.objects.get(user=user)
        assert login_record.success is True

    def test_parse_user_agent_with_mixed_browser_keywords(self):
        """Test user agent with multiple browser keywords (Chrome in Safari UA)"""
        # Real Chrome UA contains "Safari" for compatibility
        user_agent = (
            "Mozilla/5.0 (Windows) AppleWebKit/537.36 Chrome/91.0 Safari/537.36"
        )
        device_type, browser, os = parse_user_agent(user_agent)

        # Should prioritize Chrome over Safari
        assert browser == "Chrome"

    def test_parse_user_agent_edge_in_chrome_ua(self):
        """Test Edge detection when 'edg' appears (not Chrome)"""
        user_agent = "Mozilla/5.0 (Windows) AppleWebKit/537.36 Chrome/91.0 Edg/91.0 Safari/537.36"
        device_type, browser, os = parse_user_agent(user_agent)

        # Should detect Edge, not Chrome
        assert browser == "Edge"
