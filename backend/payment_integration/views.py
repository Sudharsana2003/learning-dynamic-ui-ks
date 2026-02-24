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
    PurchaseFailure,
    PurchaseOrder,
    SubscriptionPlan,
    UserSubscription,
)
from .serializers import (
    CoinPackageSerializer,
    PurchaseOrderSerializer,
    SubscriptionPlanSerializer,
    UserSubscriptionSerializer,
)
from .services import PaymentService, SubscriptionService

logger = logging.getLogger(__name__)


class CoinPackagesView(APIView):
    """Get available coin packages for purchase"""

    def get(self, request):
        """Get all active coin packages"""
        if not is_feature_enabled("enable_coin_system"):
            return Response([], status=status.HTTP_200_OK)

        packages = CoinPackage.objects.filter(is_active=True)
        serializer = CoinPackageSerializer(packages, many=True)
        return etag_response(request, serializer.data)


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
    """Complete purchase order after RevenueCat verification (done on frontend)"""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        """Complete purchase order with store and RevenueCat transaction identifiers"""
        if not is_feature_enabled("enable_coin_system"):
            return Response(
                {"error": "Coin purchases are currently disabled."},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            order_id = request.data.get("order_id")
            store_transaction_id = request.data.get("store_transaction_id")
            revenuecat_transaction_id = request.data.get("revenuecat_transaction_id")

            # Enhanced logging for production debugging
            logger.info(
                f"Purchase completion request - User: {request.user.email if request.user else 'Anonymous'}"
            )
            logger.info(f"Order ID: {order_id}")
            logger.info(f"Store Transaction ID: {store_transaction_id}")
            logger.info(f"RevenueCat Transaction ID: {revenuecat_transaction_id}")

            # Comprehensive validation
            if not order_id:
                logger.error("Missing order_id in completion request")
                return Response(
                    {"error": "Order ID is required", "field": "order_id"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not store_transaction_id:
                logger.error("Missing store_transaction_id in completion request")
                return Response(
                    {
                        "error": "Store transaction ID is required",
                        "field": "store_transaction_id",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not revenuecat_transaction_id:
                logger.error("Missing revenuecat_transaction_id in completion request")
                return Response(
                    {
                        "error": "RevenueCat transaction ID is required",
                        "field": "revenuecat_transaction_id",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Validate data types
            if not isinstance(store_transaction_id, str):
                logger.error(
                    f"Invalid store transaction ID type: {type(store_transaction_id)}"
                )
                return Response(
                    {
                        "error": "Store transaction ID must be a string",
                        "field": "store_transaction_id",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not isinstance(revenuecat_transaction_id, str):
                logger.error(
                    f"Invalid RevenueCat transaction ID type: {type(revenuecat_transaction_id)}"
                )
                return Response(
                    {
                        "error": "RevenueCat transaction ID must be a string",
                        "field": "revenuecat_transaction_id",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if len(store_transaction_id.strip()) == 0:
                logger.error("Empty store transaction ID provided")
                return Response(
                    {
                        "error": "Store transaction ID cannot be empty",
                        "field": "store_transaction_id",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if len(revenuecat_transaction_id.strip()) == 0:
                logger.error("Empty RevenueCat transaction ID provided")
                return Response(
                    {
                        "error": "RevenueCat transaction ID cannot be empty",
                        "field": "revenuecat_transaction_id",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Validate order_id format (should be UUID)
            try:
                import uuid

                uuid.UUID(str(order_id))
            except (ValueError, TypeError) as e:
                logger.error(f"Invalid order_id format: {order_id}, error: {e}")
                return Response(
                    {"error": "Invalid order ID format", "field": "order_id"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Use PaymentService to complete purchase with both transaction IDs
            logger.info(f"Completing purchase for order: {order_id}")
            payment_service = PaymentService()
            result = payment_service.verify_and_complete_purchase(
                order_id=order_id,
                store_transaction_id=store_transaction_id.strip(),
                revenuecat_transaction_id=revenuecat_transaction_id.strip(),
            )

            if result["success"]:
                logger.info(f"Purchase completion successful for order: {order_id}")
                return Response(
                    {
                        "success": True,
                        "order_id": result["order_id"],
                        "coins_granted": result["coins_granted"],
                        "new_balance": result["new_balance"],
                        "transaction_id": result["transaction_id"],
                    }
                )
            else:
                logger.error(
                    f"Purchase completion failed for order: {order_id}, error: {result.get('error')}"
                )
                return Response(
                    {"error": result["error"]}, status=status.HTTP_400_BAD_REQUEST
                )

        except Exception as e:
            user_info = getattr(request, "user", "Unknown")
            logger.error(
                f"Payment verification exception - Order: {order_id}, "
                f"User: {user_info}, Error: {str(e)}"
            )
            import traceback

            logger.error(f"Full traceback: {traceback.format_exc()}")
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


class CompletePurchaseView(APIView):
    """Complete a purchase order"""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        order_id = request.data.get("order_id")
        receipt_data = request.data.get("receipt_data")

        if not order_id or not receipt_data:
            return Response(
                {"error": "order_id and receipt_data are required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            payment_service = PaymentService()
            result = payment_service.verify_and_complete_purchase(
                order_id, receipt_data
            )

            if result["success"]:
                return Response(result, status=status.HTTP_200_OK)
            else:
                return Response(result, status=status.HTTP_400_BAD_REQUEST)

        except Exception as e:
            logger.error(f"Failed to complete purchase: {str(e)}")
            return Response(
                {"error": "Failed to complete purchase"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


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


class RevenueCatPurchaseVerifyView(APIView):
    """Verify RevenueCat purchase directly"""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        """Verify and process RevenueCat purchase"""
        try:
            product_id = request.data.get("product_id")
            transaction_id = request.data.get("transaction_id")

            if not all([product_id, transaction_id]):
                return Response(
                    {"error": "product_id and transaction_id are required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Get package
            try:
                package = CoinPackage.objects.get(
                    revenuecat_product_id=product_id, is_active=True
                )
            except CoinPackage.DoesNotExist:
                return Response(
                    {"error": "Invalid product ID"}, status=status.HTTP_400_BAD_REQUEST
                )

            # Add coins to user account
            coin_service = CoinAccountService()
            new_balance, coin_transaction = coin_service.add_coins(
                user=request.user,
                amount=package.total_coins,
                transaction_type="purchased",
                description=f"Purchased {package.name}",
                package=package,
                revenuecat_transaction_id=transaction_id,
            )

            return Response(
                {
                    "message": "Purchase verified and coins added",
                    "coins_added": package.total_coins,
                    "new_balance": new_balance,
                    "package": package.name,
                }
            )

        except Exception as e:
            logger.error(f"Failed to process RevenueCat purchase: {str(e)}")
            return Response(
                {"error": "Failed to process purchase"},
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

        Extracts transaction identifiers, finds matching pending order,
        prevents duplicate grants, and completes the purchase order.
        """
        logger.info("🔍 [CLASS METHOD] Starting _handle_purchase_event")

        from django.contrib.auth import get_user_model

        User = get_user_model()

        app_user_id = event_data.get("app_user_id", "")
        product_id = event_data.get("product_id", "")
        store_transaction_id = event_data.get("transaction_id", "")
        revenuecat_transaction_id = event_data.get("original_transaction_id", "")

        logger.info(
            f"📥 Processing purchase webhook - User: {app_user_id}, "
            f"Product: {product_id}, "
            f"Store TX: {store_transaction_id}, "
            f"RC TX: {revenuecat_transaction_id}"
        )

        # Validate required fields
        if not all(
            [app_user_id, product_id, store_transaction_id, revenuecat_transaction_id]
        ):
            logger.error("❌ Missing required fields in webhook event")
            logger.error(f"   app_user_id: {app_user_id or 'MISSING'}")
            logger.error(f"   product_id: {product_id or 'MISSING'}")
            logger.error(
                f"   store_transaction_id: {store_transaction_id or 'MISSING'}"
            )
            logger.error(
                f"   revenuecat_transaction_id: {revenuecat_transaction_id or 'MISSING'}"
            )
            return {
                "success": False,
                "error": "Missing required transaction identifiers",
            }

        # Find pending order for this user and product
        try:
            logger.info(f"🔍 Looking up user with ID: {app_user_id}")
            user = User.objects.get(id=app_user_id)
            logger.info(f"✅ User found: {user.username} ({user.email})")

            logger.info(f"🔍 Looking up package with platform_store_id: {product_id}")
            package = CoinPackage.objects.get(platform_store_id=product_id)
            logger.info(
                f"✅ Package found: {package.name} ({package.total_coins} coins)"
            )

            # Check if coin system is enabled
            if not is_feature_enabled("enable_coin_system"):
                logger.warning(
                    f"⚠️  Coin purchase webhook received but coin system is DISABLED. "
                    f"Product: {product_id}. Rejecting gracefully."
                )
                return {
                    "success": False,
                    "error": "Coin system is currently disabled. This purchase should not have occurred.",
                }

            # Find most recent pending order for this user and package
            logger.info(
                f"🔍 Searching for pending order: user={user.id}, package={package.id}"
            )
            order = (
                PurchaseOrder.objects.filter(
                    user=user, package=package, status="pending"
                )
                .order_by("-created_at")
                .first()
            )

            if not order:
                logger.warning(
                    f"⚠️  No pending order found for user {app_user_id} "
                    f"and product {product_id}. Creating new order."
                )
                # Create order if webhook arrives before frontend creates it
                payment_service = PaymentService()
                order = payment_service.create_purchase_order(
                    user=user,
                    package=package,
                    platform=(
                        "ios" if "apple" in store_transaction_id.lower() else "android"
                    ),
                )
                logger.info(f"✅ Created new order: {order.id}")
            else:
                logger.info(f"✅ Found pending order: {order.id}")

            # Check for duplicate transaction
            logger.info(
                f"🔍 Checking for duplicate transaction: {store_transaction_id}"
            )
            existing_order = PurchaseOrder.objects.filter(
                store_transaction_id=store_transaction_id, status="completed"
            ).first()

            if existing_order:
                logger.warning(
                    f"⚠️  Duplicate transaction detected: {store_transaction_id} "
                    f"already used in order {existing_order.id}"
                )
                return {
                    "success": False,
                    "error": "Duplicate transaction already processed",
                }
            logger.info("✅ No duplicate transaction found")

            # Grant coins using payment service
            logger.info(f"💰 Granting coins for order {order.id}")
            logger.info(f"   Package: {package.name} ({package.total_coins} coins)")
            payment_service = PaymentService()
            result = payment_service.verify_and_complete_purchase(
                order_id=str(order.id),
                store_transaction_id=store_transaction_id,
                revenuecat_transaction_id=revenuecat_transaction_id,
            )

            if result["success"]:
                logger.info("✅ Purchase completed via webhook!")
                logger.info(f"   Order: {order.id}")
                logger.info(f"   Coins granted: {result['coins_granted']}")
                logger.info(f"   User: {user.email}")
                return {
                    "success": True,
                    "order_id": str(order.id),
                    "coins_granted": result["coins_granted"],
                }
            else:
                logger.error(
                    f"❌ Coin grant failed for order {order.id}: {result.get('error')}"
                )
                return {
                    "success": False,
                    "error": result.get("error", "Coin grant failed"),
                }

        except User.DoesNotExist:
            logger.error(f"❌ User not found: {app_user_id}")
            return {"success": False, "error": "User not found"}
        except CoinPackage.DoesNotExist:
            logger.error(f"❌ Package not found with platform_store_id: {product_id}")
            # Log available packages for debugging
            available_by_platform = list(
                CoinPackage.objects.filter(is_active=True).values_list(
                    "platform_store_id", "name"
                )
            )
            available_by_revenuecat = list(
                CoinPackage.objects.filter(is_active=True).values_list(
                    "revenuecat_product_id", "name"
                )
            )
            logger.error(
                f"📦 Available packages (by platform_store_id): {available_by_platform}"
            )
            logger.error(
                f"📦 Available packages (by revenuecat_product_id): {available_by_revenuecat}"
            )
            return {"success": False, "error": "Package not found"}
        except Exception as e:
            logger.error(f"❌ Error processing purchase webhook: {e}")
            import traceback

            logger.error(f"📋 Traceback: {traceback.format_exc()}")
            return {"success": False, "error": str(e)}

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
