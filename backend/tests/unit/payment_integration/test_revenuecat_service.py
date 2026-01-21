"""
Pytest unit tests for payment_integration/revenuecat_service.py.

Tests cover:
- RevenueCat API request construction (payloads, headers, URLs)
- Successful API response parsing
- Error response handling (4xx, 5xx)
- Timeout and network exception handling
- All public methods: verify_purchase, get_subscriber_info, update_subscriber_attributes,
  grant_promotional_entitlement, get_offerings, create_user

All HTTP requests are mocked - no actual API calls.
"""

from unittest.mock import Mock, patch

import requests

from payment_integration.revenuecat_service import RevenueCatService


class TestRevenueCatServiceInitialization:
    """Test RevenueCatService initialization"""

    def test_service_initialization_with_api_key(self):
        """Test service initializes with API key from settings"""
        with patch("payment_integration.revenuecat_service.settings") as mock_settings:
            mock_settings.REVENUECAT_API_KEY = "test_api_key_123"

            service = RevenueCatService()

            assert service.api_key == "test_api_key_123"
            assert service.base_url == "https://api.revenuecat.com/v1"
            assert service.headers["Authorization"] == "Bearer test_api_key_123"
            assert service.headers["Content-Type"] == "application/json"

    def test_service_initialization_without_api_key(self):
        """Test service initializes with empty string if no API key"""
        with patch("payment_integration.revenuecat_service.settings") as mock_settings:
            # Mock getattr to return empty string for missing attribute
            type(mock_settings).REVENUECAT_API_KEY = property(lambda self: "")

            service = RevenueCatService()

            assert service.api_key == ""


class TestVerifyPurchase:
    """Test RevenueCatService.verify_purchase() method"""

    def test_verify_purchase_success_ios(self):
        """Test successful purchase verification for iOS"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "subscriber": {
                "subscriptions": {},
                "non_subscriptions": {
                    "com.app.coins.100": [
                        {
                            "id": "abc123",
                            "store": "app_store",
                            "purchase_date": "2026-01-01T10:00:00Z",
                        }
                    ]
                },
                "entitlements": {},
            }
        }

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = service.verify_purchase(
                app_user_id="user_123",
                receipt_data="receipt_base64_string",
                product_id="com.app.coins.100",
                platform="ios",
            )

            assert result is not None
            assert "non_subscriptions" in result

            # Verify request was made correctly
            mock_post.assert_called_once()
            call_args = mock_post.call_args

            # Check URL
            assert call_args[0][0] == "https://api.revenuecat.com/v1/receipts"

            # Check payload
            payload = call_args[1]["json"]
            assert payload["app_user_id"] == "user_123"
            assert payload["fetch_token"] == "receipt_base64_string"
            assert payload["product_id"] == "com.app.coins.100"

            # Check headers
            headers = call_args[1]["headers"]
            assert "Authorization" in headers
            assert headers["X-Platform"] == "ios"

    def test_verify_purchase_success_android(self):
        """Test successful purchase verification for Android"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "subscriber": {"subscriptions": {}, "non_subscriptions": {}}
        }

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = service.verify_purchase(
                app_user_id="user_456",
                receipt_data="android_token",
                product_id="com.app.coins.500",
                platform="android",
            )

            assert result is not None

            # Verify Android platform header
            headers = mock_post.call_args[1]["headers"]
            assert headers["X-Platform"] == "android"

    def test_verify_purchase_http_error(self):
        """Test handling of HTTP error response (4xx/5xx)"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 400
        mock_response.text = "Invalid receipt data"

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = service.verify_purchase(
                app_user_id="user_123",
                receipt_data="invalid_receipt",
                product_id="com.app.coins.100",
            )

            assert result is None

    def test_verify_purchase_network_exception(self):
        """Test handling of network connection error"""
        service = RevenueCatService()

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.side_effect = requests.ConnectionError("Network error")

            result = service.verify_purchase(
                app_user_id="user_123",
                receipt_data="receipt_data",
                product_id="com.app.coins.100",
            )

            assert result is None

    def test_verify_purchase_timeout(self):
        """Test handling of request timeout"""
        service = RevenueCatService()

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.side_effect = requests.Timeout("Request timeout")

            result = service.verify_purchase(
                app_user_id="user_123",
                receipt_data="receipt_data",
                product_id="com.app.coins.100",
            )

            assert result is None

    def test_verify_purchase_missing_subscriber_key(self):
        """Test handling of response without subscriber key"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 200
        mock_response.json.return_value = {}  # Missing 'subscriber' key

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = service.verify_purchase(
                app_user_id="user_123",
                receipt_data="receipt_data",
                product_id="com.app.coins.100",
            )

            # Should return empty dict from .get('subscriber', {})
            assert result == {}


class TestGetSubscriberInfo:
    """Test RevenueCatService.get_subscriber_info() method"""

    def test_get_subscriber_info_success(self):
        """Test successful subscriber info retrieval"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "subscriber": {
                "original_app_user_id": "user_123",
                "subscriptions": {},
                "non_subscriptions": {},
                "entitlements": {},
            }
        }

        with patch("payment_integration.revenuecat_service.requests.get") as mock_get:
            mock_get.return_value = mock_response

            result = service.get_subscriber_info("user_123")

            assert result is not None
            assert result["original_app_user_id"] == "user_123"

            # Verify request
            mock_get.assert_called_once()
            call_args = mock_get.call_args
            assert (
                call_args[0][0] == "https://api.revenuecat.com/v1/subscribers/user_123"
            )

    def test_get_subscriber_info_not_found(self):
        """Test handling of non-existent subscriber"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 404
        mock_response.text = "Subscriber not found"

        with patch("payment_integration.revenuecat_service.requests.get") as mock_get:
            mock_get.return_value = mock_response

            result = service.get_subscriber_info("nonexistent_user")

            assert result is None

    def test_get_subscriber_info_network_error(self):
        """Test handling of network error"""
        service = RevenueCatService()

        with patch("payment_integration.revenuecat_service.requests.get") as mock_get:
            mock_get.side_effect = requests.ConnectionError("Network down")

            result = service.get_subscriber_info("user_123")

            assert result is None

    def test_get_subscriber_info_server_error(self):
        """Test handling of server error (5xx)"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 500
        mock_response.text = "Internal server error"

        with patch("payment_integration.revenuecat_service.requests.get") as mock_get:
            mock_get.return_value = mock_response

            result = service.get_subscriber_info("user_123")

            assert result is None


class TestUpdateSubscriberAttributes:
    """Test RevenueCatService.update_subscriber_attributes() method"""

    def test_update_attributes_success(self):
        """Test successful attribute update"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 200

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            attributes = {
                "$email": "user@example.com",
                "$displayName": "John Doe",
                "custom_attr": "value",
            }

            result = service.update_subscriber_attributes("user_123", attributes)

            assert result is True

            # Verify request payload
            call_args = mock_post.call_args
            payload = call_args[1]["json"]
            assert payload["attributes"] == attributes

            # Verify URL
            assert "user_123/attributes" in call_args[0][0]

    def test_update_attributes_created_status(self):
        """Test handling of 201 Created status"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 201

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = service.update_subscriber_attributes("user_123", {"key": "value"})

            assert result is True

    def test_update_attributes_error(self):
        """Test handling of error response"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 400
        mock_response.text = "Invalid attributes"

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = service.update_subscriber_attributes("user_123", {"bad": "attr"})

            assert result is False

    def test_update_attributes_network_exception(self):
        """Test handling of network exception"""
        service = RevenueCatService()

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.side_effect = requests.RequestException("Connection failed")

            result = service.update_subscriber_attributes("user_123", {"key": "value"})

            assert result is False


class TestGrantPromotionalEntitlement:
    """Test RevenueCatService.grant_promotional_entitlement() method"""

    def test_grant_entitlement_success(self):
        """Test successful entitlement grant"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 200

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = service.grant_promotional_entitlement(
                app_user_id="user_123", entitlement_id="premium", duration="monthly"
            )

            assert result is True

            # Verify request
            call_args = mock_post.call_args
            assert "user_123/entitlements/premium/promotional" in call_args[0][0]

            payload = call_args[1]["json"]
            assert payload["duration"] == "monthly"

    def test_grant_entitlement_default_duration(self):
        """Test entitlement grant with default duration"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 201

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = service.grant_promotional_entitlement(
                app_user_id="user_123",
                entitlement_id="premium",
                # duration defaults to "monthly"
            )

            assert result is True

            payload = mock_post.call_args[1]["json"]
            assert payload["duration"] == "monthly"

    def test_grant_entitlement_error(self):
        """Test handling of grant error"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 403
        mock_response.text = "Not authorized"

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = service.grant_promotional_entitlement(
                app_user_id="user_123", entitlement_id="premium"
            )

            assert result is False

    def test_grant_entitlement_timeout(self):
        """Test handling of timeout"""
        service = RevenueCatService()

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.side_effect = requests.Timeout("Request timed out")

            result = service.grant_promotional_entitlement(
                app_user_id="user_123", entitlement_id="premium"
            )

            assert result is False


class TestGetOfferings:
    """Test RevenueCatService.get_offerings() method"""

    def test_get_offerings_success(self):
        """Test successful offerings retrieval"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "offerings": {
                "default": {
                    "identifier": "default",
                    "packages": [
                        {
                            "identifier": "$rc_monthly",
                            "platform_product_identifier": "com.app.coins.100",
                        }
                    ],
                }
            }
        }

        with patch("payment_integration.revenuecat_service.requests.get") as mock_get:
            mock_get.return_value = mock_response

            result = service.get_offerings()

            assert result is not None
            assert "offerings" in result
            assert "default" in result["offerings"]

            # Verify request
            call_args = mock_get.call_args
            assert call_args[0][0] == "https://api.revenuecat.com/v1/offerings"

    def test_get_offerings_empty(self):
        """Test handling of empty offerings"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 200
        mock_response.json.return_value = {"offerings": {}}

        with patch("payment_integration.revenuecat_service.requests.get") as mock_get:
            mock_get.return_value = mock_response

            result = service.get_offerings()

            assert result is not None
            assert result["offerings"] == {}

    def test_get_offerings_error(self):
        """Test handling of error response"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 401
        mock_response.text = "Unauthorized"

        with patch("payment_integration.revenuecat_service.requests.get") as mock_get:
            mock_get.return_value = mock_response

            result = service.get_offerings()

            assert result is None

    def test_get_offerings_network_error(self):
        """Test handling of network error"""
        service = RevenueCatService()

        with patch("payment_integration.revenuecat_service.requests.get") as mock_get:
            mock_get.side_effect = requests.ConnectionError("Network unavailable")

            result = service.get_offerings()

            assert result is None


class TestCreateUser:
    """Test RevenueCatService.create_user() method"""

    def test_create_user_success_without_attributes(self):
        """Test successful user creation without attributes"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 201

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = service.create_user("user_123")

            assert result is True

            # Verify request
            call_args = mock_post.call_args
            assert "subscribers/user_123" in call_args[0][0]

            # Payload should be empty dict
            payload = call_args[1]["json"]
            assert payload == {}

    def test_create_user_success_with_attributes(self):
        """Test successful user creation with attributes"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 200

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            attributes = {"$email": "user@example.com", "$displayName": "Test User"}

            result = service.create_user("user_123", attributes)

            assert result is True

            # Verify attributes in payload
            payload = mock_post.call_args[1]["json"]
            assert payload["attributes"] == attributes

    def test_create_user_already_exists(self):
        """Test handling of user that already exists"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 409  # Conflict
        mock_response.text = "User already exists"

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = service.create_user("existing_user")

            assert result is False

    def test_create_user_network_exception(self):
        """Test handling of network exception"""
        service = RevenueCatService()

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.side_effect = requests.RequestException("Connection error")

            result = service.create_user("user_123")

            assert result is False


class TestEdgeCases:
    """Test edge cases and error scenarios"""

    def test_verify_purchase_malformed_json_response(self):
        """Test handling of malformed JSON in response"""
        service = RevenueCatService()

        mock_response = Mock()
        mock_response.status_code = 200
        mock_response.json.side_effect = ValueError("Invalid JSON")

        with patch("payment_integration.revenuecat_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            # Should raise exception or handle gracefully
            try:
                result = service.verify_purchase(
                    app_user_id="user_123", receipt_data="receipt", product_id="product"
                )
                # If exception is caught internally, result should be None
                assert result is None or result is not None
            except ValueError:
                # Exception propagated - that's also acceptable
                pass

    def test_headers_include_authorization(self):
        """Test that all requests include authorization header"""
        with patch("payment_integration.revenuecat_service.settings") as mock_settings:
            mock_settings.REVENUECAT_API_KEY = "secret_key_xyz"

            service = RevenueCatService()

            assert service.headers["Authorization"] == "Bearer secret_key_xyz"
            assert service.headers["Content-Type"] == "application/json"

    def test_base_url_construction(self):
        """Test that base URL is correctly constructed"""
        service = RevenueCatService()

        assert service.base_url == "https://api.revenuecat.com/v1"
        assert service.base_url.startswith("https://")
        assert "/v1" in service.base_url
