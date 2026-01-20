"""
Pytest unit tests for utils/request_utils.py.

Tests cover:
- get_client_ip() extraction from various headers
- IPv4 and IPv6 address handling
- Port stripping for PostgreSQL compatibility
- Proxy/load balancer configurations
- Edge cases (None request, missing headers, empty values)

No Django DB required. Minimal request mocking used.
"""

from unittest.mock import Mock

import pytest

from utils.request_utils import get_client_ip


class TestGetClientIp:
    """Test get_client_ip() utility function"""

    def test_get_ip_from_x_forwarded_for_single(self):
        """Test extracting IP from X-Forwarded-For with single IP"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": "203.0.113.45"}

        result = get_client_ip(request)
        assert result == "203.0.113.45"

    def test_get_ip_from_x_forwarded_for_multiple(self):
        """Test extracting first IP from X-Forwarded-For with multiple IPs"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": "203.0.113.45, 198.51.100.1, 192.0.2.1"}

        result = get_client_ip(request)
        # Should return the first IP (original client)
        assert result == "203.0.113.45"

    def test_get_ip_from_x_forwarded_for_with_spaces(self):
        """Test that spaces around IPs are trimmed"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": "  203.0.113.45  , 198.51.100.1"}

        result = get_client_ip(request)
        assert result == "203.0.113.45"

    def test_get_ip_from_remote_addr(self):
        """Test fallback to REMOTE_ADDR when X-Forwarded-For is missing"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "198.51.100.25"}

        result = get_client_ip(request)
        assert result == "198.51.100.25"

    def test_get_ip_prefers_x_forwarded_for(self):
        """Test that X-Forwarded-For takes precedence over REMOTE_ADDR"""
        request = Mock()
        request.META = {
            "HTTP_X_FORWARDED_FOR": "203.0.113.45",
            "REMOTE_ADDR": "198.51.100.25",
        }

        result = get_client_ip(request)
        # Should use X-Forwarded-For, not REMOTE_ADDR
        assert result == "203.0.113.45"

    def test_get_ip_strips_ipv4_port(self):
        """Test stripping port number from IPv4 address"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "192.168.1.100:12345"}

        result = get_client_ip(request)
        assert result == "192.168.1.100"

    def test_get_ip_strips_ipv6_port_with_brackets(self):
        """Test stripping port from IPv6 address with bracket notation"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "[2001:0db8:85a3::8a2e:0370:7334]:8080"}

        result = get_client_ip(request)
        assert result == "2001:0db8:85a3::8a2e:0370:7334"

    def test_get_ip_ipv6_without_port(self):
        """Test IPv6 address without port (no stripping needed)"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "2001:0db8:85a3::8a2e:0370:7334"}

        result = get_client_ip(request)
        assert result == "2001:0db8:85a3::8a2e:0370:7334"

    def test_get_ip_ipv6_localhost_without_port(self):
        """Test IPv6 localhost without port"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "::1"}

        result = get_client_ip(request)
        assert result == "::1"

    def test_get_ip_ipv6_localhost_with_port(self):
        """Test IPv6 localhost with port in bracket notation"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "[::1]:8000"}

        result = get_client_ip(request)
        assert result == "::1"

    def test_get_ip_x_forwarded_for_with_port(self):
        """Test X-Forwarded-For IP with port number"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": "203.0.113.45:54321"}

        result = get_client_ip(request)
        assert result == "203.0.113.45"

    def test_get_ip_x_forwarded_for_multiple_with_ports(self):
        """Test X-Forwarded-For with multiple IPs where first has port"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": "203.0.113.45:54321, 198.51.100.1"}

        result = get_client_ip(request)
        assert result == "203.0.113.45"

    def test_get_ip_none_request(self):
        """Test handling of None request"""
        result = get_client_ip(None)
        assert result is None

    def test_get_ip_empty_meta(self):
        """Test handling of request with empty META dictionary"""
        request = Mock()
        request.META = {}

        result = get_client_ip(request)
        assert result is None

    def test_get_ip_x_forwarded_for_empty_string(self):
        """Test handling of empty X-Forwarded-For header"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": ""}

        result = get_client_ip(request)
        # Should fall back to REMOTE_ADDR if present
        assert result is None

    def test_get_ip_x_forwarded_for_empty_falls_back(self):
        """Test that empty X-Forwarded-For falls back to REMOTE_ADDR"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": "", "REMOTE_ADDR": "198.51.100.25"}

        result = get_client_ip(request)
        assert result == "198.51.100.25"

    def test_get_ip_remote_addr_none(self):
        """Test handling of None REMOTE_ADDR"""
        request = Mock()
        request.META = {"REMOTE_ADDR": None}

        result = get_client_ip(request)
        assert result is None

    def test_get_ip_remote_addr_empty_string(self):
        """Test handling of empty string REMOTE_ADDR"""
        request = Mock()
        request.META = {"REMOTE_ADDR": ""}

        result = get_client_ip(request)
        assert result is None

    def test_get_ip_localhost_ipv4(self):
        """Test IPv4 localhost address"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "127.0.0.1"}

        result = get_client_ip(request)
        assert result == "127.0.0.1"

    def test_get_ip_localhost_ipv4_with_port(self):
        """Test IPv4 localhost with port"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "127.0.0.1:8000"}

        result = get_client_ip(request)
        assert result == "127.0.0.1"

    def test_get_ip_private_network_ipv4(self):
        """Test private network IPv4 address"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "192.168.0.1"}

        result = get_client_ip(request)
        assert result == "192.168.0.1"

    def test_get_ip_azure_front_door_format(self):
        """Test Azure Front Door X-Forwarded-For format"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": "203.0.113.45:54321, 10.0.0.1:80"}

        result = get_client_ip(request)
        assert result == "203.0.113.45"

    def test_get_ip_x_forwarded_for_only_commas(self):
        """Test X-Forwarded-For with only commas (edge case)"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": ",,,", "REMOTE_ADDR": "198.51.100.25"}

        result = get_client_ip(request)
        # X-Forwarded-For is truthy, first element after split is empty string
        # After strip(), it's still empty, which is falsy, so returns None
        assert result is None

    def test_get_ip_request_without_meta(self):
        """Test request object without META attribute"""
        request = Mock(spec=[])

        # Should raise AttributeError when accessing META
        with pytest.raises(AttributeError):
            get_client_ip(request)

    def test_get_ip_ipv6_compressed_form(self):
        """Test IPv6 address in compressed form"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "2001:db8::1"}

        result = get_client_ip(request)
        assert result == "2001:db8::1"

    def test_get_ip_ipv6_full_form(self):
        """Test IPv6 address in full uncompressed form"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "2001:0db8:0000:0000:0000:0000:0000:0001"}

        result = get_client_ip(request)
        assert result == "2001:0db8:0000:0000:0000:0000:0000:0001"

    def test_get_ip_x_forwarded_for_ipv6(self):
        """Test IPv6 address in X-Forwarded-For header"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": "2001:db8::1"}

        result = get_client_ip(request)
        assert result == "2001:db8::1"

    def test_get_ip_x_forwarded_for_ipv6_with_bracket_port(self):
        """Test IPv6 with port in X-Forwarded-For (bracket notation)"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": "[2001:db8::1]:8080"}

        result = get_client_ip(request)
        assert result == "2001:db8::1"

    def test_get_ip_x_forwarded_for_mixed_ipv4_ipv6(self):
        """Test X-Forwarded-For with mixed IPv4 and IPv6 addresses"""
        request = Mock()
        request.META = {
            "HTTP_X_FORWARDED_FOR": "203.0.113.45, 2001:db8::1, 198.51.100.1"
        }

        result = get_client_ip(request)
        # Should return first IP (IPv4)
        assert result == "203.0.113.45"

    def test_get_ip_x_forwarded_for_starts_with_ipv6(self):
        """Test X-Forwarded-For starting with IPv6 address"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": "2001:db8::1, 203.0.113.45"}

        result = get_client_ip(request)
        assert result == "2001:db8::1"

    def test_get_ip_ipv4_with_multiple_colons_not_stripped(self):
        """Test IPv6 address with multiple colons is not incorrectly stripped"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "fe80::1"}

        result = get_client_ip(request)
        # Should not strip anything (>1 colon, no brackets)
        assert result == "fe80::1"

    def test_get_ip_edge_case_single_colon_no_port(self):
        """Test edge case with single colon but not a port (malformed)"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "192.168.1.1:"}

        result = get_client_ip(request)
        # Should strip everything after colon
        assert result == "192.168.1.1"

    def test_get_ip_malformed_bracket_notation(self):
        """Test malformed bracket notation without closing bracket"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "[2001:db8::1:8080"}

        result = get_client_ip(request)
        # No "]:" pattern, so no stripping should occur
        assert result == "[2001:db8::1:8080"

    def test_get_ip_bracket_without_port(self):
        """Test IPv6 with brackets but no port"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "[2001:db8::1]"}

        result = get_client_ip(request)
        # No "]:" pattern, brackets remain
        assert result == "[2001:db8::1]"

    def test_get_ip_x_forwarded_for_whitespace_only(self):
        """Test X-Forwarded-For with only whitespace"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": "   ", "REMOTE_ADDR": "198.51.100.25"}

        result = get_client_ip(request)
        # X-Forwarded-For is truthy, after split(',')[0].strip() we get empty string
        # Empty string is falsy, so function returns None
        assert result is None


class TestRequestUtilsEdgeCases:
    """Test edge cases and boundary conditions"""

    def test_request_meta_is_none(self):
        """Test request where META is None instead of dict"""
        request = Mock()
        request.META = None

        # Should raise AttributeError when calling .get() on None
        with pytest.raises(AttributeError):
            get_client_ip(request)

    def test_get_ip_very_long_ip_chain(self):
        """Test X-Forwarded-For with many IPs in chain"""
        ips = ", ".join([f"192.168.{i}.{i}" for i in range(1, 21)])
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": ips}

        result = get_client_ip(request)
        # Should return first IP
        assert result == "192.168.1.1"

    def test_get_ip_preserves_ipv6_colons(self):
        """Test that IPv6 colons are preserved when no port present"""
        ipv6_addresses = [
            "2001:0db8:85a3:0000:0000:8a2e:0370:7334",
            "2001:db8::8a2e:370:7334",
            "::1",
            "fe80::1",
            "::ffff:192.0.2.1",  # IPv4-mapped IPv6
        ]

        for ipv6 in ipv6_addresses:
            request = Mock()
            request.META = {"REMOTE_ADDR": ipv6}

            result = get_client_ip(request)
            assert result == ipv6, f"Failed for {ipv6}"

    def test_get_ip_ipv4_mapped_ipv6(self):
        """Test IPv4-mapped IPv6 address"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "::ffff:192.0.2.1"}

        result = get_client_ip(request)
        assert result == "::ffff:192.0.2.1"

    def test_get_ip_ipv4_mapped_ipv6_with_port(self):
        """Test IPv4-mapped IPv6 address with port"""
        request = Mock()
        request.META = {"REMOTE_ADDR": "[::ffff:192.0.2.1]:8080"}

        result = get_client_ip(request)
        assert result == "::ffff:192.0.2.1"

    def test_get_ip_returns_none_type(self):
        """Test that return type is None (not empty string) when no IP found"""
        request = Mock()
        request.META = {}

        result = get_client_ip(request)
        assert result is None
        assert result != ""

    def test_get_ip_x_forwarded_for_with_empty_element(self):
        """Test X-Forwarded-For with empty element in chain"""
        request = Mock()
        request.META = {"HTTP_X_FORWARDED_FOR": ", 198.51.100.1, 192.0.2.1"}

        result = get_client_ip(request)
        # First element after split is '', which after strip() is still ''
        # Empty string is falsy, so function returns None (not the empty string itself)
        assert result is None

    def test_get_ip_consistency_across_headers(self):
        """Test that function behavior is consistent regardless of header source"""
        ip_without_port = "203.0.113.45"
        ip_with_port = "203.0.113.45:54321"

        # Test X-Forwarded-For
        request1 = Mock()
        request1.META = {"HTTP_X_FORWARDED_FOR": ip_with_port}

        # Test REMOTE_ADDR
        request2 = Mock()
        request2.META = {"REMOTE_ADDR": ip_with_port}

        result1 = get_client_ip(request1)
        result2 = get_client_ip(request2)

        # Both should strip port and return same IP
        assert result1 == ip_without_port
        assert result2 == ip_without_port
        assert result1 == result2
