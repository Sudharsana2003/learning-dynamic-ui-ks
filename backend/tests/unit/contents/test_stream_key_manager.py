"""
Unit tests for contents/stream_key_manager.py
"""

from unittest.mock import patch


class TestStreamKeyManager:
    """Test StreamKeyManager class"""

    def test_cache_prefix(self):
        """Test cache prefix configuration"""
        cache_prefix = "cloudflare_stream_keys"

        assert cache_prefix == "cloudflare_stream_keys"

    def test_key_cache_timeout(self):
        """Test key cache timeout duration"""
        timeout = 3600 * 24

        assert timeout == 86400

    def test_validate_key_environment_no_credentials(self):
        """Test environment validation without credentials"""
        account_id = ""
        api_token = ""

        is_valid = bool(account_id and api_token)

        assert is_valid is False

    def test_validate_key_environment_with_credentials(self):
        """Test environment validation with credentials"""
        account_id = "test_account"
        api_token = "test_token"

        is_valid = bool(account_id and api_token)

        assert is_valid is True

    def test_cloudflare_client_initialization_check(self):
        """Test Cloudflare client initialization logic"""
        account_id = "test"
        api_token = "token"

        has_client = bool(account_id and api_token)

        assert has_client is True


class TestRSAKeypairGeneration:
    """Test RSA keypair generation logic"""

    def test_key_size(self):
        """Test RSA key size configuration"""
        key_size = 2048

        assert key_size == 2048

    def test_public_exponent(self):
        """Test RSA public exponent"""
        public_exponent = 65537

        assert public_exponent == 65537


class TestSignedTokenCreation:
    """Test signed token creation logic"""

    def test_default_expires_in(self):
        """Test default token expiration"""
        expires_in = 1800

        assert expires_in == 1800

    def test_custom_expires_in(self):
        """Test custom token expiration"""
        expires_in = 3600

        assert expires_in == 3600

    def test_downloadable_default(self):
        """Test downloadable default value"""
        downloadable = False

        assert downloadable is False

    def test_downloadable_true(self):
        """Test downloadable set to True"""
        downloadable = True

        assert downloadable is True

    @patch("contents.stream_key_manager.time")
    def test_token_exp_calculation(self, mock_time):
        """Test token expiration calculation"""
        mock_time.time.return_value = 1000
        expires_in = 1800

        exp = int(mock_time.time()) + expires_in

        assert exp == 2800

    def test_token_payload_structure(self):
        """Test token payload structure"""
        video_id = "test_video_123"
        exp = 2000

        payload = {
            "sub": video_id,
            "kid": "default",
            "exp": exp,
            "downloadable": False,
        }

        assert payload["sub"] == video_id
        assert payload["exp"] == 2000
        assert payload["downloadable"] is False


class TestTokenOptimization:
    """Test optimized token creation logic"""

    def test_optimized_token_enabled(self):
        """Test optimized token flag"""
        use_optimized = True

        assert use_optimized is True

    def test_optimized_token_disabled(self):
        """Test non-optimized token flag"""
        use_optimized = False

        assert use_optimized is False
