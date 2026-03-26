"""
Pytest unit tests for payment_integration/services.py UnifiedPurchaseService
subscription-related methods.

Tests cover:
- Subscription creation and renewal
- Subscription cancellation (immediate and deferred)
- Subscription expiration
- Grace period handling
- Active subscription detection
- Subscription status retrieval
- Content access checking
- Subscription history retrieval
- Plan upgrades/downgrades

All external dependencies (RevenueCat, database) are mocked.
"""

from datetime import timedelta
from unittest.mock import MagicMock, Mock, patch

import pytest

from django.utils import timezone

from payment_integration.services import BILLING_PERIOD_DAYS, UnifiedPurchaseService


@pytest.mark.django_db
class TestGetActiveSubscription:
    """Test UnifiedPurchaseService.get_active_subscription() method"""

    def test_get_active_subscription_found(self):
        """Test getting active subscription when one exists"""
        service = UnifiedPurchaseService()
        mock_user = Mock()

        mock_subscription = Mock()
        mock_subscription.status = "active"
        mock_subscription.expires_at = timezone.now() + timedelta(days=30)

        with patch(
            "payment_integration.services.UserSubscription.objects.filter"
        ) as mock_filter:
            mock_queryset = Mock()
            mock_queryset.select_related.return_value.first.return_value = (
                mock_subscription
            )
            mock_filter.return_value = mock_queryset

            result = service.get_active_subscription(mock_user)

            assert result == mock_subscription
            mock_filter.assert_called_once()

    def test_get_active_subscription_none(self):
        """Test getting active subscription when none exists"""
        service = UnifiedPurchaseService()
        mock_user = Mock()

        with patch(
            "payment_integration.services.UserSubscription.objects.filter"
        ) as mock_filter:
            mock_queryset = Mock()
            mock_queryset.select_related.return_value.first.return_value = None
            mock_filter.return_value = mock_queryset

            result = service.get_active_subscription(mock_user)

            assert result is None


@pytest.mark.django_db
class TestHasActiveSubscription:
    """Test UnifiedPurchaseService.has_active_subscription() method"""

    def test_has_active_subscription_true(self):
        """Test returns True when user has active subscription"""
        service = UnifiedPurchaseService()
        mock_user = Mock()

        with patch.object(
            service, "get_active_subscription", return_value=Mock()
        ) as mock_get:
            result = service.has_active_subscription(mock_user)

            assert result is True
            mock_get.assert_called_once_with(mock_user)

    def test_has_active_subscription_false(self):
        """Test returns False when user has no active subscription"""
        service = UnifiedPurchaseService()
        mock_user = Mock()

        with patch.object(
            service, "get_active_subscription", return_value=None
        ) as mock_get:
            result = service.has_active_subscription(mock_user)

            assert result is False
            mock_get.assert_called_once_with(mock_user)


@pytest.mark.django_db
class TestGetSubscriptionStatus:
    """Test UnifiedPurchaseService.get_subscription_status() method"""

    def test_get_subscription_status_active(self):
        """Test getting status for active subscription"""
        service = UnifiedPurchaseService()
        mock_user = Mock()

        # Mock subscription config
        mock_sub_config = Mock()
        mock_sub_config.ad_free = True
        mock_sub_config.early_access = False
        mock_sub_config.exclusive_content = True
        mock_sub_config.monthly_coin_grant = 50

        mock_product = Mock()
        mock_product.name = "Monthly Premium"
        mock_product.id = 1
        mock_product.subscription_configs.first.return_value = mock_sub_config

        expires_at = timezone.now() + timedelta(days=15)
        started_at = timezone.now() - timedelta(days=15)

        mock_subscription = Mock()
        mock_subscription.id = 123
        mock_subscription.product = mock_product
        mock_subscription.status = "active"
        mock_subscription.started_at = started_at
        mock_subscription.expires_at = expires_at
        mock_subscription.auto_renew = True

        with patch.object(
            service, "get_active_subscription", return_value=mock_subscription
        ):
            result = service.get_subscription_status(mock_user)

            assert result["has_subscription"] is True
            assert result["subscription_id"] == 123
            assert result["plan_name"] == "Monthly Premium"
            assert result["plan_id"] == 1
            assert result["status"] == "active"
            assert result["days_remaining"] == 15 or result["days_remaining"] == 14
            assert result["auto_renew"] is True
            assert result["benefits"]["ad_free"] is True
            assert result["benefits"]["monthly_coin_grant"] == 50

    def test_get_subscription_status_none(self):
        """Test getting status when no subscription exists"""
        service = UnifiedPurchaseService()
        mock_user = Mock()

        with patch.object(service, "get_active_subscription", return_value=None):
            result = service.get_subscription_status(mock_user)

            assert result["has_subscription"] is False
            assert result["subscription_id"] is None
            assert result["plan_name"] is None
            assert result["plan_id"] is None
            assert result["status"] is None
            assert result["days_remaining"] == 0
            assert result["auto_renew"] is False
            assert result["benefits"] is None


@pytest.mark.django_db
class TestCreateSubscription:
    """Test UnifiedPurchaseService.create_subscription() method"""

    def test_create_subscription_new_user(self):
        """Test creating subscription for user with no existing subscription"""
        service = UnifiedPurchaseService()

        mock_user = Mock()
        mock_user.email = "user@example.com"

        mock_sub_config = Mock()
        mock_sub_config.billing_period = "monthly"

        mock_product = Mock()
        mock_product.id = 1
        mock_product.name = "Monthly Premium"
        mock_product.subscription_configs.first.return_value = mock_sub_config

        mock_subscription = Mock()
        mock_subscription.id = 123

        with patch.object(service, "get_active_subscription", return_value=None):
            with patch(
                "payment_integration.services.UserSubscription.objects.create"
            ) as mock_create:
                mock_create.return_value = mock_subscription

                result = service.create_subscription(
                    user=mock_user,
                    product=mock_product,
                    revenuecat_subscriber_id="rc_123",
                    original_transaction_id="txn_456",
                )

                assert result == mock_subscription
                mock_create.assert_called_once()

                call_kwargs = mock_create.call_args[1]
                assert call_kwargs["user"] == mock_user
                assert call_kwargs["product"] == mock_product
                assert call_kwargs["status"] == "active"
                assert call_kwargs["revenuecat_subscriber_id"] == "rc_123"
                assert call_kwargs["original_transaction_id"] == "txn_456"
                assert call_kwargs["auto_renew"] is True

    def test_create_subscription_extends_existing_same_product(self):
        """Test creating subscription extends existing subscription for same product"""
        service = UnifiedPurchaseService()

        mock_user = Mock()

        mock_sub_config = Mock()
        mock_sub_config.billing_period = "monthly"

        mock_product = Mock()
        mock_product.id = 1
        mock_product.subscription_configs.first.return_value = mock_sub_config

        existing_subscription = Mock()
        existing_subscription.product_id = 1
        existing_subscription.expires_at = timezone.now() + timedelta(days=10)

        new_expires = timezone.now() + timedelta(days=40)

        with patch.object(
            service, "get_active_subscription", return_value=existing_subscription
        ):
            result = service.create_subscription(
                user=mock_user,
                product=mock_product,
                expires_at=new_expires,
            )

            assert result == existing_subscription
            assert existing_subscription.expires_at == new_expires
            assert existing_subscription.auto_renew is True
            existing_subscription.save.assert_called_once()

    def test_create_subscription_cancels_existing_different_product(self):
        """Test creating subscription cancels existing subscription for different product"""
        service = UnifiedPurchaseService()

        mock_user = Mock()
        mock_user.email = "user@example.com"

        mock_sub_config = Mock()
        mock_sub_config.billing_period = "yearly"

        mock_product = Mock()
        mock_product.id = 2  # Different product
        mock_product.name = "Yearly Premium"
        mock_product.subscription_configs.first.return_value = mock_sub_config

        existing_subscription = Mock()
        existing_subscription.product_id = 1  # Original product
        existing_subscription.status = "active"

        new_subscription = Mock()
        new_subscription.id = 456

        with patch.object(
            service, "get_active_subscription", return_value=existing_subscription
        ):
            with patch(
                "payment_integration.services.UserSubscription.objects.create"
            ) as mock_create:
                mock_create.return_value = new_subscription

                result = service.create_subscription(
                    user=mock_user,
                    product=mock_product,
                )

                # Old subscription should be cancelled
                assert existing_subscription.status == "cancelled"
                assert existing_subscription.cancelled_at is not None
                existing_subscription.save.assert_called()

                # New subscription should be created
                assert result == new_subscription
                mock_create.assert_called_once()

    def test_create_subscription_calculates_expiry_from_billing_period(self):
        """Test expiry is calculated from billing period if not provided"""
        service = UnifiedPurchaseService()

        mock_user = Mock()
        mock_user.email = "user@example.com"

        mock_sub_config = Mock()
        mock_sub_config.billing_period = "monthly"

        mock_product = Mock()
        mock_product.id = 1
        mock_product.name = "Monthly Premium"
        mock_product.subscription_configs.first.return_value = mock_sub_config

        mock_subscription = Mock()

        with patch.object(service, "get_active_subscription", return_value=None):
            with patch(
                "payment_integration.services.UserSubscription.objects.create"
            ) as mock_create:
                mock_create.return_value = mock_subscription

                service.create_subscription(user=mock_user, product=mock_product)

                call_kwargs = mock_create.call_args[1]
                # Should be approximately 30 days from now
                expected_days = BILLING_PERIOD_DAYS["monthly"]
                expires_diff = (
                    call_kwargs["expires_at"] - call_kwargs["started_at"]
                ).days
                assert expires_diff == expected_days


@pytest.mark.django_db
class TestRenewSubscription:
    """Test UnifiedPurchaseService.renew_subscription() method"""

    def test_renew_subscription_with_new_expiry(self):
        """Test renewing subscription with explicit new expiry date"""
        service = UnifiedPurchaseService()

        mock_sub_config = Mock()
        mock_sub_config.billing_period = "monthly"

        mock_product = Mock()
        mock_product.subscription_configs.first.return_value = mock_sub_config

        mock_subscription = Mock()
        mock_subscription.id = 123
        mock_subscription.user.email = "user@example.com"
        mock_subscription.product = mock_product
        mock_subscription.expires_at = timezone.now() + timedelta(days=5)

        new_expiry = timezone.now() + timedelta(days=35)

        result = service.renew_subscription(mock_subscription, new_expiry)

        assert result == mock_subscription
        assert mock_subscription.expires_at == new_expiry
        assert mock_subscription.status == "active"
        assert mock_subscription.auto_renew is True
        mock_subscription.save.assert_called_once()

    def test_renew_subscription_calculates_expiry(self):
        """Test renewing subscription calculates expiry from billing period"""
        service = UnifiedPurchaseService()

        current_expiry = timezone.now() + timedelta(days=5)

        mock_sub_config = Mock()
        mock_sub_config.billing_period = "monthly"

        mock_product = Mock()
        mock_product.subscription_configs.first.return_value = mock_sub_config

        mock_subscription = Mock()
        mock_subscription.id = 123
        mock_subscription.user.email = "user@example.com"
        mock_subscription.product = mock_product
        mock_subscription.expires_at = current_expiry

        result = service.renew_subscription(mock_subscription, None)

        assert result == mock_subscription
        # Should extend by 30 days from current expiry
        expected_expiry = current_expiry + timedelta(days=30)
        assert mock_subscription.expires_at == expected_expiry
        mock_subscription.save.assert_called_once()


@pytest.mark.django_db
class TestCancelSubscription:
    """Test UnifiedPurchaseService.cancel_subscription() method"""

    def test_cancel_subscription_deferred(self):
        """Test cancelling subscription to expire at end of period"""
        service = UnifiedPurchaseService()

        original_expiry = timezone.now() + timedelta(days=15)

        mock_subscription = Mock()
        mock_subscription.id = 123
        mock_subscription.user.email = "user@example.com"
        mock_subscription.expires_at = original_expiry

        result = service.cancel_subscription(mock_subscription, immediate=False)

        assert result == mock_subscription
        assert mock_subscription.status == "cancelled"
        assert mock_subscription.auto_renew is False
        assert mock_subscription.cancelled_at is not None
        # Expiry should remain unchanged for deferred cancellation
        assert mock_subscription.expires_at == original_expiry
        mock_subscription.save.assert_called_once()

    def test_cancel_subscription_immediate(self):
        """Test cancelling subscription immediately"""
        service = UnifiedPurchaseService()

        mock_subscription = Mock()
        mock_subscription.id = 123
        mock_subscription.user.email = "user@example.com"
        mock_subscription.expires_at = timezone.now() + timedelta(days=15)

        result = service.cancel_subscription(mock_subscription, immediate=True)

        assert result == mock_subscription
        assert mock_subscription.status == "cancelled"
        assert mock_subscription.auto_renew is False
        assert mock_subscription.cancelled_at is not None
        # Expiry should be set to now for immediate cancellation
        # (checking it's within a few seconds of now)
        time_diff = abs((mock_subscription.expires_at - timezone.now()).total_seconds())
        assert time_diff < 5
        mock_subscription.save.assert_called_once()


@pytest.mark.django_db
class TestExpireSubscription:
    """Test UnifiedPurchaseService.expire_subscription() method"""

    def test_expire_subscription(self):
        """Test expiring a subscription"""
        service = UnifiedPurchaseService()

        mock_subscription = Mock()
        mock_subscription.id = 123
        mock_subscription.user.email = "user@example.com"

        result = service.expire_subscription(mock_subscription)

        assert result == mock_subscription
        assert mock_subscription.status == "expired"
        assert mock_subscription.auto_renew is False
        mock_subscription.save.assert_called_once()


@pytest.mark.django_db
class TestSetGracePeriod:
    """Test UnifiedPurchaseService.set_grace_period() method"""

    def test_set_grace_period(self):
        """Test setting subscription to grace period"""
        service = UnifiedPurchaseService()

        mock_subscription = Mock()
        mock_subscription.id = 123
        mock_subscription.user.email = "user@example.com"

        result = service.set_grace_period(mock_subscription)

        assert result == mock_subscription
        assert mock_subscription.status == "grace_period"
        mock_subscription.save.assert_called_once()


@pytest.mark.django_db
class TestCheckContentAccess:
    """Test UnifiedPurchaseService.check_content_access() method"""

    def test_check_content_access_with_subscription(self):
        """Test content access check with active subscription"""
        service = UnifiedPurchaseService()
        mock_user = Mock()

        expires_at = timezone.now() + timedelta(days=15)

        mock_product = Mock()
        mock_product.name = "Monthly Premium"

        mock_subscription = Mock()
        mock_subscription.product = mock_product
        mock_subscription.expires_at = expires_at

        with patch.object(
            service, "get_active_subscription", return_value=mock_subscription
        ):
            result = service.check_content_access(mock_user)

            assert result["has_access"] is True
            assert result["access_type"] == "subscription"
            assert result["plan_name"] == "Monthly Premium"
            assert result["expires_at"] is not None

    def test_check_content_access_without_subscription(self):
        """Test content access check without subscription"""
        service = UnifiedPurchaseService()
        mock_user = Mock()

        with patch.object(service, "get_active_subscription", return_value=None):
            result = service.check_content_access(mock_user)

            assert result["has_access"] is False
            assert result["access_type"] is None
            assert result["plan_name"] is None
            assert result["expires_at"] is None


@pytest.mark.django_db
class TestGetSubscriptionHistory:
    """Test UnifiedPurchaseService.get_subscription_history() method"""

    def test_get_subscription_history(self):
        """Test getting subscription history"""
        service = UnifiedPurchaseService()
        mock_user = Mock()

        mock_product = Mock()
        mock_product.name = "Monthly Premium"
        mock_product.id = 1

        started_at = timezone.now() - timedelta(days=60)
        expires_at = timezone.now() - timedelta(days=30)
        cancelled_at = timezone.now() - timedelta(days=35)

        mock_subscription = Mock()
        mock_subscription.id = 123
        mock_subscription.product = mock_product
        mock_subscription.status = "expired"
        mock_subscription.started_at = started_at
        mock_subscription.expires_at = expires_at
        mock_subscription.cancelled_at = cancelled_at
        mock_subscription.auto_renew = False

        with patch(
            "payment_integration.services.UserSubscription.objects.filter"
        ) as mock_filter:
            mock_queryset = MagicMock()
            mock_queryset.select_related.return_value.order_by.return_value.__getitem__.return_value = [
                mock_subscription
            ]
            mock_filter.return_value = mock_queryset

            result = service.get_subscription_history(mock_user, limit=10)

            assert len(result) == 1
            assert result[0]["subscription_id"] == 123
            assert result[0]["plan_name"] == "Monthly Premium"
            assert result[0]["plan_id"] == 1
            assert result[0]["status"] == "expired"
            assert result[0]["auto_renew"] is False


@pytest.mark.django_db
class TestBillingPeriodDays:
    """Test BILLING_PERIOD_DAYS constant values"""

    def test_billing_period_days_values(self):
        """Test billing period to days mapping is correct"""
        assert BILLING_PERIOD_DAYS["weekly"] == 7
        assert BILLING_PERIOD_DAYS["monthly"] == 30
        assert BILLING_PERIOD_DAYS["quarterly"] == 90
        assert BILLING_PERIOD_DAYS["yearly"] == 365
        assert BILLING_PERIOD_DAYS["lifetime"] == 36500


@pytest.mark.django_db
class TestUnifiedPurchaseServiceInitialization:
    """Test UnifiedPurchaseService initialization"""

    def test_service_initializes_with_revenuecat(self):
        """Test service initializes RevenueCat client"""
        with patch("payment_integration.services.RevenueCatService") as mock_revenuecat:
            service = UnifiedPurchaseService()

            mock_revenuecat.assert_called_once()
            assert service.revenuecat is not None
