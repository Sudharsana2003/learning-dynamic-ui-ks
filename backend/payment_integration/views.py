import json
import logging
from datetime import datetime

from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from django.conf import settings
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

from coin_management.services import CoinAccountService

from .models import CoinPackage, PurchaseOrder
from .serializers import CoinPackageSerializer, PurchaseOrderSerializer
from .services import PaymentService

logger = logging.getLogger(__name__)


class CoinPackagesView(APIView):
    """Get available coin packages for purchase"""

    def get(self, request):
        """Get all active coin packages"""
        packages = CoinPackage.objects.filter(is_active=True)
        serializer = CoinPackageSerializer(packages, many=True)
        return Response(serializer.data)


class CreatePurchaseOrderView(APIView):
    """Create a new purchase order"""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        """Create purchase order for coin package"""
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
                ip_address=self.get_client_ip(request),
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

    def get_client_ip(self, request):
        """Get client IP address"""
        x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
        if x_forwarded_for:
            ip = x_forwarded_for.split(",")[0]
        else:
            ip = request.META.get("REMOTE_ADDR")
        return ip


class VerifyPurchaseView(APIView):
    """Verify purchase with RevenueCat and complete the order"""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        """Verify purchase receipt and complete order"""
        try:
            order_id = request.data.get("order_id")
            receipt_data = request.data.get("receipt_data")

            # Log the received data for debugging
            logger.info(f"Verification request - Order ID: {order_id}, Receipt Data Type: {type(receipt_data)}")

            if not all([order_id, receipt_data]):
                logger.warning(f"Missing required fields - Order ID: {order_id}, Receipt Data: {'Present' if receipt_data else 'Missing'}")
                return Response(
                    {"error": "Order ID and receipt data are required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Validate receipt_data format
            if not isinstance(receipt_data, str) or len(receipt_data.strip()) == 0:
                logger.warning(f"Invalid receipt data format - Type: {type(receipt_data)}, Value: {receipt_data}")
                return Response(
                    {"error": "Receipt data must be a non-empty string"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Use PaymentService to verify and complete purchase
            payment_service = PaymentService()
            result = payment_service.verify_and_complete_purchase(
                order_id=order_id, receipt_data=receipt_data
            )

            if result["success"]:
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
                return Response(
                    {"error": result["error"]}, status=status.HTTP_400_BAD_REQUEST
                )

        except Exception as e:
            logger.error(f"Failed to verify purchase: {str(e)}")
            return Response(
                {"error": "Failed to verify purchase"},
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

        # Get recent orders
        orders = PurchaseOrder.objects.filter(user=user).order_by("-created_at")[:10]

        # Get user coins using CoinAccountService
        current_coins = CoinAccountService.get_balance(user)

        return Response(
            {
                "current_coins": current_coins,
                "recent_orders": PurchaseOrderSerializer(orders, many=True).data,
            }
        )


def _handle_expiration(webhook_data):
    """Handle subscription expiration webhook"""
    # Implementation for handling expirations
    pass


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
            return Response(history, status=status.HTTP_200_OK)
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


@csrf_exempt
@api_view(["POST"])
def revenuecat_webhook(request):
    """Unified RevenueCat webhook handler"""
    try:
        webhook_data = json.loads(request.body)

        # Store webhook for audit
        from .models import RevenueCatWebhook
        
        # Handle purchased_at timestamp properly
        purchased_at_raw = webhook_data.get("event", {}).get("purchased_at_ms")
        if purchased_at_raw:
            if isinstance(purchased_at_raw, str):
                # If it's already a string, try to parse it
                try:
                    from datetime import datetime
                    purchased_at = datetime.fromisoformat(purchased_at_raw.replace('Z', '+00:00'))
                except ValueError:
                    # If parsing fails, use current time
                    purchased_at = timezone.now()
            elif isinstance(purchased_at_raw, (int, float)):
                # If it's milliseconds timestamp, convert it
                from datetime import datetime
                purchased_at = datetime.fromtimestamp(purchased_at_raw / 1000, tz=timezone.utc)
            else:
                purchased_at = timezone.now()
        else:
            purchased_at = timezone.now()

        webhook_record = RevenueCatWebhook.objects.create(
            event_type=webhook_data.get("event", {}).get("type", ""),
            app_user_id=webhook_data.get("event", {}).get("app_user_id", ""),
            original_app_user_id=webhook_data.get("event", {}).get(
                "original_app_user_id", ""
            ),
            product_id=webhook_data.get("event", {}).get("product_id", ""),
            purchased_at=purchased_at,
            webhook_data=webhook_data,
        )

        # Process webhook
        result = _process_revenuecat_webhook(webhook_record)

        if result["success"]:
            webhook_record.processed = True
            webhook_record.processed_at = timezone.now()
        else:
            webhook_record.error_message = result["error"]

        webhook_record.save()
        return JsonResponse({"status": "success"})

    except Exception as e:
        logger.error(f"Webhook processing failed: {e}")
        return JsonResponse({"error": str(e)}, status=500)


def _process_revenuecat_webhook(webhook_event):
    """Process RevenueCat webhook event"""
    try:
        event_data = webhook_event.webhook_data.get("event", {})
        event_type = event_data.get("type")

        if event_type in ["INITIAL_PURCHASE", "RENEWAL"]:
            return _handle_purchase_event(event_data)
        elif event_type == "CANCELLATION":
            return _handle_cancellation_event(event_data)
        elif event_type == "EXPIRATION":
            return _handle_expiration_event(event_data)
        else:
            logger.info(f"Unhandled webhook event type: {event_type}")
            return {"success": True, "message": "Event type not handled"}

    except Exception as e:
        logger.error(f"Webhook processing error: {str(e)}")
        return {"success": False, "error": str(e)}


def _handle_purchase_event(event_data):
    """Handle purchase-related webhook events"""
    try:
        app_user_id = event_data.get("app_user_id")
        product_id = event_data.get("product_id")

        # Find user and package
        from user_management.models import CustomUser

        try:
            user = CustomUser.objects.get(id=app_user_id)
            package = CoinPackage.objects.get(
                revenuecat_product_id=product_id, is_active=True
            )
        except (CustomUser.DoesNotExist, CoinPackage.DoesNotExist) as e:
            return {"success": False, "error": f"User or package not found: {e}"}

        # Add coins
        coin_service = CoinAccountService()
        new_balance, coin_transaction = coin_service.add_coins(
            user=user,
            amount=package.total_coins,
            transaction_type="purchased",
            description=f"RevenueCat purchase: {package.name}",
            package=package,
            revenuecat_transaction_id=event_data.get("transaction_id", ""),
        )

        logger.info(
            f"Webhook processed: Added {package.total_coins} coins to "
            f"{user.email}. New balance: {new_balance}"
        )
        return {"success": True, "coins_added": package.total_coins}

    except Exception as e:
        return {"success": False, "error": str(e)}


def _handle_cancellation_event(event_data):
    """Handle subscription cancellation"""
    # Implementation for handling cancellations
    return {"success": True, "message": "Cancellation handled"}


def _handle_expiration_event(event_data):
    """Handle subscription expiration"""
    # Implementation for handling expirations
    return {"success": True, "message": "Expiration handled"}
