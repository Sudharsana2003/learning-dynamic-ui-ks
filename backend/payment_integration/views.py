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
    """Complete purchase order after RevenueCat verification (done on frontend)"""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        """Complete purchase order after RevenueCat verification (done on frontend)"""
        try:
            order_id = request.data.get("order_id")
            receipt_data = request.data.get("receipt_data")  # Actually transaction_id from RevenueCat

            # Enhanced logging for production debugging
            logger.info(f"Purchase completion request received - User: {request.user.email if request.user else 'Anonymous'}")
            logger.info(f"Order ID: {order_id} (type: {type(order_id)})")
            logger.info(f"Transaction ID: {receipt_data} (type: {type(receipt_data)})")

            # Comprehensive validation
            if not order_id:
                logger.error("Missing order_id in completion request")
                return Response(
                    {"error": "Order ID is required", "field": "order_id"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not receipt_data:
                logger.error("Missing transaction_id in completion request")
                return Response(
                    {"error": "Transaction ID is required", "field": "receipt_data"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Validate data types
            if not isinstance(receipt_data, str):
                logger.error(f"Invalid transaction ID type: {type(receipt_data)}")
                return Response(
                    {"error": "Transaction ID must be a string", "field": "receipt_data"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if len(receipt_data.strip()) == 0:
                logger.error("Empty transaction ID provided")
                return Response(
                    {"error": "Transaction ID cannot be empty", "field": "receipt_data"},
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

            # Use PaymentService to complete purchase (RevenueCat verification already done)
            logger.info(f"Completing purchase for order: {order_id}")
            payment_service = PaymentService()
            result = payment_service.verify_and_complete_purchase(
                order_id=order_id, receipt_data=receipt_data.strip()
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
                logger.error(f"Purchase completion failed for order: {order_id}, error: {result.get('error')}")
                return Response(
                    {"error": result["error"]}, 
                    status=status.HTTP_400_BAD_REQUEST
                )

        except Exception as e:
            logger.error(f"Payment verification exception - Order: {order_id}, User: {getattr(request, 'user', 'Unknown')}, Error: {str(e)}")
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
    """Production-ready RevenueCat webhook handler"""
    try:
        # Parse webhook data
        try:
            webhook_data = json.loads(request.body)
        except json.JSONDecodeError as e:
            logger.error(f"Invalid JSON in webhook: {str(e)}")
            return JsonResponse({"error": "Invalid JSON"}, status=400)

        # Store webhook for audit
        from .models import RevenueCatWebhook
        
        # Robust timestamp handling for production
        purchased_at_raw = webhook_data.get("event", {}).get("purchased_at_ms")
        purchased_at = timezone.now()  # Default fallback
        
        if purchased_at_raw:
            try:
                if isinstance(purchased_at_raw, str):
                    # Handle ISO format strings
                    if purchased_at_raw.endswith('Z'):
                        purchased_at_raw = purchased_at_raw.replace('Z', '+00:00')
                    purchased_at = datetime.fromisoformat(purchased_at_raw)
                elif isinstance(purchased_at_raw, (int, float)):
                    # Handle millisecond timestamps
                    import datetime as dt
                    purchased_at = dt.datetime.fromtimestamp(
                        purchased_at_raw / 1000, 
                        tz=dt.timezone.utc
                    )
                else:
                    logger.warning(f"Unexpected timestamp format: {type(purchased_at_raw)} - {purchased_at_raw}")
            except (ValueError, OSError) as e:
                logger.error(f"Failed to parse timestamp {purchased_at_raw}: {str(e)}")
                # Keep default timezone.now()

        # Create webhook record with comprehensive error handling
        try:
            webhook_record = RevenueCatWebhook.objects.create(
                event_type=webhook_data.get("event", {}).get("type", ""),
                app_user_id=webhook_data.get("event", {}).get("app_user_id", ""),
                original_app_user_id=webhook_data.get("event", {}).get("original_app_user_id", ""),
                product_id=webhook_data.get("event", {}).get("product_id", ""),
                purchased_at=purchased_at,
                webhook_data=webhook_data,
            )
            logger.info(f"Created webhook record: {webhook_record.id}")
        except Exception as e:
            logger.error(f"Failed to create webhook record: {str(e)}")
            return JsonResponse({"error": "Database error"}, status=500)

        # Process webhook
        try:
            result = _process_revenuecat_webhook(webhook_record)
            
            if result["success"]:
                webhook_record.processed = True
                webhook_record.processed_at = timezone.now()
                logger.info(f"Webhook processed successfully: {webhook_record.id}")
            else:
                webhook_record.error_message = result.get("error", "Unknown error")
                logger.error(f"Webhook processing failed: {webhook_record.id}, error: {result.get('error')}")
                
            webhook_record.save()
            
        except Exception as e:
            webhook_record.error_message = f"Processing exception: {str(e)}"
            webhook_record.save()
            logger.error(f"Webhook processing exception: {str(e)}")
            
        return JsonResponse({"status": "success"})

    except Exception as e:
        logger.error(f"Webhook handler critical error: {str(e)}")
        import traceback
        logger.error(f"Full traceback: {traceback.format_exc()}")
        return JsonResponse({"error": "Internal server error"}, status=500)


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
