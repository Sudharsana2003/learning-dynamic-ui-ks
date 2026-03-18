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

from .models import (
    CoinPackage,
    CoinSystemConfig,
    PurchaseFailure,
    PurchaseOrder,
    SubscriptionPlan,
    UserSubscription,
    WeekendPassOffer,
)
from .serializers import (
    CoinPackageSerializer,
    PurchaseOrderSerializer,
    SubscriptionPlanSerializer,
    UserSubscriptionSerializer,
    WeekendPassOfferSerializer,
)
from .services import PaymentService, SubscriptionService, WeekendPassService

logger = logging.getLogger(__name__)


class CoinPackagesView(APIView):
    """Get available coin packages for purchase, filtered by whether the user is new."""

    def get(self, request):
        """Return active coin packages relevant to the requesting user.

        If the user is authenticated and their account is within the
        configured new-user validity window, only ``for_new_users_only=True``
        packages are returned.  Otherwise only ``for_new_users_only=False``
        packages are returned.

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

        packages = CoinPackage.objects.filter(
            is_active=True, for_new_users_only=is_new_user
        )
        serializer = CoinPackageSerializer(packages, many=True)

        data = {
            "is_new_user": is_new_user,
            "new_user_validity_days": config.new_user_validity_days,
            "packages": serializer.data,
        }
        return etag_response(request, data)


class CreatePurchaseOrderView(APIView):
    """Create a new purchase order"""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        """Create purchase order for coin package"""
        if not is_feature_enabled("enable_coin_system"):
            return Response(
                {
                    "error": "Coin purchases are currently disabled. Please use subscription."
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            package_id = request.data.get("package_id")
            platform = request.data.get("platform", "web")

            if not package_id:
                return Response(
                    {"error": "Package ID is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            package = get_object_or_404(CoinPackage, id=package_id, is_active=True)

            # Use PaymentService to create order
            payment_service = PaymentService()
            order = payment_service.create_purchase_order(
                user=request.user,
                package=package,
                platform=platform,
                ip_address=get_client_ip(request),
                user_agent=request.META.get("HTTP_USER_AGENT", ""),
            )

            serializer = PurchaseOrderSerializer(order)
            return Response(serializer.data, status=status.HTTP_201_CREATED)

        except Exception as e:
            logger.error(f"Failed to create purchase order: {str(e)}")
            return Response(
                {"error": "Failed to create purchase order"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class VerifyPurchaseView(APIView):
    """Client-side purchase verification.

    Called by frontend after RevenueCat purchase completes with transaction IDs.
    Works in tandem with webhook: whichever runs first credits coins,
    the second call is an idempotent no-op.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request):
        """Verify and complete a purchase using store transaction identifiers."""
        if not is_feature_enabled("enable_coin_system"):
            return Response(
                {"error": "Coin purchases are currently disabled."},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            platform_store_id = request.data.get("platform_store_id")
            store_transaction_id = request.data.get("store_transaction_id")
            revenuecat_transaction_id = request.data.get(
                "revenuecat_transaction_id", ""
            )
            platform = request.data.get("platform", "android")

            logger.info(
                f"Purchase verify request - User: {request.user.email}, "
                f"Product: {platform_store_id}, "
                f"Store TX: {store_transaction_id}, "
                f"Platform: {platform}"
            )

            # Validate required fields
            if not platform_store_id or not isinstance(platform_store_id, str):
                return Response(
                    {
                        "error": "platform_store_id is required",
                        "field": "platform_store_id",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if (
                not store_transaction_id
                or not isinstance(store_transaction_id, str)
                or len(store_transaction_id.strip()) == 0
            ):
                return Response(
                    {
                        "error": "store_transaction_id is required",
                        "field": "store_transaction_id",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if platform not in ("ios", "android", "web"):
                return Response(
                    {"error": "Invalid platform", "field": "platform"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            payment_service = PaymentService()
            result = payment_service.find_or_create_and_complete_purchase(
                user=request.user,
                platform_store_id=platform_store_id.strip(),
                store_transaction_id=store_transaction_id.strip(),
                platform=platform,
                revenuecat_transaction_id=(
                    revenuecat_transaction_id.strip()
                    if revenuecat_transaction_id
                    else None
                ),
            )

            if result["success"]:
                logger.info(
                    f"Purchase verify successful - User: {request.user.email}, "
                    f"Coins: {result['coins_granted']}, "
                    f"Already completed: {result.get('already_completed', False)}"
                )
                return Response(
                    {
                        "success": True,
                        "coins_granted": result["coins_granted"],
                        "new_balance": result["new_balance"],
                        "already_completed": result.get("already_completed", False),
                    }
                )
            else:
                logger.error(
                    f"Purchase verify failed - User: {request.user.email}, "
                    f"Error: {result.get('error')}"
                )
                return Response(
                    {"error": result["error"]}, status=status.HTTP_400_BAD_REQUEST
                )

        except Exception as e:
            logger.error(
                f"Purchase verify exception - User: {request.user}, Error: {e}",
                exc_info=True,
            )
            return Response(
                {"error": "Internal server error during verification"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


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

            # Use PaymentService to process refund
            payment_service = PaymentService()
            result = payment_service.process_refund(
                order_id=order_id, refund_amount=refund_amount, reason=reason
            )

            if result["success"]:
                return Response(
                    {
                        "success": True,
                        "refund_request_id": result["refund_request_id"],
                        "coins_refunded": result["coins_refunded"],
                        "amount_refunded": result["amount_refunded"],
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
            .select_related("user", "package")  # Prefetch related user and package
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
            payment_service = PaymentService()
            history = payment_service.get_purchase_history(request.user)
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

    This is the ONLY webhook endpoint - replaces all legacy implementations.

    Configuration Required:
    1. RevenueCat Dashboard:
       - Webhook URL: https://your-domain.com/api/payments/webhooks/revenuecat/
       - Set "Authorization header value" to a strong secret (e.g., 'Bearer your-secret-token-here')

    2. Environment Variables (.env or Azure App Service):
       - REVENUECAT_AUTHORIZATION_SECRET=<same_value_from_dashboard>
       - Example: REVENUECAT_AUTHORIZATION_SECRET='Bearer your-secret-token-here'

    3. CoinPackage Setup:
       - Set platform_store_id to match your App Store/Google Play product IDs
       - Example: platform_store_id='kadhai_100_coins' (must match store listing)

    Features:
    - Authorization header validation for security
    - Duplicate transaction prevention
    - Automatic order creation if webhook arrives first
    - Comprehensive logging for debugging
    - Handles INITIAL_PURCHASE and NON_RENEWING_PURCHASE events

    Security: Validates webhook using Authorization header (simpler than HMAC signature)
    """

    permission_classes = []  # Webhooks use Authorization header authentication

    def post(self, request):
        """
        Processes RevenueCat webhook events for purchase verification.

        Expected payload structure from RevenueCat:
        {
            "event": {
                "type": "INITIAL_PURCHASE",
                "app_user_id": "user_id",
                "product_id": "kadhai_100_coins",
                "transaction_id": "1000000123456789",
                "original_transaction_id": "abc123",
                "price": 1.99,
                "currency": "USD"
            }
        }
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

            # Handle purchase events (coin packages - non-subscription)
            if event_type in ["INITIAL_PURCHASE", "NON_RENEWING_PURCHASE"]:
                # Check if this is a subscription or coin package
                product_id = event_data.get("product_id", "")
                is_subscription = SubscriptionPlan.objects.filter(
                    revenuecat_product_id=product_id
                ).exists()

                if is_subscription:
                    result = self._handle_subscription_purchase(event_data)
                elif WeekendPassOffer.objects.filter(
                    platform_store_id=product_id
                ).exists():
                    # Weekend pass purchase — always process even if flag is off
                    # (user already paid via store)
                    result = self._handle_weekend_pass_purchase(event_data)
                else:
                    result = self._handle_purchase_event(event_data)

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

    def _handle_purchase_event(self, event_data):
        """
        Processes purchase events and grants coins to user account.

        Delegates to PaymentService.find_or_create_and_complete_purchase()
        which is shared with the client verify endpoint for consistency.
        """
        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")
        store_transaction_id = event_data.get("transaction_id", "")
        revenuecat_transaction_id = event_data.get("original_transaction_id", "")

        logger.info(
            f"Processing purchase webhook - User: {app_user_id}, "
            f"Product: {product_id}, "
            f"Store TX: {store_transaction_id}, "
            f"RC TX: {revenuecat_transaction_id}"
        )

        # Validate required fields
        if not all(
            [app_user_id, product_id, store_transaction_id, revenuecat_transaction_id]
        ):
            logger.error(
                f"Missing required fields in webhook - "
                f"app_user_id: {app_user_id or 'MISSING'}, "
                f"product_id: {product_id or 'MISSING'}, "
                f"store_transaction_id: {store_transaction_id or 'MISSING'}, "
                f"revenuecat_transaction_id: {revenuecat_transaction_id or 'MISSING'}"
            )
            return {
                "success": False,
                "error": "Missing required transaction identifiers",
            }

        try:
            user = User.objects.get(id=app_user_id)
        except User.DoesNotExist:
            logger.error(f"User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}

        # Determine platform from store transaction ID
        platform = "ios" if "apple" in store_transaction_id.lower() else "android"

        payment_service = PaymentService()
        result = payment_service.find_or_create_and_complete_purchase(
            user=user,
            platform_store_id=product_id,
            store_transaction_id=store_transaction_id,
            platform=platform,
            revenuecat_transaction_id=revenuecat_transaction_id,
        )

        if result.get("success"):
            logger.info(
                f"Purchase completed via webhook - "
                f"Order: {result.get('order_id')}, "
                f"Coins: {result.get('coins_granted')}, "
                f"User: {user.email}, "
                f"Already completed: {result.get('already_completed', False)}"
            )
        else:
            logger.error(
                f"Purchase webhook failed - User: {app_user_id}, "
                f"Error: {result.get('error')}"
            )

        return result

    def _verify_authorization(self, auth_header):
        """
        Validates RevenueCat webhook Authorization header for security.

        Compares the Authorization header value against REVENUECAT_AUTHORIZATION_SECRET
        environment variable. This is simpler than HMAC signature verification and
        equally secure when using a strong secret value.

        Configuration in RevenueCat Dashboard:
        1. Go to Webhooks settings
        2. Set "Authorization header value" to a strong secret
           Example: 'Bearer sk_1234567890abcdef'
        3. Set the same value in REVENUECAT_AUTHORIZATION_SECRET environment variable

        In development (no secret configured), allows all webhooks.
        In production (secret configured), requires matching Authorization header.
        """
        authorization_secret = getattr(settings, "REVENUECAT_AUTHORIZATION_SECRET", "")

        # Development mode: No secret configured, allow all webhooks
        if not authorization_secret:
            logger.warning(
                "⚠️  REVENUECAT_AUTHORIZATION_SECRET not configured - SKIPPING authorization verification (INSECURE!)"
            )
            logger.warning(
                "⚠️  Set REVENUECAT_AUTHORIZATION_SECRET environment variable for production"
            )
            return True

        # Production mode: Secret configured, require matching Authorization header
        if not auth_header:
            logger.error(
                "❌ No Authorization header provided, but REVENUECAT_AUTHORIZATION_SECRET is set"
            )
            logger.error(
                "❌ Configure Authorization header value in RevenueCat dashboard"
            )
            return False

        # Compare authorization values (case-sensitive)
        is_valid = auth_header == authorization_secret
        if not is_valid:
            logger.error("❌ Authorization header mismatch!")
            logger.error(f"   Expected: {authorization_secret[:20]}...")
            logger.error(f"   Got: {auth_header[:20]}...")
        else:
            logger.info("✅ Authorization verified successfully")

        return is_valid

    def _handle_subscription_purchase(self, event_data):
        """
        Handle new subscription purchase event.

        Creates a new UserSubscription record when user subscribes.
        """
        from datetime import datetime

        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")
        transaction_id = event_data.get("transaction_id", "")
        expires_date = event_data.get("expiration_at_ms") or event_data.get(
            "expires_date"
        )

        logger.info(
            f"📥 Processing subscription purchase - User: {app_user_id}, "
            f"Product: {product_id}"
        )
        logger.info(
            f"🔍 Raw expires_date from webhook: {expires_date} (type: {type(expires_date).__name__})"
        )

        try:
            user = User.objects.get(id=app_user_id)
            plan = SubscriptionPlan.objects.get(revenuecat_product_id=product_id)

            # Parse expiration date
            expires_at = None
            if expires_date:
                if isinstance(expires_date, (int, float)):
                    # Milliseconds timestamp
                    expires_at = datetime.fromtimestamp(
                        expires_date / 1000, tz=dt_timezone.utc
                    )
                    logger.info(f"📅 Parsed expiration from timestamp: {expires_at}")
                else:
                    # ISO string
                    expires_at = datetime.fromisoformat(
                        str(expires_date).replace("Z", "+00:00")
                    )
                    logger.info(f"📅 Parsed expiration from ISO string: {expires_at}")
            else:
                logger.warning(
                    "⚠️  No expiration date in webhook - will use plan default"
                )

            subscription_service = SubscriptionService()
            subscription = subscription_service.create_subscription(
                user=user,
                plan=plan,
                revenuecat_subscriber_id=app_user_id,
                original_transaction_id=transaction_id,
                expires_at=expires_at,
            )

            logger.info(
                f"✅ Subscription created - ID: {subscription.id}, "
                f"User: {user.email}, Plan: {plan.name}"
            )

            return {"success": True, "subscription_id": subscription.id}

        except User.DoesNotExist:
            logger.error(f"❌ User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}
        except SubscriptionPlan.DoesNotExist:
            logger.error(f"❌ Subscription plan not found: {product_id}")
            return {"success": False, "error": "Subscription plan not found"}
        except Exception as e:
            logger.error(f"❌ Error handling subscription purchase: {e}", exc_info=True)
            return {"success": False, "error": str(e)}

    def _handle_subscription_renewal(self, event_data):
        """
        Handle subscription renewal event.

        Updates the expiration date when subscription auto-renews.
        """
        from datetime import datetime

        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")
        expires_date = event_data.get("expiration_at_ms") or event_data.get(
            "expires_date"
        )

        logger.info(f"🔄 Processing subscription renewal - User: {app_user_id}")

        try:
            user = User.objects.get(id=app_user_id)
            plan = SubscriptionPlan.objects.get(revenuecat_product_id=product_id)

            # Find active subscription
            subscription = UserSubscription.objects.filter(
                user=user,
                plan=plan,
                status__in=["active", "grace_period"],
            ).first()

            if not subscription:
                logger.warning("⚠️ No active subscription found for renewal")
                # Create new subscription if none exists
                subscription_service = SubscriptionService()
                return self._handle_subscription_purchase(event_data)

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

            subscription_service = SubscriptionService()
            subscription_service.renew_subscription(subscription, new_expires_at)

            logger.info(
                f"✅ Subscription renewed - ID: {subscription.id}, "
                f"New expires: {new_expires_at}"
            )

            return {"success": True, "subscription_id": subscription.id}

        except User.DoesNotExist:
            logger.error(f"❌ User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}
        except Exception as e:
            logger.error(f"❌ Error handling subscription renewal: {e}", exc_info=True)
            return {"success": False, "error": str(e)}

    def _handle_subscription_cancellation(self, event_data):
        """
        Handle subscription cancellation event.

        Marks subscription as cancelled (will expire at end of period).
        """
        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")

        logger.info(f"❌ Processing subscription cancellation - User: {app_user_id}")

        try:
            user = User.objects.get(id=app_user_id)
            plan = SubscriptionPlan.objects.get(revenuecat_product_id=product_id)

            subscription = UserSubscription.objects.filter(
                user=user,
                plan=plan,
                status="active",
            ).first()

            if not subscription:
                logger.warning("⚠️ No active subscription found to cancel")
                return {"success": True, "message": "No active subscription"}

            subscription_service = SubscriptionService()
            subscription_service.cancel_subscription(subscription, immediate=False)

            logger.info(f"✅ Subscription cancelled - ID: {subscription.id}")

            return {"success": True, "subscription_id": subscription.id}

        except User.DoesNotExist:
            logger.error(f"❌ User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}
        except Exception as e:
            logger.error(f"❌ Error handling cancellation: {e}", exc_info=True)
            return {"success": False, "error": str(e)}

    def _handle_subscription_expiration(self, event_data):
        """
        Handle subscription expiration event.

        Marks subscription as expired when it ends.
        """
        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")

        logger.info(f"⏰ Processing subscription expiration - User: {app_user_id}")

        try:
            user = User.objects.get(id=app_user_id)
            plan = SubscriptionPlan.objects.get(revenuecat_product_id=product_id)

            subscription = UserSubscription.objects.filter(
                user=user,
                plan=plan,
                status__in=["active", "cancelled", "grace_period"],
            ).first()

            if not subscription:
                logger.warning("⚠️ No subscription found to expire")
                return {"success": True, "message": "No subscription found"}

            subscription_service = SubscriptionService()
            subscription_service.expire_subscription(subscription)

            logger.info(f"✅ Subscription expired - ID: {subscription.id}")

            return {"success": True, "subscription_id": subscription.id}

        except User.DoesNotExist:
            logger.error(f"❌ User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}
        except Exception as e:
            logger.error(f"❌ Error handling expiration: {e}", exc_info=True)
            return {"success": False, "error": str(e)}

    def _handle_billing_issue(self, event_data):
        """
        Handle billing issue event (grace period).

        Sets subscription to grace period when payment fails.
        """
        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")

        logger.info(f"💳 Processing billing issue - User: {app_user_id}")

        try:
            user = User.objects.get(id=app_user_id)
            plan = SubscriptionPlan.objects.get(revenuecat_product_id=product_id)

            subscription = UserSubscription.objects.filter(
                user=user,
                plan=plan,
                status="active",
            ).first()

            if not subscription:
                logger.warning("⚠️ No active subscription found for billing issue")
                return {"success": True, "message": "No active subscription"}

            subscription_service = SubscriptionService()
            subscription_service.set_grace_period(subscription)

            logger.info(f"✅ Subscription set to grace period - ID: {subscription.id}")

            return {"success": True, "subscription_id": subscription.id}

        except User.DoesNotExist:
            logger.error(f"❌ User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}
        except Exception as e:
            logger.error(f"❌ Error handling billing issue: {e}", exc_info=True)
            return {"success": False, "error": str(e)}

    def _handle_weekend_pass_purchase(self, event_data):
        """
        Handle weekend pass purchase event.

        Creates a UserWeekendPass record and credits bonus coins.
        Always processes even if feature flag is off (user already paid via store).
        """
        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")
        store_transaction_id = event_data.get("transaction_id", "")
        revenuecat_transaction_id = event_data.get("original_transaction_id", "")

        logger.info(
            f"Processing weekend pass purchase webhook - User: {app_user_id}, "
            f"Product: {product_id}, Store TX: {store_transaction_id}"
        )

        if not all([app_user_id, product_id, store_transaction_id]):
            logger.error("Missing required fields in weekend pass webhook")
            return {
                "success": False,
                "error": "Missing required transaction identifiers",
            }

        try:
            user = User.objects.get(id=app_user_id)
        except User.DoesNotExist:
            logger.error(f"User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}

        platform = "ios" if "apple" in store_transaction_id.lower() else "android"

        weekend_pass_service = WeekendPassService()
        result = weekend_pass_service.find_or_create_and_complete_purchase(
            user=user,
            platform_store_id=product_id,
            store_transaction_id=store_transaction_id,
            platform=platform,
            revenuecat_transaction_id=revenuecat_transaction_id,
        )

        if result.get("success"):
            logger.info(
                f"Weekend pass purchase completed via webhook - "
                f"Pass: {result.get('weekend_pass_id')}, "
                f"User: {user.email}, "
                f"Already completed: {result.get('already_completed', False)}"
            )
        else:
            logger.error(
                f"Weekend pass webhook failed - User: {app_user_id}, "
                f"Error: {result.get('error')}"
            )

        return result

    def _handle_product_change(self, event_data):
        """
        Handle product change event (upgrade/downgrade).

        Updates subscription to new plan.
        """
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
            f"🔀 Processing product change - User: {app_user_id}, "
            f"New product: {new_product_id}"
        )

        try:
            user = User.objects.get(id=app_user_id)
            new_plan = SubscriptionPlan.objects.get(
                revenuecat_product_id=new_product_id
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

            # Create subscription with new plan (will cancel old one)
            subscription_service = SubscriptionService()
            subscription = subscription_service.create_subscription(
                user=user,
                plan=new_plan,
                revenuecat_subscriber_id=app_user_id,
                expires_at=expires_at,
            )

            logger.info(
                f"✅ Product changed - New subscription: {subscription.id}, "
                f"Plan: {new_plan.name}"
            )

            return {"success": True, "subscription_id": subscription.id}

        except User.DoesNotExist:
            logger.error(f"❌ User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}
        except SubscriptionPlan.DoesNotExist:
            logger.error(f"❌ New subscription plan not found: {new_product_id}")
            return {"success": False, "error": "Subscription plan not found"}
        except Exception as e:
            logger.error(f"❌ Error handling product change: {e}", exc_info=True)
            return {"success": False, "error": str(e)}


class PurchaseOrderStatusView(APIView):
    """
    Check purchase order status for webhook completion polling.

    Frontend calls this endpoint after initiating a purchase to wait for
    webhook processing to complete and coins to be granted.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, order_id):
        """
        Returns current status of purchase order.

        Statuses:
        - pending: Order created, awaiting webhook
        - completed: Webhook processed, coins granted
        - failed: Webhook or coin grant failed
        """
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


class SubscriptionPlansView(APIView):
    """Get available subscription plans"""

    def get(self, request):
        """Get all active subscription plans"""
        plans = SubscriptionPlan.objects.filter(is_active=True).order_by(
            "display_order"
        )
        serializer = SubscriptionPlanSerializer(plans, many=True)
        return Response(serializer.data)


class SubscriptionStatusView(APIView):
    """Check user's subscription status"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Get current user's subscription status"""
        try:
            subscription_service = SubscriptionService()
            status_data = subscription_service.get_subscription_status(request.user)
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
            subscription_service = SubscriptionService()
            access_data = subscription_service.check_content_access(request.user)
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

        Called when user wants to restore purchases on a new device or
        after reinstalling the app.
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

            subscription_service = SubscriptionService()
            restored_subscriptions = []
            restored_coins = []

            # Process active entitlements (subscriptions)
            entitlements = subscriber_info.get("entitlements", {}).get("active", {})
            for entitlement_id, entitlement_data in entitlements.items():
                product_id = entitlement_data.get("product_identifier")
                expires_date = entitlement_data.get("expires_date")

                try:
                    plan = SubscriptionPlan.objects.get(
                        revenuecat_product_id=product_id, is_active=True
                    )

                    # Parse expiration date
                    from datetime import datetime

                    expires_at = (
                        datetime.fromisoformat(expires_date.replace("Z", "+00:00"))
                        if expires_date
                        else None
                    )

                    # Create or update subscription
                    subscription = subscription_service.create_subscription(
                        user=request.user,
                        plan=plan,
                        revenuecat_subscriber_id=str(request.user.id),
                        original_transaction_id=entitlement_data.get(
                            "original_purchase_date", ""
                        ),
                        expires_at=expires_at,
                    )

                    restored_subscriptions.append(
                        {
                            "plan_name": plan.name,
                            "expires_at": subscription.expires_at.isoformat(),
                        }
                    )

                except SubscriptionPlan.DoesNotExist:
                    logger.warning(
                        f"Subscription plan not found for product: {product_id}"
                    )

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

    Returns the current offer details, eligibility status, and active pass info.
    Gated by the enable_weekend_pass feature flag.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not is_feature_enabled("enable_weekend_pass"):
            return Response(
                {"feature_enabled": False, "offer": None, "eligible": False}
            )

        weekend_pass_service = WeekendPassService()
        eligibility = weekend_pass_service.check_eligibility(request.user)

        offer = eligibility["offer"]
        offer_data = None
        if offer:
            offer_data = WeekendPassOfferSerializer(
                offer, context={"request": request}
            ).data

        response_data = {
            "feature_enabled": True,
            "offer": offer_data,
            "eligible": eligibility["eligible"],
            "already_purchased": eligibility["already_purchased"],
            "has_subscription": eligibility["has_subscription"],
            "in_availability_window": eligibility.get("in_availability_window", False),
        }

        # Include active pass details if user has one
        active_pass = weekend_pass_service.get_active_weekend_pass(request.user)
        if active_pass:
            response_data["active_pass"] = {
                "id": active_pass.id,
                "expires_at": active_pass.expires_at.isoformat(),
                "coins_credited": active_pass.coins_credited,
                "offer_name": active_pass.offer.name if active_pass.offer else None,
            }

        return Response(response_data)


class WeekendPassVerifyView(APIView):
    """
    Verify weekend pass purchase from client.

    Client calls this after RevenueCat purchase completes to verify and activate
    the weekend pass. Dual-path with webhook — whichever runs first activates
    the pass, second is idempotent no-op.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not is_feature_enabled("enable_weekend_pass"):
            return Response(
                {"error": "Weekend pass feature is not enabled"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        platform_store_id = request.data.get("platform_store_id", "").strip()
        store_transaction_id = request.data.get("store_transaction_id", "").strip()
        platform = request.data.get("platform", "").strip()
        revenuecat_transaction_id = request.data.get(
            "revenuecat_transaction_id", ""
        ).strip()

        logger.info(
            f"Weekend pass verify - User: {request.user.email}, "
            f"Product: {platform_store_id}, "
            f"Store TX: {store_transaction_id}, "
            f"Platform: {platform}"
        )

        if not platform_store_id:
            return Response(
                {"error": "platform_store_id is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not store_transaction_id:
            return Response(
                {"error": "store_transaction_id is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if platform not in ("ios", "android"):
            return Response(
                {"error": "Invalid platform"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            weekend_pass_service = WeekendPassService()
            result = weekend_pass_service.find_or_create_and_complete_purchase(
                user=request.user,
                platform_store_id=platform_store_id,
                store_transaction_id=store_transaction_id,
                platform=platform,
                revenuecat_transaction_id=revenuecat_transaction_id or None,
            )

            if result["success"]:
                logger.info(
                    f"Weekend pass verify successful - User: {request.user.email}, "
                    f"Pass: {result['weekend_pass_id']}, "
                    f"Already completed: {result.get('already_completed', False)}"
                )
                return Response(
                    {
                        "success": True,
                        "weekend_pass_id": result["weekend_pass_id"],
                        "expires_at": result.get("expires_at"),
                        "coins_credited": result.get("coins_credited", 0),
                        "already_completed": result.get("already_completed", False),
                    }
                )
            else:
                logger.error(
                    f"Weekend pass verify failed - User: {request.user.email}, "
                    f"Error: {result.get('error')}"
                )
                return Response(
                    {"error": result["error"]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        except Exception as e:
            logger.error(
                f"Weekend pass verify exception - User: {request.user}, Error: {e}",
                exc_info=True,
            )
            return Response(
                {"error": "Internal server error during verification"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
