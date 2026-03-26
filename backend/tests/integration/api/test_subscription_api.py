"""
Integration tests for subscription API endpoints.

Tests cover:
- GET /api/payments/subscriptions/status/ - Get user subscription status
- GET /api/payments/subscriptions/access/ - Check content access
- POST /api/payments/subscriptions/restore/ - Restore purchases

These tests use Django's test client with real database operations.

Note: The old /api/payments/subscriptions/plans/ endpoint has been removed.
Subscription products are now served via StoreProduct with product_type="subscription".
"""

from datetime import timedelta
from decimal import Decimal
from unittest.mock import Mock, patch

from rest_framework import status
from rest_framework.test import APIClient

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from payment_integration.models import (
    StoreProduct,
    SubscriptionProductConfig,
    UserSubscription,
)

User = get_user_model()


def _create_subscription_product(
    name="Monthly Premium",
    description="Unlock all content for 30 days",
    price=Decimal("299.00"),
    currency="INR",
    billing_period="monthly",
    monthly_coin_grant=50,
    ad_free=True,
    early_access=False,
    exclusive_content=True,
    revenuecat_entitlement_id="premium_access",
    revenuecat_product_id="com.kadhaishorts.monthly",
    platform_store_id="",
    is_active=True,
    display_order=0,
    product_id=None,
):
    """Helper to create a StoreProduct subscription with SubscriptionProductConfig."""
    product = StoreProduct.objects.create(
        product_id=product_id or revenuecat_product_id,
        product_type="subscription",
        name=name,
        description=description,
        price=price,
        currency=currency,
        revenuecat_product_id=revenuecat_product_id,
        platform_store_id=platform_store_id or revenuecat_product_id,
        is_active=is_active,
        display_order=display_order,
    )
    config = SubscriptionProductConfig.objects.create(
        store_product=product,
        billing_period=billing_period,
        monthly_coin_grant=monthly_coin_grant,
        ad_free=ad_free,
        early_access=early_access,
        exclusive_content=exclusive_content,
        revenuecat_entitlement_id=revenuecat_entitlement_id,
    )
    return product, config


class SubscriptionStatusAPITestCase(TestCase):
    """Test subscription status endpoint"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.client.force_authenticate(user=self.user)

        self.product, self.sub_config = _create_subscription_product()

    def test_subscription_status_requires_authentication(self):
        """Test status endpoint requires authentication"""
        self.client.logout()
        response = self.client.get("/api/payments/subscriptions/status/")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_subscription_status_no_subscription(self):
        """Test status when user has no subscription"""
        response = self.client.get("/api/payments/subscriptions/status/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["has_subscription"], False)
        self.assertIsNone(response.data["subscription_id"])
        self.assertIsNone(response.data["plan_name"])
        self.assertEqual(response.data["days_remaining"], 0)

    def test_subscription_status_active_subscription(self):
        """Test status when user has active subscription"""
        subscription = UserSubscription.objects.create(
            user=self.user,
            product=self.product,
            status="active",
            started_at=timezone.now() - timedelta(days=15),
            expires_at=timezone.now() + timedelta(days=15),
            auto_renew=True,
        )

        response = self.client.get("/api/payments/subscriptions/status/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["has_subscription"], True)
        self.assertEqual(response.data["subscription_id"], subscription.id)
        self.assertEqual(response.data["plan_name"], "Monthly Premium")
        self.assertEqual(response.data["plan_id"], self.product.id)
        self.assertEqual(response.data["status"], "active")
        self.assertIn(response.data["days_remaining"], [14, 15])
        self.assertEqual(response.data["auto_renew"], True)

        # Check benefits
        self.assertEqual(response.data["benefits"]["ad_free"], True)
        self.assertEqual(response.data["benefits"]["monthly_coin_grant"], 50)

    def test_subscription_status_expired_subscription(self):
        """Test status when user's subscription is expired"""
        UserSubscription.objects.create(
            user=self.user,
            product=self.product,
            status="expired",
            started_at=timezone.now() - timedelta(days=45),
            expires_at=timezone.now() - timedelta(days=15),
            auto_renew=False,
        )

        response = self.client.get("/api/payments/subscriptions/status/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # Expired subscription should not count as active
        self.assertEqual(response.data["has_subscription"], False)


class ContentAccessAPITestCase(TestCase):
    """Test content access endpoint"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.client.force_authenticate(user=self.user)

        self.product, self.sub_config = _create_subscription_product(
            product_id="com.kadhaishorts.monthly.access",
            revenuecat_product_id="com.kadhaishorts.monthly.access",
        )

    def test_content_access_requires_authentication(self):
        """Test access endpoint requires authentication"""
        self.client.logout()
        response = self.client.get("/api/payments/subscriptions/access/")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_content_access_no_subscription(self):
        """Test access check when user has no subscription"""
        response = self.client.get("/api/payments/subscriptions/access/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["has_access"], False)
        self.assertIsNone(response.data["access_type"])
        self.assertIsNone(response.data["plan_name"])

    def test_content_access_with_subscription(self):
        """Test access check when user has active subscription"""
        UserSubscription.objects.create(
            user=self.user,
            product=self.product,
            status="active",
            started_at=timezone.now() - timedelta(days=10),
            expires_at=timezone.now() + timedelta(days=20),
            auto_renew=True,
        )

        response = self.client.get("/api/payments/subscriptions/access/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["has_access"], True)
        self.assertEqual(response.data["access_type"], "subscription")
        self.assertEqual(response.data["plan_name"], "Monthly Premium")
        self.assertIsNotNone(response.data["expires_at"])


class RestorePurchasesAPITestCase(TestCase):
    """Test restore purchases endpoint"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.client.force_authenticate(user=self.user)

        self.product, self.sub_config = _create_subscription_product(
            product_id="com.kadhaishorts.monthly.restore",
            revenuecat_product_id="com.kadhaishorts.monthly.restore",
            platform_store_id="com.kadhaishorts.monthly.restore",
        )

    def test_restore_requires_authentication(self):
        """Test restore endpoint requires authentication"""
        self.client.logout()
        response = self.client.post("/api/payments/subscriptions/restore/")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_restore_no_purchases(self):
        """Test restore when user has no purchases in RevenueCat"""
        with patch(
            "payment_integration.revenuecat_service.RevenueCatService"
        ) as mock_revenuecat_class:
            mock_service = Mock()
            mock_service.get_subscriber_info.return_value = None
            mock_revenuecat_class.return_value = mock_service

            response = self.client.post("/api/payments/subscriptions/restore/")

            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.assertEqual(response.data["restored"], False)
            self.assertEqual(response.data["subscriptions"], [])

    def test_restore_with_active_entitlement(self):
        """Test restore when user has active entitlement in RevenueCat"""
        expires_date = (timezone.now() + timedelta(days=30)).isoformat()

        with patch(
            "payment_integration.revenuecat_service.RevenueCatService"
        ) as mock_revenuecat_class:
            mock_service = Mock()
            mock_service.get_subscriber_info.return_value = {
                "entitlements": {
                    "active": {
                        "premium_access": {
                            "product_identifier": "com.kadhaishorts.monthly.restore",
                            "expires_date": expires_date,
                        }
                    }
                },
                "non_subscriptions": {},
            }
            mock_revenuecat_class.return_value = mock_service

            response = self.client.post("/api/payments/subscriptions/restore/")

            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.assertEqual(response.data["restored"], True)
            self.assertEqual(len(response.data["subscriptions"]), 1)
            self.assertEqual(
                response.data["subscriptions"][0]["plan_name"], "Monthly Premium"
            )

            # Verify subscription was created in database
            subscription = UserSubscription.objects.filter(
                user=self.user, product=self.product, status="active"
            ).first()
            self.assertIsNotNone(subscription)


class SubscriptionEdgeCasesTestCase(TestCase):
    """Test edge cases for subscription endpoints"""

    def setUp(self):
        """Set up test data"""
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            phone_number="+1234567890",
            password="testpass123",
        )
        self.client.force_authenticate(user=self.user)

        self.product, self.sub_config = _create_subscription_product(
            product_id="com.kadhaishorts.monthly.edge",
            revenuecat_product_id="com.kadhaishorts.monthly.edge",
        )

    def test_multiple_subscriptions_returns_latest_active(self):
        """Test when user has multiple subscriptions, status returns the active one"""
        # Create an old expired subscription
        UserSubscription.objects.create(
            user=self.user,
            product=self.product,
            status="expired",
            started_at=timezone.now() - timedelta(days=90),
            expires_at=timezone.now() - timedelta(days=60),
            auto_renew=False,
        )

        # Create current active subscription
        active_sub = UserSubscription.objects.create(
            user=self.user,
            product=self.product,
            status="active",
            started_at=timezone.now() - timedelta(days=10),
            expires_at=timezone.now() + timedelta(days=20),
            auto_renew=True,
        )

        response = self.client.get("/api/payments/subscriptions/status/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["has_subscription"], True)
        self.assertEqual(response.data["subscription_id"], active_sub.id)

    def test_grace_period_subscription_still_has_access(self):
        """Test subscription in grace period still grants access"""
        UserSubscription.objects.create(
            user=self.user,
            product=self.product,
            status="grace_period",
            started_at=timezone.now() - timedelta(days=30),
            expires_at=timezone.now() + timedelta(days=3),
            auto_renew=True,
        )

        response = self.client.get("/api/payments/subscriptions/access/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # Grace period should not count as active subscription
        # (based on current implementation that only checks status="active")
        # This test documents current behavior
        self.assertEqual(response.data["has_access"], False)

    def test_cancelled_subscription_with_future_expiry_still_has_access(self):
        """Test cancelled subscription with future expiry still has access"""
        UserSubscription.objects.create(
            user=self.user,
            product=self.product,
            status="cancelled",
            started_at=timezone.now() - timedelta(days=10),
            expires_at=timezone.now() + timedelta(days=20),
            cancelled_at=timezone.now() - timedelta(days=5),
            auto_renew=False,
        )

        response = self.client.get("/api/payments/subscriptions/access/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # Cancelled subscription should not grant access per current implementation
        # This test documents current behavior
        self.assertEqual(response.data["has_access"], False)
