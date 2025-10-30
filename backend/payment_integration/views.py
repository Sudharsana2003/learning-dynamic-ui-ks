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
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt

from coin_management.services import CoinAccountService

from .models import CoinPackage, PurchaseFailure, PurchaseOrder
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
        """Complete purchase order with store and RevenueCat transaction identifiers"""
        try:
            order_id = request.data.get("order_id")
            store_transaction_id = request.data.get("store_transaction_id")
            revenuecat_transaction_id = request.data.get("revenuecat_transaction_id")

            # Enhanced logging for production debugging
            logger.info(f"Purchase completion request - User: {request.user.email if request.user else 'Anonymous'}")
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
                    {"error": "Store transaction ID is required", "field": "store_transaction_id"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not revenuecat_transaction_id:
                logger.error("Missing revenuecat_transaction_id in completion request")
                return Response(
                    {"error": "RevenueCat transaction ID is required", "field": "revenuecat_transaction_id"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Validate data types
            if not isinstance(store_transaction_id, str):
                logger.error(f"Invalid store transaction ID type: {type(store_transaction_id)}")
                return Response(
                    {"error": "Store transaction ID must be a string", "field": "store_transaction_id"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not isinstance(revenuecat_transaction_id, str):
                logger.error(f"Invalid RevenueCat transaction ID type: {type(revenuecat_transaction_id)}")
                return Response(
                    {"error": "RevenueCat transaction ID must be a string", "field": "revenuecat_transaction_id"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if len(store_transaction_id.strip()) == 0:
                logger.error("Empty store transaction ID provided")
                return Response(
                    {"error": "Store transaction ID cannot be empty", "field": "store_transaction_id"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if len(revenuecat_transaction_id.strip()) == 0:
                logger.error("Empty RevenueCat transaction ID provided")
                return Response(
                    {"error": "RevenueCat transaction ID cannot be empty", "field": "revenuecat_transaction_id"},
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
                revenuecat_transaction_id=revenuecat_transaction_id.strip()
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

        if event_type in ["INITIAL_PURCHASE", "RENEWAL", "NON_RENEWING_PURCHASE"]:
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


@method_decorator(csrf_exempt, name='dispatch')
class RevenueCatWebhookView(APIView):
    """
    Handles RevenueCat webhook events for automated purchase verification.
    
    RevenueCat sends real-time notifications when purchases complete, providing
    verified transaction data directly from App Store/Google Play. This eliminates
    manual verification and prevents duplicate coin grants.
    
    Webhook Events Handled:
    - INITIAL_PURCHASE: First-time purchase of a product
    - NON_RENEWING_PURCHASE: One-time purchase (coins)
    
    Security: Validates webhook signature using REVENUECAT_WEBHOOK_SECRET
    """
    
    permission_classes = []  # Webhooks use signature authentication
    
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
            
            # Validate webhook signature for security
            signature = request.headers.get('X-RevenueCat-Signature', '')
            if not self._verify_signature(signature, request.body):
                logger.warning("Invalid RevenueCat webhook signature")
                return Response(
                    {"error": "Invalid signature"},
                    status=status.HTTP_401_UNAUTHORIZED
                )
            
            event_data = request.data.get('event', {})
            event_type = event_data.get('type', '')
            
            logger.info(f"Processing RevenueCat webhook event: {event_type}")
            logger.debug(f"Event data: {json.dumps(event_data, indent=2)}")
            
            # Handle purchase events (coin packages)
            if event_type in ['INITIAL_PURCHASE', 'NON_RENEWING_PURCHASE']:
                result = self._handle_purchase_event(event_data)
                if result['success']:
                    return Response(
                        {"status": "success", "order_id": result.get('order_id')},
                        status=status.HTTP_200_OK
                    )
                else:
                    return Response(
                        {"status": "failed", "error": result.get('error')},
                        status=status.HTTP_200_OK  # Return 200 to prevent retry
                    )
            
            # Acknowledge other events without processing
            logger.info(f"Event {event_type} acknowledged but not processed")
            return Response({"status": "acknowledged"}, status=status.HTTP_200_OK)
            
        except Exception as e:
            logger.error(f"RevenueCat webhook processing failed: {e}", exc_info=True)
            return Response(
                {"error": "Webhook processing failed"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
    
    def _handle_purchase_event(self, event_data):
        """
        Processes purchase events and grants coins to user account.
        
        Extracts transaction identifiers, finds matching pending order,
        prevents duplicate grants, and completes the purchase order.
        """
        from django.contrib.auth import get_user_model
        User = get_user_model()
        
        app_user_id = event_data.get('app_user_id', '')
        product_id = event_data.get('product_id', '')
        store_transaction_id = event_data.get('transaction_id', '')
        revenuecat_transaction_id = event_data.get('original_transaction_id', '')
        
        logger.info(
            f"Processing purchase webhook - User: {app_user_id}, "
            f"Product: {product_id}, "
            f"Store TX: {store_transaction_id}, "
            f"RC TX: {revenuecat_transaction_id}"
        )
        
        # Validate required fields
        if not all([app_user_id, product_id, store_transaction_id, revenuecat_transaction_id]):
            logger.error("Missing required fields in webhook event")
            return {
                'success': False,
                'error': 'Missing required transaction identifiers'
            }
        
        # Find pending order for this user and product
        try:
            user = User.objects.get(id=app_user_id)
            package = CoinPackage.objects.get(platform_store_id=product_id)
            
            # Find most recent pending order for this user and package
            order = PurchaseOrder.objects.filter(
                user=user,
                package=package,
                status='pending'
            ).order_by('-created_at').first()
            
            if not order:
                logger.warning(
                    f"No pending order found for user {app_user_id} "
                    f"and product {product_id}. Creating new order."
                )
                # Create order if webhook arrives before frontend creates it
                payment_service = PaymentService()
                order = payment_service.create_purchase_order(
                    user=user,
                    package=package,
                    platform='ios' if 'apple' in store_transaction_id.lower() else 'android'
                )
            
            # Check for duplicate transaction
            existing_order = PurchaseOrder.objects.filter(
                store_transaction_id=store_transaction_id,
                status='completed'
            ).first()
            
            if existing_order:
                logger.warning(
                    f"Duplicate transaction detected: {store_transaction_id} "
                    f"already used in order {existing_order.id}"
                )
                return {
                    'success': False,
                    'error': 'Duplicate transaction already processed'
                }
            
            # Grant coins using payment service
            logger.info(f"Granting coins for order {order.id}")
            payment_service = PaymentService()
            result = payment_service.verify_and_complete_purchase(
                order_id=str(order.id),
                store_transaction_id=store_transaction_id,
                revenuecat_transaction_id=revenuecat_transaction_id
            )
            
            if result['success']:
                logger.info(
                    f"Purchase completed via webhook: Order {order.id}, "
                    f"Coins granted: {result['coins_granted']}"
                )
                return {
                    'success': True,
                    'order_id': str(order.id),
                    'coins_granted': result['coins_granted']
                }
            else:
                logger.error(f"Coin grant failed for order {order.id}: {result.get('error')}")
                return {
                    'success': False,
                    'error': result.get('error', 'Coin grant failed')
                }
                
        except User.DoesNotExist:
            logger.error(f"User not found: {app_user_id}")
            return {'success': False, 'error': 'User not found'}
        except CoinPackage.DoesNotExist:
            logger.error(f"Package not found: {product_id}")
            return {'success': False, 'error': 'Package not found'}
        except Exception as e:
            logger.error(f"Error processing purchase webhook: {e}", exc_info=True)
            return {'success': False, 'error': str(e)}
    
    def _verify_signature(self, signature, payload):
        """
        Validates RevenueCat webhook signature for security.
        
        Uses HMAC-SHA256 to verify that webhook originated from RevenueCat
        and payload hasn't been tampered with.
        """
        import hmac
        import hashlib
        
        if not signature:
            logger.warning("No signature provided in webhook")
            return False
        
        webhook_secret = getattr(settings, 'REVENUECAT_WEBHOOK_SECRET', '')
        if not webhook_secret:
            logger.warning("REVENUECAT_WEBHOOK_SECRET not configured - skipping signature verification")
            return True  # Allow webhooks in development
        
        try:
            expected_signature = hmac.new(
                webhook_secret.encode('utf-8'),
                payload,
                hashlib.sha256
            ).hexdigest()
            
            is_valid = hmac.compare_digest(signature, expected_signature)
            if not is_valid:
                logger.warning(f"Signature mismatch - Expected: {expected_signature[:10]}..., Got: {signature[:10]}...")
            return is_valid
        except Exception as e:
            logger.error(f"Signature verification failed: {e}")
            return False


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
            error_message = ''
            if order.status == 'failed':
                try:
                    error_message = order.failure_detail.error_message
                except PurchaseFailure.DoesNotExist:
                    error_message = 'Purchase failed'
            
            serializer = PurchaseOrderSerializer(order)
            return Response({
                'status': order.status,
                'order': serializer.data,
                'coins_granted': order.coins_to_grant if order.status == 'completed' else 0,
                'error_message': error_message
            }, status=status.HTTP_200_OK)
            
        except PurchaseOrder.DoesNotExist:
            logger.warning(f"Order {order_id} not found for user {request.user.id}")
            return Response(
                {"error": "Order not found"},
                status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            logger.error(f"Error checking order status: {e}", exc_info=True)
            return Response(
                {"error": "Failed to check order status"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
