import json
import logging
from datetime import timezone as dt_timezone

from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from django.conf import settings
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt

from coin_management.services import CoinAccountService
from core.feature_flags import is_feature_enabled
from utils.etag_utils import etag_response
from utils.request_utils import get_client_ip

from .models import CoinSystemConfig, PurchaseFailure, PurchaseOrder, StoreProduct
from .serializers import (
    PurchaseOrderSerializer,
    StoreProductSerializer,
    UnifiedVerifyPurchaseSerializer,
    UserSubscriptionSerializer,
)
from .services import UnifiedPurchaseService

logger = logging.getLogger(__name__)


class CoinPackagesView(APIView):
    """Get available coin packages for purchase, filtered by whether the user is new."""

    def get(self, request):
        """Return active coin packages relevant to the requesting user.

        If the user is authenticated and their account is within the
        configured new-user validity window, only new-user-only
        products are returned.  Otherwise only regular products are returned.

        Response shape:
            {
                "is_new_user": <bool>,
                "new_user_validity_days": <int>,
                "packages": [...]
            }
        """
        from datetime import timedelta

        from django.utils import timezone

        if not is_feature_enabled("enable_coin_system"):
            return Response(
                {"is_new_user": False, "new_user_validity_days": 0, "packages": []},
                status=status.HTTP_200_OK,
            )

        config = CoinSystemConfig.get_solo()

        if request.user.is_authenticated:
            cutoff = request.user.date_joined + timedelta(
                days=config.new_user_validity_days
            )
            is_new_user = timezone.now() <= cutoff
        else:
            is_new_user = False

        # Query StoreProduct coin packages with their configs
        products = StoreProduct.objects.filter(
            is_active=True,
            product_type=StoreProduct.ProductType.COIN_PACKAGE,
        ).prefetch_related("coin_configs")

        # Filter by new-user flag and build flat response
        packages = []
        for product in products:
            coin_config = product.coin_configs.first()
            if not coin_config:
                continue
            if coin_config.for_new_users_only != is_new_user:
                continue
            packages.append(
                {
                    "id": product.id,
                    "name": product.name,
                    "coins": coin_config.coins,
                    "bonus_coins": coin_config.bonus_coins,
                    "total_coins": coin_config.total_coins,
                    "price": str(product.price),
                    "currency": product.currency,
                    "platform_store_id": product.platform_store_id,
                    "revenuecat_product_id": product.revenuecat_product_id,
                    "is_active": product.is_active,
                    "display_order": product.display_order,
                    "for_new_users_only": coin_config.for_new_users_only,
                }
            )

        data = {
            "is_new_user": is_new_user,
            "new_user_validity_days": config.new_user_validity_days,
            "packages": packages,
        }
        return etag_response(request, data)


class RefundRequestView(APIView):
    """Handle refund requests"""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        """Create refund request"""
        try:
            order_id = request.data.get("order_id")
            reason = request.data.get("reason")
            refund_amount = request.data.get("refund_amount")

            if not all([order_id, reason]):
                return Response(
                    {"error": "Order ID and reason are required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            service = UnifiedPurchaseService()
            result = service.process_refund(
                order_id=order_id, refund_amount=refund_amount, reason=reason
            )

            if result["success"]:
                return Response(
                    {
                        "success": True,
                        "refund_request_id": result.get("refund_request_id"),
                        "coins_refunded": result.get("coins_deducted"),
                        "amount_refunded": result.get("refund_amount"),
                    },
                    status=status.HTTP_201_CREATED,
                )
            else:
                return Response(
                    {"error": result["error"]}, status=status.HTTP_400_BAD_REQUEST
                )

        except Exception as e:
            logger.error(f"Failed to create refund request: {str(e)}")
            return Response(
                {"error": "Failed to create refund request"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class UserPaymentDashboardView(APIView):
    """User payment dashboard with purchase history"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        # Get recent orders - optimized with select_related to avoid N+1 queries
        orders = (
            PurchaseOrder.objects.filter(user=user)
            .select_related("user", "product")
            .order_by("-created_at")[:10]
        )

        response_data = {
            "recent_orders": PurchaseOrderSerializer(orders, many=True).data,
            "user_id": user.id,
        }

        # Only include coin balance if coin system is enabled
        if is_feature_enabled("enable_coin_system"):
            current_coins = CoinAccountService.get_balance(user)
            response_data["current_coins"] = current_coins

        return Response(response_data)


def _handle_expiration(webhook_data):
    """Handle subscription expiration webhook"""
    # Implementation for handling expirations


class PurchaseHistoryView(APIView):
    """Get user's purchase history"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            service = UnifiedPurchaseService()
            history = service.get_purchase_history(request.user)
            return etag_response(request, history)
        except Exception as e:
            logger.error(f"Failed to get purchase history: {str(e)}")
            return Response(
                {"error": "Failed to get purchase history"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


@method_decorator(csrf_exempt, name="dispatch")
class RevenueCatWebhookView(APIView):
    """
    Industry-standard RevenueCat webhook handler for automated purchase verification.

    This is the ONLY webhook endpoint - all purchases route through
    UnifiedPurchaseService.complete_purchase().
    """

    permission_classes = []  # Webhooks use Authorization header authentication

    def post(self, request):
        """
        Processes RevenueCat webhook events for purchase verification.
        """
        try:
            # Log webhook receipt
            logger.info("Received RevenueCat webhook")
            logger.debug(f"Webhook headers: {dict(request.headers)}")

            # Validate Authorization header for security
            auth_header = request.headers.get("Authorization", "")
            if not self._verify_authorization(auth_header):
                logger.warning(
                    f"Invalid RevenueCat webhook authorization: '{auth_header[:20]}...'"
                )
                return Response(
                    {"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED
                )

            event_data = request.data.get("event", {})
            event_type = event_data.get("type", "")

            logger.info(f"Processing RevenueCat webhook event: {event_type}")
            logger.debug(f"Event data: {json.dumps(event_data, indent=2)}")

            # Handle purchase events -- unified via StoreProduct lookup
            if event_type in ["INITIAL_PURCHASE", "NON_RENEWING_PURCHASE"]:
                result = self._handle_unified_purchase(event_data)

                if result["success"]:
                    return Response(
                        {"status": "success", "order_id": result.get("order_id")},
                        status=status.HTTP_200_OK,
                    )
                else:
                    return Response(
                        {"status": "failed", "error": result.get("error")},
                        status=status.HTTP_200_OK,  # Return 200 to prevent retry
                    )

            # Handle subscription renewal
            if event_type == "RENEWAL":
                result = self._handle_subscription_renewal(event_data)
                return Response(
                    {"status": "success" if result["success"] else "failed"},
                    status=status.HTTP_200_OK,
                )

            # Handle subscription cancellation
            if event_type == "CANCELLATION":
                result = self._handle_subscription_cancellation(event_data)
                return Response(
                    {"status": "success" if result["success"] else "failed"},
                    status=status.HTTP_200_OK,
                )

            # Handle subscription expiration
            if event_type == "EXPIRATION":
                result = self._handle_subscription_expiration(event_data)
                return Response(
                    {"status": "success" if result["success"] else "failed"},
                    status=status.HTTP_200_OK,
                )

            # Handle billing issues (grace period)
            if event_type == "BILLING_ISSUE":
                result = self._handle_billing_issue(event_data)
                return Response(
                    {"status": "success" if result["success"] else "failed"},
                    status=status.HTTP_200_OK,
                )

            # Handle product change (plan upgrade/downgrade)
            if event_type == "PRODUCT_CHANGE":
                result = self._handle_product_change(event_data)
                return Response(
                    {"status": "success" if result["success"] else "failed"},
                    status=status.HTTP_200_OK,
                )

            # Acknowledge other events without processing
            logger.info(f"Event {event_type} acknowledged but not processed")
            return Response({"status": "acknowledged"}, status=status.HTTP_200_OK)

        except Exception as e:
            logger.error(f"RevenueCat webhook processing failed: {e}", exc_info=True)
            return Response(
                {"error": "Webhook processing failed"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def _handle_unified_purchase(self, event_data):
        """
        Unified purchase handler. Single StoreProduct lookup routes to
        the correct completion logic via UnifiedPurchaseService.
        """
        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")
        store_transaction_id = event_data.get("transaction_id", "")
        revenuecat_transaction_id = event_data.get("original_transaction_id", "")

        if not all([app_user_id, product_id, store_transaction_id]):
            return {"success": False, "error": "Missing required fields"}

        try:
            user = User.objects.get(id=app_user_id)
        except User.DoesNotExist:
            return {"success": False, "error": "User not found"}

        service = UnifiedPurchaseService()
        product = service.find_product(product_id)

        if not product:
            logger.error(
                f"Product not found for webhook: {product_id} " f"(User: {app_user_id})"
            )
            return {"success": False, "error": "Product not found"}

        # Extract episode_id/show_id from subscriber attributes
        subscriber_attrs = event_data.get("subscriber_attributes", {})
        episode_id = None
        show_id = None

        pending_ep = subscriber_attrs.get("pending_episode_id", {})
        if pending_ep and pending_ep.get("value"):
            try:
                episode_id = int(pending_ep["value"])
            except (ValueError, TypeError):
                pass

        pending_show = subscriber_attrs.get("pending_show_id", {})
        if pending_show and pending_show.get("value"):
            try:
                show_id = int(pending_show["value"])
            except (ValueError, TypeError):
                pass

        platform = "ios" if "apple" in store_transaction_id.lower() else "android"

        result = service.complete_purchase(
            user=user,
            platform_store_id=product_id,
            store_transaction_id=store_transaction_id,
            platform=platform,
            revenuecat_transaction_id=revenuecat_transaction_id,
            episode_id=episode_id,
            show_id=show_id,
        )

        if result.get("success"):
            logger.info(
                f"Unified purchase completed via webhook - "
                f"User: {user.email}, Product: {product.product_id}"
            )
        return result

    def _verify_authorization(self, auth_header):
        """
        Validates RevenueCat webhook Authorization header for security.
        """
        authorization_secret = getattr(settings, "REVENUECAT_AUTHORIZATION_SECRET", "")

        # Development mode: No secret configured, allow all webhooks
        if not authorization_secret:
            logger.warning(
                "REVENUECAT_AUTHORIZATION_SECRET not configured - "
                "SKIPPING authorization verification (INSECURE!)"
            )
            logger.warning(
                "Set REVENUECAT_AUTHORIZATION_SECRET environment variable for production"
            )
            return True

        # Production mode: Secret configured, require matching Authorization header
        if not auth_header:
            logger.error(
                "No Authorization header provided, but "
                "REVENUECAT_AUTHORIZATION_SECRET is set"
            )
            return False

        # Compare authorization values (case-sensitive)
        is_valid = auth_header == authorization_secret
        if not is_valid:
            logger.error("Authorization header mismatch!")
            logger.error(f"   Expected: {authorization_secret[:20]}...")
            logger.error(f"   Got: {auth_header[:20]}...")
        else:
            logger.info("Authorization verified successfully")

        return is_valid

    def _handle_subscription_renewal(self, event_data):
        """Handle subscription renewal event."""
        from datetime import datetime

        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")
        expires_date = event_data.get("expiration_at_ms") or event_data.get(
            "expires_date"
        )

        logger.info(f"Processing subscription renewal - User: {app_user_id}")

        try:
            user = User.objects.get(id=app_user_id)
            product = StoreProduct.objects.get(
                platform_store_id=product_id,
                product_type=StoreProduct.ProductType.SUBSCRIPTION,
            )

            # Find active subscription
            from .models import UserSubscription

            subscription = UserSubscription.objects.filter(
                user=user,
                product=product,
                status__in=["active", "grace_period"],
            ).first()

            if not subscription:
                logger.warning("No active subscription found for renewal")
                # Create new subscription
                service = UnifiedPurchaseService()
                return self._handle_unified_purchase(event_data)

            # Parse new expiration date
            new_expires_at = None
            if expires_date:
                if isinstance(expires_date, (int, float)):
                    new_expires_at = datetime.fromtimestamp(
                        expires_date / 1000, tz=dt_timezone.utc
                    )
                else:
                    new_expires_at = datetime.fromisoformat(
                        str(expires_date).replace("Z", "+00:00")
                    )

            service = UnifiedPurchaseService()
            service.renew_subscription(subscription, new_expires_at)

            logger.info(
                f"Subscription renewed - ID: {subscription.id}, "
                f"New expires: {new_expires_at}"
            )

            return {"success": True, "subscription_id": subscription.id}

        except User.DoesNotExist:
            logger.error(f"User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}
        except StoreProduct.DoesNotExist:
            logger.error(f"Subscription product not found: {product_id}")
            return {"success": False, "error": "Subscription product not found"}
        except Exception as e:
            logger.error(f"Error handling subscription renewal: {e}", exc_info=True)
            return {"success": False, "error": str(e)}

    def _handle_subscription_cancellation(self, event_data):
        """Handle subscription cancellation event."""
        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")

        logger.info(f"Processing subscription cancellation - User: {app_user_id}")

        try:
            user = User.objects.get(id=app_user_id)
            product = StoreProduct.objects.get(
                platform_store_id=product_id,
                product_type=StoreProduct.ProductType.SUBSCRIPTION,
            )

            from .models import UserSubscription

            subscription = UserSubscription.objects.filter(
                user=user,
                product=product,
                status="active",
            ).first()

            if not subscription:
                logger.warning("No active subscription found to cancel")
                return {"success": True, "message": "No active subscription"}

            service = UnifiedPurchaseService()
            service.cancel_subscription(subscription, immediate=False)

            logger.info(f"Subscription cancelled - ID: {subscription.id}")

            return {"success": True, "subscription_id": subscription.id}

        except User.DoesNotExist:
            logger.error(f"User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}
        except StoreProduct.DoesNotExist:
            logger.error(f"Subscription product not found: {product_id}")
            return {"success": False, "error": "Subscription product not found"}
        except Exception as e:
            logger.error(f"Error handling cancellation: {e}", exc_info=True)
            return {"success": False, "error": str(e)}

    def _handle_subscription_expiration(self, event_data):
        """Handle subscription expiration event."""
        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")

        logger.info(f"Processing subscription expiration - User: {app_user_id}")

        try:
            user = User.objects.get(id=app_user_id)
            product = StoreProduct.objects.get(
                platform_store_id=product_id,
                product_type=StoreProduct.ProductType.SUBSCRIPTION,
            )

            from .models import UserSubscription

            subscription = UserSubscription.objects.filter(
                user=user,
                product=product,
                status__in=["active", "cancelled", "grace_period"],
            ).first()

            if not subscription:
                logger.warning("No subscription found to expire")
                return {"success": True, "message": "No subscription found"}

            service = UnifiedPurchaseService()
            service.expire_subscription(subscription)

            logger.info(f"Subscription expired - ID: {subscription.id}")

            return {"success": True, "subscription_id": subscription.id}

        except User.DoesNotExist:
            logger.error(f"User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}
        except StoreProduct.DoesNotExist:
            logger.error(f"Subscription product not found: {product_id}")
            return {"success": False, "error": "Subscription product not found"}
        except Exception as e:
            logger.error(f"Error handling expiration: {e}", exc_info=True)
            return {"success": False, "error": str(e)}

    def _handle_billing_issue(self, event_data):
        """Handle billing issue event (grace period)."""
        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")

        logger.info(f"Processing billing issue - User: {app_user_id}")

        try:
            user = User.objects.get(id=app_user_id)
            product = StoreProduct.objects.get(
                platform_store_id=product_id,
                product_type=StoreProduct.ProductType.SUBSCRIPTION,
            )

            from .models import UserSubscription

            subscription = UserSubscription.objects.filter(
                user=user,
                product=product,
                status="active",
            ).first()

            if not subscription:
                logger.warning("No active subscription found for billing issue")
                return {"success": True, "message": "No active subscription"}

            service = UnifiedPurchaseService()
            service.set_grace_period(subscription)

            logger.info(f"Subscription set to grace period - ID: {subscription.id}")

            return {"success": True, "subscription_id": subscription.id}

        except User.DoesNotExist:
            logger.error(f"User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}
        except StoreProduct.DoesNotExist:
            logger.error(f"Subscription product not found: {product_id}")
            return {"success": False, "error": "Subscription product not found"}
        except Exception as e:
            logger.error(f"Error handling billing issue: {e}", exc_info=True)
            return {"success": False, "error": str(e)}

    def _handle_product_change(self, event_data):
        """Handle product change event (upgrade/downgrade)."""
        from datetime import datetime

        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        new_product_id = event_data.get("new_product_id") or event_data.get(
            "product_id", ""
        )
        expires_date = event_data.get("expiration_at_ms") or event_data.get(
            "expires_date"
        )

        logger.info(
            f"Processing product change - User: {app_user_id}, "
            f"New product: {new_product_id}"
        )

        try:
            user = User.objects.get(id=app_user_id)
            new_product = StoreProduct.objects.get(
                platform_store_id=new_product_id,
                product_type=StoreProduct.ProductType.SUBSCRIPTION,
            )

            # Parse expiration date
            expires_at = None
            if expires_date:
                if isinstance(expires_date, (int, float)):
                    expires_at = datetime.fromtimestamp(
                        expires_date / 1000, tz=dt_timezone.utc
                    )
                else:
                    expires_at = datetime.fromisoformat(
                        str(expires_date).replace("Z", "+00:00")
                    )

            # Create subscription with new product (will cancel old one)
            service = UnifiedPurchaseService()
            subscription = service.create_subscription(
                user=user,
                product=new_product,
                revenuecat_subscriber_id=app_user_id,
                expires_at=expires_at,
            )

            logger.info(
                f"Product changed - New subscription: {subscription.id}, "
                f"Product: {new_product.name}"
            )

            return {"success": True, "subscription_id": subscription.id}

        except User.DoesNotExist:
            logger.error(f"User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}
        except StoreProduct.DoesNotExist:
            logger.error(f"New subscription product not found: {new_product_id}")
            return {"success": False, "error": "Subscription product not found"}
        except Exception as e:
            logger.error(f"Error handling product change: {e}", exc_info=True)
            return {"success": False, "error": str(e)}


class PurchaseOrderStatusView(APIView):
    """
    Check purchase order status for webhook completion polling.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, order_id):
        try:
            order = PurchaseOrder.objects.get(id=order_id, user=request.user)

            # Get error message safely
            error_message = ""
            if order.status == "failed":
                try:
                    error_message = order.failure_detail.error_message
                except PurchaseFailure.DoesNotExist:
                    error_message = "Purchase failed"

            serializer = PurchaseOrderSerializer(order)
            return Response(
                {
                    "status": order.status,
                    "order": serializer.data,
                    "coins_granted": (
                        order.coins_to_grant if order.status == "completed" else 0
                    ),
                    "error_message": error_message,
                },
                status=status.HTTP_200_OK,
            )

        except PurchaseOrder.DoesNotExist:
            logger.warning(f"Order {order_id} not found for user {request.user.id}")
            return Response(
                {"error": "Order not found"}, status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            logger.error(f"Error checking order status: {e}", exc_info=True)
            return Response(
                {"error": "Failed to check order status"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


# ============================================================================
# SUBSCRIPTION VIEWS
# ============================================================================


class SubscriptionStatusView(APIView):
    """Check user's subscription status"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Get current user's subscription status"""
        try:
            service = UnifiedPurchaseService()
            status_data = service.get_subscription_status(request.user)
            return Response(status_data)
        except Exception as e:
            logger.error(f"Error getting subscription status: {e}", exc_info=True)
            return Response(
                {"error": "Failed to get subscription status"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class ContentAccessView(APIView):
    """Check user's content access status"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Check if user has access to premium content"""
        try:
            service = UnifiedPurchaseService()
            access_data = service.check_content_access(request.user)
            return Response(access_data)
        except Exception as e:
            logger.error(f"Error checking content access: {e}", exc_info=True)
            return Response(
                {"error": "Failed to check content access"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class RestorePurchasesView(APIView):
    """Restore user's purchases from RevenueCat"""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        """
        Restore purchases by syncing with RevenueCat.
        """
        try:
            from .revenuecat_service import RevenueCatService

            revenuecat = RevenueCatService()
            subscriber_info = revenuecat.get_subscriber_info(str(request.user.id))

            if not subscriber_info:
                return Response(
                    {
                        "restored": False,
                        "message": "No purchases found to restore",
                        "subscriptions": [],
                        "non_subscriptions": [],
                    }
                )

            service = UnifiedPurchaseService()
            restored_subscriptions = []
            restored_coins = []

            # Process active entitlements (subscriptions)
            entitlements = subscriber_info.get("entitlements", {}).get("active", {})
            for entitlement_id, entitlement_data in entitlements.items():
                product_id = entitlement_data.get("product_identifier")
                expires_date = entitlement_data.get("expires_date")

                try:
                    product = StoreProduct.objects.get(
                        platform_store_id=product_id,
                        product_type=StoreProduct.ProductType.SUBSCRIPTION,
                        is_active=True,
                    )

                    # Parse expiration date
                    from datetime import datetime

                    expires_at = (
                        datetime.fromisoformat(expires_date.replace("Z", "+00:00"))
                        if expires_date
                        else None
                    )

                    # Create or update subscription
                    subscription = service.create_subscription(
                        user=request.user,
                        product=product,
                        revenuecat_subscriber_id=str(request.user.id),
                        original_transaction_id=entitlement_data.get(
                            "original_purchase_date", ""
                        ),
                        expires_at=expires_at,
                    )

                    restored_subscriptions.append(
                        {
                            "plan_name": product.name,
                            "expires_at": subscription.expires_at.isoformat(),
                        }
                    )

                except StoreProduct.DoesNotExist:
                    logger.warning(f"Subscription product not found for: {product_id}")

            # Process non-subscriptions (coin packages) - just log them
            non_subscriptions = subscriber_info.get("non_subscriptions", {})
            for product_id, purchases in non_subscriptions.items():
                for purchase in purchases:
                    restored_coins.append(
                        {
                            "product_id": product_id,
                            "purchase_date": purchase.get("purchase_date"),
                        }
                    )

            return Response(
                {
                    "restored": bool(restored_subscriptions),
                    "message": (
                        f"Restored {len(restored_subscriptions)} subscription(s)"
                        if restored_subscriptions
                        else "No active subscriptions found"
                    ),
                    "subscriptions": restored_subscriptions,
                    "non_subscriptions": restored_coins,
                }
            )

        except Exception as e:
            logger.error(f"Error restoring purchases: {e}", exc_info=True)
            return Response(
                {"error": "Failed to restore purchases"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


# ============================================================================
# WEEKEND PASS VIEWS
# ============================================================================


class WeekendPassActiveView(APIView):
    """
    Get active weekend pass offer and user eligibility.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not is_feature_enabled("enable_weekend_pass"):
            return Response(
                {"feature_enabled": False, "offer": None, "eligible": False}
            )

        service = UnifiedPurchaseService()
        eligibility = service.check_eligibility(request.user)

        offer = eligibility["offer"]
        offer_data = None
        if offer:
            wp_config = offer.weekend_pass_configs.first()
            offer_data = {
                "id": offer.id,
                "name": offer.name,
                "description": offer.description,
                "price": str(offer.price),
                "original_price": (
                    str(offer.original_price) if offer.original_price else None
                ),
                "currency": offer.currency,
                "discount_percentage": offer.discount_percent,
                "platform_store_id": offer.platform_store_id,
                "revenuecat_product_id": offer.revenuecat_product_id,
                "is_active": offer.is_active,
                "title_line1": wp_config.title_line1 if wp_config else "",
                "title_line2": wp_config.title_line2 if wp_config else "",
                "bonus_coins": wp_config.bonus_coins if wp_config else 0,
                "unlimited_access": wp_config.unlimited_access if wp_config else True,
                "ad_free": wp_config.ad_free if wp_config else True,
                "availability_start_day": (
                    wp_config.availability_start_day if wp_config else 4
                ),
                "availability_end_day": (
                    wp_config.availability_end_day if wp_config else 6
                ),
            }

        response_data = {
            "feature_enabled": True,
            "offer": offer_data,
            "eligible": eligibility["eligible"],
            "already_purchased": eligibility["already_purchased"],
            "has_subscription": eligibility["has_subscription"],
            "in_availability_window": eligibility.get("in_availability_window", False),
        }

        # Include active pass details if user has one
        active_pass = service.get_active_weekend_pass(request.user)
        if active_pass:
            response_data["active_pass"] = {
                "id": active_pass.id,
                "expires_at": active_pass.expires_at.isoformat(),
                "coins_credited": active_pass.coins_credited,
                "offer_name": (
                    active_pass.product.name if active_pass.product else None
                ),
            }

        return Response(response_data)


# ============================================================
# Unified StoreProduct Views
# ============================================================


class StoreProductsView(APIView):
    """
    Unified product listing endpoint.
    GET /payments/products/?type=coin_package,subscription,...
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        product_type = request.query_params.get("type", "")
        qs = StoreProduct.objects.filter(is_active=True)

        if product_type:
            types = [t.strip() for t in product_type.split(",")]
            qs = qs.filter(product_type__in=types)

        qs = qs.prefetch_related(
            "coin_configs",
            "subscription_configs",
            "weekend_pass_configs",
        )

        serializer = StoreProductSerializer(qs, many=True)
        return Response(serializer.data)


class UnifiedVerifyPurchaseView(APIView):
    """
    Unified purchase verification endpoint.
    POST /payments/verify/
    """

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = UnifiedVerifyPurchaseSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        service = UnifiedPurchaseService()
        result = service.complete_purchase(
            user=request.user,
            platform_store_id=serializer.validated_data["platform_store_id"],
            store_transaction_id=serializer.validated_data["store_transaction_id"],
            platform=serializer.validated_data["platform"],
            episode_id=serializer.validated_data.get("episode_id"),
            show_id=serializer.validated_data.get("show_id"),
        )

        if result.get("success"):
            return Response(result, status=status.HTTP_200_OK)
        else:
            return Response(result, status=status.HTTP_400_BAD_REQUEST)
