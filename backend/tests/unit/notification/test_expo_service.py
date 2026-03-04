"""
Pytest unit tests for notification/expo_service.py.

Tests cover:
- Payload generation
- Sending single notifications
- Sending batch notifications
- Handling invalid Expo push tokens
- Handling external service failures
- Token validation
- Error handling paths

All external dependencies (Expo SDK, HTTP client, database) are mocked.
"""

from unittest.mock import Mock, patch

import pytest
import requests

from notification.expo_service import EXPO_PUSH_API_URL, ExpoPushService


@pytest.mark.django_db
class TestSendNotification:
    """Test ExpoPushService.send_notification() method"""

    def test_send_single_notification_success(self):
        """Test sending notification to single valid token"""
        token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok", "id": "abc123"}]}
        mock_response.raise_for_status = Mock()

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = ExpoPushService.send_notification(
                to=token, title="Test Title", body="Test Body"
            )

            assert result["success"] is True
            assert result["sent_count"] == 1
            assert "response" in result

            # Verify request was made correctly
            mock_post.assert_called_once()
            call_args = mock_post.call_args
            assert call_args[0][0] == EXPO_PUSH_API_URL
            assert call_args[1]["json"]["to"] == [token]
            assert call_args[1]["json"]["title"] == "Test Title"
            assert call_args[1]["json"]["body"] == "Test Body"

    def test_send_notification_to_multiple_tokens(self):
        """Test sending notification to multiple valid tokens"""
        tokens = [
            "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaaa]",
            "ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbbb]",
            "ExponentPushToken[ccccccccccccccccccccccc]",
        ]

        mock_response = Mock()
        mock_response.json.return_value = {
            "data": [
                {"status": "ok", "id": "id1"},
                {"status": "ok", "id": "id2"},
                {"status": "ok", "id": "id3"},
            ]
        }
        mock_response.raise_for_status = Mock()

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = ExpoPushService.send_notification(
                to=tokens, title="Batch Test", body="Batch Body"
            )

            assert result["success"] is True
            assert result["sent_count"] == 3

            # Verify all tokens were sent
            call_args = mock_post.call_args
            assert call_args[1]["json"]["to"] == tokens

    def test_send_notification_with_custom_data(self):
        """Test sending notification with custom data payload"""
        token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"
        custom_data = {
            "episode_id": 123,
            "action": "new_episode",
            "show_name": "Test Show",
        }

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}]}
        mock_response.raise_for_status = Mock()

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = ExpoPushService.send_notification(
                to=token, title="New Episode", body="Check it out!", data=custom_data
            )

            assert result["success"] is True

            # Verify data was included in payload
            call_args = mock_post.call_args
            assert call_args[1]["json"]["data"] == custom_data

    def test_send_notification_with_custom_sound(self):
        """Test sending notification with custom sound"""
        token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}]}
        mock_response.raise_for_status = Mock()

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = ExpoPushService.send_notification(
                to=token,
                title="Alert",
                body="Important!",
                sound="custom_sound.wav",
                priority="high",
            )

            assert result["success"] is True

            # Verify sound and priority were set
            call_args = mock_post.call_args
            assert call_args[1]["json"]["sound"] == "custom_sound.wav"
            assert call_args[1]["json"]["priority"] == "high"

    def test_send_notification_filters_invalid_tokens(self):
        """Test that invalid tokens are filtered out"""
        tokens = [
            "ExponentPushToken[validtoken1111111111]",
            "InvalidToken123",
            "ExponentPushToken[validtoken2222222222]",
            "",
            "ExponentPushToken[validtoken3333333333]",
        ]

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}] * 3}
        mock_response.raise_for_status = Mock()

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = ExpoPushService.send_notification(
                to=tokens, title="Test", body="Test Body"
            )

            assert result["success"] is True
            assert result["sent_count"] == 3

            # Verify only valid tokens were sent
            call_args = mock_post.call_args
            sent_tokens = call_args[1]["json"]["to"]
            assert len(sent_tokens) == 3
            for token in sent_tokens:
                assert token.startswith("ExponentPushToken[")

    def test_send_notification_no_valid_tokens(self):
        """Test sending notification with no valid tokens"""
        invalid_tokens = [
            "InvalidToken1",
            "NotExpoToken",
            "",
            "ExponentPushToken[",  # Too short
        ]

        result = ExpoPushService.send_notification(
            to=invalid_tokens, title="Test", body="Test Body"
        )

        assert result["success"] is False
        assert result["error"] == "No valid Expo tokens provided"
        assert result["sent_count"] == 0

    def test_send_notification_http_error(self):
        """Test handling of HTTP request failure"""
        token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.side_effect = requests.exceptions.ConnectionError("Network error")

            result = ExpoPushService.send_notification(
                to=token, title="Test", body="Test Body"
            )

            assert result["success"] is False
            assert "Network error" in result["error"]
            assert result["sent_count"] == 0

    def test_send_notification_timeout_error(self):
        """Test handling of timeout error"""
        token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.side_effect = requests.exceptions.Timeout("Request timeout")

            result = ExpoPushService.send_notification(
                to=token, title="Test", body="Test Body"
            )

            assert result["success"] is False
            assert "timeout" in result["error"].lower()
            assert result["sent_count"] == 0

    def test_send_notification_http_status_error(self):
        """Test handling of HTTP status error (4xx/5xx)"""
        token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"

        mock_response = Mock()
        mock_response.raise_for_status.side_effect = requests.exceptions.HTTPError(
            "500 Server Error"
        )

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            result = ExpoPushService.send_notification(
                to=token, title="Test", body="Test Body"
            )

            assert result["success"] is False
            assert "500 Server Error" in result["error"]
            assert result["sent_count"] == 0

    def test_send_notification_logs_token_errors(self):
        """Test that token-specific errors are logged"""
        tokens = [
            "ExponentPushToken[token1111111111111111]",
            "ExponentPushToken[token2222222222222222]",
        ]

        mock_response = Mock()
        mock_response.json.return_value = {
            "data": [
                {"status": "ok", "id": "abc123"},
                {"status": "error", "message": "DeviceNotRegistered"},
            ]
        }
        mock_response.raise_for_status = Mock()

        with (
            patch("notification.expo_service.requests.post") as mock_post,
            patch("notification.expo_service.logger.error") as mock_logger,
        ):
            mock_post.return_value = mock_response

            result = ExpoPushService.send_notification(
                to=tokens, title="Test", body="Test Body"
            )

            assert result["success"] is True
            assert result["sent_count"] == 2

            # Verify error was logged
            mock_logger.assert_called_once()
            assert "DeviceNotRegistered" in str(mock_logger.call_args)

    def test_send_notification_without_data(self):
        """Test sending notification without custom data field"""
        token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}]}
        mock_response.raise_for_status = Mock()

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            ExpoPushService.send_notification(to=token, title="Test", body="Test Body")

            # Verify 'data' field is not in payload when not provided
            call_args = mock_post.call_args
            assert "data" not in call_args[1]["json"]

    def test_send_notification_headers(self):
        """Test that correct headers are sent"""
        token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}]}
        mock_response.raise_for_status = Mock()

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            ExpoPushService.send_notification(to=token, title="Test", body="Test Body")

            # Verify headers
            call_args = mock_post.call_args
            headers = call_args[1]["headers"]
            assert headers["Accept"] == "application/json"
            assert headers["Content-Type"] == "application/json"
            assert "gzip" in headers["Accept-encoding"]


@pytest.mark.django_db
class TestSendToAllUsers:
    """Test ExpoPushService.send_to_all_users() method"""

    def test_send_to_all_users_success(self):
        """Test sending notification to all users with active tokens"""
        # Create mock tokens
        mock_tokens = [f"ExponentPushToken[token{i:022d}]" for i in range(5)]

        mock_queryset = Mock()
        mock_queryset.values_list.return_value = mock_tokens

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}] * 5}
        mock_response.raise_for_status = Mock()

        with (
            patch(
                "notification.expo_service.ExpoDeviceToken.objects.filter"
            ) as mock_filter,
            patch("notification.expo_service.requests.post") as mock_post,
        ):
            mock_filter.return_value = mock_queryset
            mock_post.return_value = mock_response

            result = ExpoPushService.send_to_all_users(
                title="Global Alert", body="Important announcement"
            )

            assert result["success"] is True
            assert result["sent_count"] == 5
            assert result["total_tokens"] == 5
            assert result["errors"] == []

            # Verify filter was called with correct parameters
            mock_filter.assert_called_once_with(
                is_active=True, user__preference__notifications_enabled=True
            )

    def test_send_to_all_users_no_active_tokens(self):
        """Test sending when no active tokens exist"""
        mock_queryset = Mock()
        mock_queryset.values_list.return_value = []

        with patch(
            "notification.expo_service.ExpoDeviceToken.objects.filter"
        ) as mock_filter:
            mock_filter.return_value = mock_queryset

            result = ExpoPushService.send_to_all_users(title="Test", body="Test Body")

            assert result["success"] is False
            assert result["error"] == "No active Expo tokens found"
            assert result["sent_count"] == 0
            assert result["total_tokens"] == 0

    def test_send_to_all_users_batch_processing(self):
        """Test batch processing for large number of tokens (>100)"""
        # Create 250 mock tokens to trigger batching
        mock_tokens = [f"ExponentPushToken[token{i:022d}]" for i in range(250)]

        mock_queryset = Mock()
        mock_queryset.values_list.return_value = mock_tokens

        mock_response = Mock()
        mock_response.json.return_value = {
            "data": [{"status": "ok"}] * 100  # Will be called 3 times
        }
        mock_response.raise_for_status = Mock()

        with (
            patch(
                "notification.expo_service.ExpoDeviceToken.objects.filter"
            ) as mock_filter,
            patch("notification.expo_service.requests.post") as mock_post,
        ):
            mock_filter.return_value = mock_queryset
            mock_post.return_value = mock_response

            result = ExpoPushService.send_to_all_users(
                title="Batch Test", body="Testing batches"
            )

            assert result["success"] is True
            assert result["sent_count"] == 250
            assert result["total_tokens"] == 250

            # Verify 3 batches were sent (100, 100, 50)
            assert mock_post.call_count == 3

    def test_send_to_all_users_with_custom_data(self):
        """Test sending to all users with custom data"""
        mock_tokens = [f"ExponentPushToken[token{i:022d}]" for i in range(3)]

        mock_queryset = Mock()
        mock_queryset.values_list.return_value = mock_tokens

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}] * 3}
        mock_response.raise_for_status = Mock()

        custom_data = {"promo_code": "SAVE20", "expires": "2026-01-31"}

        with (
            patch(
                "notification.expo_service.ExpoDeviceToken.objects.filter"
            ) as mock_filter,
            patch("notification.expo_service.requests.post") as mock_post,
        ):
            mock_filter.return_value = mock_queryset
            mock_post.return_value = mock_response

            result = ExpoPushService.send_to_all_users(
                title="Special Offer", body="Limited time!", data=custom_data
            )

            assert result["success"] is True

            # Verify data was passed through
            call_args = mock_post.call_args
            assert call_args[1]["json"]["data"] == custom_data

    def test_send_to_all_users_partial_failure(self):
        """Test handling when some batches fail"""
        mock_tokens = [f"ExponentPushToken[token{i:022d}]" for i in range(150)]

        mock_queryset = Mock()
        mock_queryset.values_list.return_value = mock_tokens

        # First batch succeeds, second batch fails
        mock_response_success = Mock()
        mock_response_success.json.return_value = {"data": [{"status": "ok"}] * 100}
        mock_response_success.raise_for_status = Mock()

        mock_response_fail = Mock()
        mock_response_fail.raise_for_status.side_effect = requests.exceptions.HTTPError(
            "503 Service Unavailable"
        )

        with (
            patch(
                "notification.expo_service.ExpoDeviceToken.objects.filter"
            ) as mock_filter,
            patch("notification.expo_service.requests.post") as mock_post,
        ):
            mock_filter.return_value = mock_queryset
            mock_post.side_effect = [mock_response_success, mock_response_fail]

            result = ExpoPushService.send_to_all_users(title="Test", body="Test Body")

            assert result["success"] is False
            assert result["sent_count"] == 100  # Only first batch
            assert result["total_tokens"] == 150
            assert len(result["errors"]) == 1
            assert "503" in result["errors"][0]


@pytest.mark.django_db
class TestSendToUsers:
    """Test ExpoPushService.send_to_users() method"""

    def test_send_to_users_success(self):
        """Test sending notification to specific users"""
        user_ids = [1, 2, 3]
        mock_tokens = [
            "ExponentPushToken[token1111111111111111]",
            "ExponentPushToken[token2222222222222222]",
            "ExponentPushToken[token3333333333333333]",
        ]

        mock_queryset = Mock()
        mock_queryset.values_list.return_value = mock_tokens

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}] * 3}
        mock_response.raise_for_status = Mock()

        with (
            patch(
                "notification.expo_service.ExpoDeviceToken.objects.filter"
            ) as mock_filter,
            patch("notification.expo_service.requests.post") as mock_post,
        ):
            mock_filter.return_value = mock_queryset
            mock_post.return_value = mock_response

            result = ExpoPushService.send_to_users(
                user_ids=user_ids, title="Personal Message", body="Just for you"
            )

            assert result["success"] is True
            assert result["sent_count"] == 3
            assert result["target_users"] == 3

            # Verify filter was called with user_ids and notification preference check
            mock_filter.assert_called_once_with(
                user_id__in=user_ids,
                is_active=True,
                user__preference__notifications_enabled=True,
            )

    def test_send_to_users_no_tokens_found(self):
        """Test sending to users with no active tokens"""
        user_ids = [99, 100, 101]

        mock_queryset = Mock()
        mock_queryset.values_list.return_value = []

        with patch(
            "notification.expo_service.ExpoDeviceToken.objects.filter"
        ) as mock_filter:
            mock_filter.return_value = mock_queryset

            result = ExpoPushService.send_to_users(
                user_ids=user_ids, title="Test", body="Test Body"
            )

            assert result["success"] is False
            assert "No active Expo tokens found" in result["error"]
            assert result["sent_count"] == 0
            assert result["target_users"] == 3

    def test_send_to_users_single_user(self):
        """Test sending to a single user"""
        user_ids = [5]
        mock_tokens = ["ExponentPushToken[singletoken111111111]"]

        mock_queryset = Mock()
        mock_queryset.values_list.return_value = mock_tokens

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}]}
        mock_response.raise_for_status = Mock()

        with (
            patch(
                "notification.expo_service.ExpoDeviceToken.objects.filter"
            ) as mock_filter,
            patch("notification.expo_service.requests.post") as mock_post,
        ):
            mock_filter.return_value = mock_queryset
            mock_post.return_value = mock_response

            result = ExpoPushService.send_to_users(
                user_ids=user_ids, title="Single User", body="Message"
            )

            assert result["success"] is True
            assert result["sent_count"] == 1
            assert result["target_users"] == 1

    def test_send_to_users_with_data(self):
        """Test sending to users with custom data"""
        user_ids = [10, 20]
        mock_tokens = [
            "ExponentPushToken[tokenA111111111111111]",
            "ExponentPushToken[tokenB222222222222222]",
        ]

        mock_queryset = Mock()
        mock_queryset.values_list.return_value = mock_tokens

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}] * 2}
        mock_response.raise_for_status = Mock()

        custom_data = {"episode_id": 456, "action": "play"}

        with (
            patch(
                "notification.expo_service.ExpoDeviceToken.objects.filter"
            ) as mock_filter,
            patch("notification.expo_service.requests.post") as mock_post,
        ):
            mock_filter.return_value = mock_queryset
            mock_post.return_value = mock_response

            result = ExpoPushService.send_to_users(
                user_ids=user_ids,
                title="New Episode",
                body="Watch now!",
                data=custom_data,
            )

            assert result["success"] is True

            # Verify data was included
            call_args = mock_post.call_args
            assert call_args[1]["json"]["data"] == custom_data


class TestIsValidExpoToken:
    """Test ExpoPushService._is_valid_expo_token() validation"""

    def test_valid_token(self):
        """Test valid Expo token format"""
        valid_token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"
        assert ExpoPushService._is_valid_expo_token(valid_token) is True

    def test_valid_token_long(self):
        """Test valid token with longer content"""
        valid_token = "ExponentPushToken[abcdefghijklmnopqrstuvwxyz1234567890]"
        assert ExpoPushService._is_valid_expo_token(valid_token) is True

    def test_invalid_token_no_prefix(self):
        """Test token without ExponentPushToken prefix"""
        invalid_token = "sometoken[xxxxxxxxxxxxxxxxxxxxxx]"
        assert ExpoPushService._is_valid_expo_token(invalid_token) is False

    def test_invalid_token_no_brackets(self):
        """Test token without brackets"""
        invalid_token = "ExponentPushTokenxxxxxxxxxxxxxxxxxxxxxx"
        assert ExpoPushService._is_valid_expo_token(invalid_token) is False

    def test_invalid_token_missing_closing_bracket(self):
        """Test token without closing bracket"""
        invalid_token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx"
        assert ExpoPushService._is_valid_expo_token(invalid_token) is False

    def test_invalid_token_too_short(self):
        """Test token that is too short"""
        invalid_token = "ExponentPushToken[x]"
        assert ExpoPushService._is_valid_expo_token(invalid_token) is False

    def test_invalid_token_empty_string(self):
        """Test empty string token"""
        assert ExpoPushService._is_valid_expo_token("") is False

    def test_invalid_token_none(self):
        """Test None token"""
        assert ExpoPushService._is_valid_expo_token(None) is False

    def test_invalid_token_not_string(self):
        """Test non-string token"""
        assert ExpoPushService._is_valid_expo_token(12345) is False
        assert ExpoPushService._is_valid_expo_token([]) is False
        assert ExpoPushService._is_valid_expo_token({}) is False

    def test_valid_token_exactly_minimum_length(self):
        """Test token at exact minimum length (>20)"""
        # 18 chars prefix + 3 chars content + 1 closing bracket = 22 total
        valid_token = "ExponentPushToken[abc]"
        assert ExpoPushService._is_valid_expo_token(valid_token) is True

    def test_invalid_token_case_sensitive(self):
        """Test token with incorrect case"""
        invalid_token = "exponentpushtoken[xxxxxxxxxxxxxxxxxxxxxx]"
        assert ExpoPushService._is_valid_expo_token(invalid_token) is False

    def test_valid_token_with_special_characters(self):
        """Test token with special characters inside brackets"""
        valid_token = "ExponentPushToken[abc-123_xyz.test]"
        assert ExpoPushService._is_valid_expo_token(valid_token) is True


class TestPayloadGeneration:
    """Test notification payload structure"""

    def test_basic_payload_structure(self):
        """Test basic notification payload contains required fields"""
        token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}]}
        mock_response.raise_for_status = Mock()

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            ExpoPushService.send_notification(to=token, title="Title", body="Body")

            payload = mock_post.call_args[1]["json"]

            # Verify required fields
            assert "to" in payload
            assert "title" in payload
            assert "body" in payload
            assert "sound" in payload
            assert "priority" in payload

            # Verify default values
            assert payload["sound"] == "default"
            assert payload["priority"] == "default"

    def test_payload_with_all_fields(self):
        """Test payload with all optional fields"""
        token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"
        custom_data = {"key": "value"}

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}]}
        mock_response.raise_for_status = Mock()

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            ExpoPushService.send_notification(
                to=token,
                title="Complete Test",
                body="All fields",
                data=custom_data,
                sound="custom",
                priority="high",
            )

            payload = mock_post.call_args[1]["json"]

            assert payload["to"] == [token]
            assert payload["title"] == "Complete Test"
            assert payload["body"] == "All fields"
            assert payload["data"] == custom_data
            assert payload["sound"] == "custom"
            assert payload["priority"] == "high"

    def test_payload_converts_single_token_to_list(self):
        """Test that single token string is converted to list"""
        token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}]}
        mock_response.raise_for_status = Mock()

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            ExpoPushService.send_notification(
                to=token, title="Test", body="Test"  # Single string
            )

            payload = mock_post.call_args[1]["json"]

            # Should be converted to list
            assert isinstance(payload["to"], list)
            assert payload["to"] == [token]

    def test_payload_excludes_none_data(self):
        """Test that None data is not included in payload"""
        token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"

        mock_response = Mock()
        mock_response.json.return_value = {"data": [{"status": "ok"}]}
        mock_response.raise_for_status = Mock()

        with patch("notification.expo_service.requests.post") as mock_post:
            mock_post.return_value = mock_response

            ExpoPushService.send_notification(
                to=token, title="Test", body="Test", data=None
            )

            payload = mock_post.call_args[1]["json"]

            # 'data' should not be in payload
            assert "data" not in payload
