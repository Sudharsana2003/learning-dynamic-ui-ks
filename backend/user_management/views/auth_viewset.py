import logging

from rest_framework import status
from rest_framework.decorators import (
    api_view,
    authentication_classes,
    parser_classes,
    permission_classes,
)
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from django.conf import settings
from django.contrib.auth.signals import user_logged_in
from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone

from core.cache import cache_user_api
from core.posthog_client import capture_event, identify_user
from language.models import Language
from otp.providers import get_otp_provider, get_otp_resend_provider
from rewards.referral_service import ReferralService
from user_management.app_integrity import verify_request_integrity
from user_management.models import AppleAuthProfile
from user_management.models import CustomUser as User
from user_management.models import GoogleAuthProfile, LoginHistory
from user_management.serializers import (
    LanguageUpdateSerializer,
    ThemeUpdateSerializer,
    UserProfileSerializer,
)
from user_management.utils.demo_accounts import (
    get_demo_account_info,
    is_demo_account,
    validate_demo_otp,
)
from utils.etag_utils import etag_response
from utils.request_utils import get_client_ip
from wrappers.auth_io import classify_message_central_error, get_tokens_for_user
from wrappers.internal_otp import generate_and_store_otp, validate_internal_otp

logger = logging.getLogger(__name__)


def _verify_apple_token(identity_token: str, audience: str) -> dict:
    """
    Verify Apple identity token using Apple's JWKS endpoint.

    audience: IOS_APP_ID (bundle ID) for iOS, APPLE_SERVICE_ID for Android/web.
    """
    import jwt
    from jwt import PyJWKClient

    jwks_client = PyJWKClient("https://appleid.apple.com/auth/keys")
    signing_key = jwks_client.get_signing_key_from_jwt(identity_token)
    payload = jwt.decode(
        identity_token,
        signing_key.key,
        algorithms=["RS256"],
        audience=audience,
        issuer="https://appleid.apple.com",
    )
    return payload


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@parser_classes([JSONParser])
def apple_auth_view(request):
    """
    Authenticate or register a user via Sign in with Apple.

    Request body:
    - identity_token: JWT identity token from Apple (required)
    - full_name: User's full name (optional, Apple only sends on first sign-in)
    - email: User's email (optional, Apple only sends on first sign-in)
    - device_info: Device info dict (optional)
    """
    identity_token = request.data.get("identity_token")
    full_name = request.data.get("full_name")
    email = request.data.get("email")
    device_info = request.data.get("device_info")
    platform = request.data.get("platform", "ios")
    referral_code = request.data.get("referral_code")

    if not identity_token:
        return JsonResponse({"error": "identity_token is required."}, status=400)

    if platform == "android":
        audience = settings.APPLE_SERVICE_ID
    else:
        audience = settings.IOS_APP_ID

    if not audience:
        logger.error(f"[Apple Auth] Missing audience setting for platform={platform}")
        return JsonResponse(
            {"error": "Apple Sign-In is not configured for this platform."}, status=500
        )

    try:
        apple_payload = _verify_apple_token(identity_token, audience)
    except Exception as e:
        logger.warning(f"[Apple Auth] Token verification failed: {e}")
        return JsonResponse(
            {"error": "Invalid or expired Apple identity token."}, status=401
        )

    apple_user_id = apple_payload.get("sub")
    if not apple_user_id:
        return JsonResponse(
            {"error": "Invalid Apple token: missing subject."}, status=401
        )

    # Apple only sends email on first sign-in; prefer token value
    resolved_email = email or apple_payload.get("email") or ""

    # real_user_status: 0=unsupported, 1=unknown, 2=likely real person
    raw_real_user_status = apple_payload.get("real_user_status")
    real_user_status_str = (
        str(raw_real_user_status) if raw_real_user_status is not None else ""
    )

    with transaction.atomic():
        try:
            apple_profile = AppleAuthProfile.objects.select_related("user").get(
                apple_id=apple_user_id
            )
            user = apple_profile.user
            is_new_user = False
            update_fields = ["updated_at"]
            if full_name and not apple_profile.full_name:
                apple_profile.full_name = full_name
                update_fields.append("full_name")
            if real_user_status_str and not apple_profile.real_user_status:
                apple_profile.real_user_status = real_user_status_str
                update_fields.append("real_user_status")
            if len(update_fields) > 1:
                apple_profile.save(update_fields=update_fields)
            if full_name and not user.full_name:
                user.full_name = full_name
                user.save(update_fields=["full_name"])
        except AppleAuthProfile.DoesNotExist:
            base_username = f"apple_{apple_user_id[:20]}"
            username = base_username
            counter = 1
            while User.objects.filter(username=username).exists():
                username = f"{base_username}_{counter}"
                counter += 1

            user = User.objects.create(
                username=username,
                email=resolved_email,
                full_name=full_name or "",
                login_by="apple",
            )
            AppleAuthProfile.objects.create(
                user=user,
                apple_id=apple_user_id,
                email=resolved_email,
                full_name=full_name or "",
                real_user_status=real_user_status_str,
            )
            is_new_user = True

    if not user.is_active:
        return JsonResponse(
            {
                "error": "Your account has been deactivated. Please contact support.",
                "code": "account_deactivated",
            },
            status=403,
        )

    ReferralService.ensure_user_has_code(user)

    if is_new_user and referral_code:
        success, message = ReferralService.process_signup_referral(
            referred_user=user, referral_code=referral_code, request=request
        )
        if success:
            logger.info(f"Referral processed for apple user {user.id}: {message}")
        else:
            logger.warning(f"Referral failed for apple user {user.id}: {message}")

    track_api_login(request, user, device_info)
    user_logged_in.send(sender=user.__class__, request=request, user=user)

    identify_user(
        user.id,
        {
            "email": resolved_email,
            "full_name": user.full_name,
            "signup_date": user.date_joined.isoformat(),
            "login_method": "apple",
        },
    )

    capture_event(
        "user_registered" if is_new_user else "user_logged_in",
        user.id,
        {"login_method": "apple", "platform": platform},
    )

    tokens = get_tokens_for_user(user)

    return JsonResponse(
        {
            "user": user.id,
            "verified": True,
            "is_new_user": is_new_user,
            "full_name": user.full_name or "",
            "email": resolved_email,
            "message": "Apple authentication successful.",
            "access": tokens["access"],
            "refresh": tokens["refresh"],
        }
    )


def _verify_google_token(id_token_str: str) -> dict:
    """
    Verify Google ID token using Google's public keys.

    Returns the decoded payload containing sub, email, name, picture, etc.
    """
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token as google_id_token

    payload = google_id_token.verify_oauth2_token(
        id_token_str,
        google_requests.Request(),
        audience=settings.GOOGLE_CLIENT_ID,
    )

    if payload.get("iss") not in (
        "accounts.google.com",
        "https://accounts.google.com",
    ):
        raise ValueError("Invalid issuer.")

    return payload


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@parser_classes([JSONParser])
def google_auth_view(request):
    """
    Authenticate or register a user via Google Sign-In.

    Request body:
    - id_token: JWT ID token from Google (required)
    - full_name: User's full name (optional)
    - email: User's email (optional)
    - device_info: Device info dict (optional)
    """
    id_token_value = request.data.get("id_token")
    full_name = request.data.get("full_name")
    email = request.data.get("email")
    device_info = request.data.get("device_info")
    platform = request.data.get("platform", "android")
    referral_code = request.data.get("referral_code")

    if not id_token_value:
        return JsonResponse({"error": "id_token is required."}, status=400)

    if not settings.GOOGLE_CLIENT_ID:
        logger.error("[Google Auth] GOOGLE_CLIENT_ID not configured")
        return JsonResponse({"error": "Google Sign-In is not configured."}, status=500)

    try:
        google_payload = _verify_google_token(id_token_value)
    except Exception as e:
        logger.warning(f"[Google Auth] Token verification failed: {e}")
        return JsonResponse(
            {"error": "Invalid or expired Google ID token."}, status=401
        )

    google_user_id = google_payload.get("sub")
    if not google_user_id:
        return JsonResponse(
            {"error": "Invalid Google token: missing subject."}, status=401
        )

    resolved_email = email or google_payload.get("email") or ""
    resolved_name = full_name or google_payload.get("name") or ""
    picture_url = google_payload.get("picture") or ""

    with transaction.atomic():
        try:
            google_profile = GoogleAuthProfile.objects.select_related("user").get(
                google_id=google_user_id
            )
            user = google_profile.user
            is_new_user = False

            # Update profile data if we have new info
            updated_fields = []
            if resolved_name and not google_profile.full_name:
                google_profile.full_name = resolved_name
                updated_fields.append("full_name")
            if resolved_email and not google_profile.email:
                google_profile.email = resolved_email
                updated_fields.append("email")
            if picture_url and picture_url != google_profile.picture_url:
                google_profile.picture_url = picture_url
                updated_fields.append("picture_url")
            if updated_fields:
                updated_fields.append("updated_at")
                google_profile.save(update_fields=updated_fields)

            if resolved_name and not user.full_name:
                user.full_name = resolved_name
                user.save(update_fields=["full_name"])

        except GoogleAuthProfile.DoesNotExist:
            base_username = f"google_{google_user_id[:20]}"
            username = base_username
            counter = 1
            while User.objects.filter(username=username).exists():
                username = f"{base_username}_{counter}"
                counter += 1

            user = User.objects.create(
                username=username,
                email=resolved_email,
                full_name=resolved_name,
                login_by="google",
            )
            GoogleAuthProfile.objects.create(
                user=user,
                google_id=google_user_id,
                email=resolved_email,
                full_name=resolved_name,
                picture_url=picture_url,
            )
            is_new_user = True

    if not user.is_active:
        return JsonResponse(
            {
                "error": "Your account has been deactivated. Please contact support.",
                "code": "account_deactivated",
            },
            status=403,
        )

    ReferralService.ensure_user_has_code(user)

    if is_new_user and referral_code:
        success, message = ReferralService.process_signup_referral(
            referred_user=user, referral_code=referral_code, request=request
        )
        if success:
            logger.info(f"Referral processed for google user {user.id}: {message}")
        else:
            logger.warning(f"Referral failed for google user {user.id}: {message}")

    track_api_login(request, user, device_info)
    user_logged_in.send(sender=user.__class__, request=request, user=user)

    identify_user(
        user.id,
        {
            "email": resolved_email,
            "full_name": user.full_name,
            "signup_date": user.date_joined.isoformat(),
            "login_method": "google",
        },
    )

    capture_event(
        "user_registered" if is_new_user else "user_logged_in",
        user.id,
        {"login_method": "google", "platform": platform},
    )

    tokens = get_tokens_for_user(user)

    return JsonResponse(
        {
            "user": user.id,
            "verified": True,
            "is_new_user": is_new_user,
            "message": "Google authentication successful.",
            "access": tokens["access"],
            "refresh": tokens["refresh"],
        }
    )


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def check_user_exists_view(request):
    phone_number = request.data.get("phone_number")

    if not phone_number:
        return JsonResponse({"error": "Phone number is required"}, status=400)

    try:
        user = User.objects.get(phone_number=phone_number)

        # Check if user account is deactivated
        if not user.is_active:
            return JsonResponse(
                {
                    "exists": True,
                    "is_active": False,
                    "error": "Your account has been deactivated. Please contact support for assistance.",
                    "code": "account_deactivated",
                },
                status=403,
            )

        return JsonResponse({"exists": True, "is_active": True})
    except User.DoesNotExist:
        return JsonResponse({"exists": False})


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def send_otp_view(request):
    country_code = request.data.get("country_code")
    phone_number = request.data.get("phone_number")
    date_of_birth = request.data.get("date_of_birth")
    full_name = request.data.get("full_name")
    is_resend = request.data.get("is_resend", False)

    if not country_code or not phone_number:
        return JsonResponse(
            {"error": "Country code and phone number are required"}, status=400
        )

    phone_number_str = country_code + phone_number

    # Demo account check: bypass SMS provider for demo accounts
    if is_demo_account(phone_number_str):
        demo_info = get_demo_account_info(phone_number_str)
        user, created = User.objects.get_or_create(
            phone_number=phone_number_str,
            defaults={
                "username": phone_number_str,
                # Provide a safe default DOB 18 years ago if not supplied
                "date_of_birth": __import__("datetime")
                .date.today()
                .replace(year=__import__("datetime").date.today().year - 18),
                "full_name": full_name or "Demo User",
            },
        )
        if full_name and user.full_name != full_name:
            user.full_name = full_name
            user.save(update_fields=["full_name"])

        logger.info(f"Demo OTP request for: {demo_info.get('name', phone_number_str)}")

        # Return shape consistent with external provider success
        # No SMS sent - skips SMS provider entirely
        return JsonResponse(
            {
                "status": "success",
                "message": "Demo OTP bypass successful",
                "verificationId": "demo-verification-id",
                "demo": True,
            }
        )
    # If user is new, validate DOB & full name
    if not User.objects.filter(phone_number=phone_number_str).exists():
        if not date_of_birth or not full_name:
            return JsonResponse(
                {"error": "Full name and date of birth are required for new users."},
                status=400,
            )

        from datetime import date, datetime

        try:
            dob = datetime.strptime(date_of_birth, "%d/%m/%Y").date()
        except ValueError:
            return JsonResponse(
                {"error": "Invalid date format. Use DD/MM/YYYY."}, status=400
            )

        age = (date.today() - dob).days // 365
        if age < 13:
            return JsonResponse(
                {"error": "You must be at least 13 years old."}, status=400
            )

        User.objects.create(
            phone_number=phone_number_str,
            username=phone_number_str,
            date_of_birth=dob,
            full_name=full_name,
            login_by="phone",
        )

        # Track new user registration in PostHog
        # Note: User will be fully identified after OTP verification
        logger.info(f"New user created: {phone_number_str}")

    # OTP dispatch: internal vs external
    if getattr(settings, "AUTH_USE_INTERNAL_OTP", False):
        payload, status = generate_and_store_otp(phone_number_str)
        return JsonResponse(payload, status=status)

    # External provider path — provider selected via CMS OTP settings
    provider = get_otp_resend_provider() if is_resend else get_otp_provider()
    result = provider.send_otp(phone_number, country_code)

    if result.success:
        return JsonResponse(
            {
                "responseCode": 200,
                "data": {
                    "verificationId": result.verification_id,
                    "timeout": str(result.timeout),
                    "transactionId": result.transaction_id or "",
                },
            }
        )

    logger.error(
        f"OTP send failed via {provider.provider_name} for {phone_number_str}: {result.message}"
    )
    return JsonResponse({"status": "error", "message": result.message}, status=400)


def track_api_login(request, user, device_info=None):
    """
    Track API-based login in LoginHistory with comprehensive device information

    Args:
        request: Django request object
        user: User object
        device_info: Optional dict with device/network info from frontend
    """
    try:
        import logging

        logger = logging.getLogger(__name__)

        print(f"\n{'='*80}")
        print("[TRACK LOGIN DEBUG] Starting login tracking")
        print(f"[TRACK LOGIN DEBUG] User: {user.username}")
        print(f"[TRACK LOGIN DEBUG] Device info received: {device_info}")
        print(f"[TRACK LOGIN DEBUG] Device info type: {type(device_info)}")
        print(f"{'='*80}\n")

        logger.info(f"[Track Login] Tracking login for user {user.username}")
        logger.info(f"[Track Login] Device info received: {device_info}")
        logger.info(f"[Track Login] Device info type: {type(device_info)}")

        # Get IP address using common utility
        ip_address = get_client_ip(request) or ""

        # Get user agent
        user_agent = request.META.get("HTTP_USER_AGENT", "")
        user_agent_lower = user_agent.lower()

        # Parse device type
        device_type = "desktop"
        if "mobile" in user_agent_lower or "android" in user_agent_lower:
            device_type = "mobile"
        elif "tablet" in user_agent_lower or "ipad" in user_agent_lower:
            device_type = "tablet"

        # Parse browser
        browser = "Unknown"
        # Check if it's a mobile app (not a browser)
        if (
            device_info
            and isinstance(device_info, dict)
            and device_info.get("platform") in ["ios", "android"]
        ):
            browser = "Mobile App"
        elif "chrome" in user_agent_lower and "edg" not in user_agent_lower:
            browser = "Chrome"
        elif "safari" in user_agent_lower and "chrome" not in user_agent_lower:
            browser = "Safari"
        elif "firefox" in user_agent_lower:
            browser = "Firefox"
        elif "edg" in user_agent_lower:
            browser = "Edge"

        # Parse OS
        os = "Unknown"
        if "windows" in user_agent_lower:
            os = "Windows"
        elif "mac" in user_agent_lower and "iphone" not in user_agent_lower:
            os = "macOS"
        elif "android" in user_agent_lower:
            os = "Android"
        elif "iphone" in user_agent_lower or "ipad" in user_agent_lower:
            os = "iOS"
        elif "linux" in user_agent_lower:
            os = "Linux"

        # Prepare login history data
        login_data = {
            "user": user,
            "ip_address": ip_address,
            "user_agent": user_agent,
            "device_type": device_type,
            "browser": browser,
            "os": os,
            "success": True,
        }

        # Add device info from frontend if provided
        if device_info and isinstance(device_info, dict):
            # Device Hardware
            if "device_make" in device_info:
                login_data["device_make"] = device_info["device_make"]
            if "device_model" in device_info:
                login_data["device_model"] = device_info["device_model"]
            if "device_model_id" in device_info:
                login_data["device_model_id"] = device_info["device_model_id"]
            if "device_year" in device_info:
                login_data["device_year"] = device_info["device_year"]

            # Operating System
            if "os_name" in device_info:
                login_data["os"] = device_info["os_name"]
            if "os_version" in device_info:
                login_data["os_version"] = device_info["os_version"]
            if "os_build_id" in device_info:
                login_data["os_build_id"] = device_info["os_build_id"]

            # Screen Properties
            if "screen_width" in device_info:
                login_data["screen_width"] = device_info["screen_width"]
            if "screen_height" in device_info:
                login_data["screen_height"] = device_info["screen_height"]
            if "screen_scale" in device_info:
                login_data["screen_scale"] = device_info["screen_scale"]
            if "screen_ppi" in device_info:
                login_data["screen_ppi"] = device_info["screen_ppi"]
            if "screen_density_bucket" in device_info:
                login_data["screen_density_bucket"] = device_info[
                    "screen_density_bucket"
                ]

            # App Context
            if "app_version" in device_info:
                login_data["app_version"] = device_info["app_version"]
            if "app_build_number" in device_info:
                login_data["app_build_number"] = device_info["app_build_number"]
            if "platform" in device_info:
                login_data["platform"] = device_info["platform"]

            # Device Capabilities
            if "is_device" in device_info:
                login_data["is_device"] = device_info["is_device"]
            if "total_memory" in device_info:
                login_data["total_memory"] = device_info["total_memory"]

            # User Preferences
            if "notifications_enabled" in device_info:
                login_data["notifications_enabled"] = device_info[
                    "notifications_enabled"
                ]
            if "user_locale" in device_info:
                login_data["user_locale"] = device_info["user_locale"]
            if "user_timezone" in device_info:
                login_data["user_timezone"] = device_info["user_timezone"]

            # Network Information
            # Frontend sends 'connection_type', map it to 'network_type'
            if "connection_type" in device_info:
                login_data["network_type"] = device_info["connection_type"]
            elif "network_type" in device_info:
                login_data["network_type"] = device_info["network_type"]

            # cellular_generation can be None, convert to empty string for CharField
            if "cellular_generation" in device_info:
                cellular_gen = device_info["cellular_generation"]
                login_data["cellular_generation"] = (
                    cellular_gen if cellular_gen is not None else ""
                )

            if "is_connection_expensive" in device_info:
                login_data["is_connection_expensive"] = device_info[
                    "is_connection_expensive"
                ]

            logger.info(f"[Track Login] Final login_data keys: {login_data.keys()}")
            logger.info(
                f"[Track Login] Device fields being saved: "
                f"device_make={login_data.get('device_make')}, "
                f"device_model={login_data.get('device_model')}"
            )

        # Create login history record
        login_record = LoginHistory.objects.create(**login_data)
        logger.info(f"[Track Login] Login record created with ID: {login_record.id}")
        logger.info(
            f"[Track Login] Saved device_make: {login_record.device_make}, device_model: {login_record.device_model}"
        )
    except Exception as e:
        # Don't let tracking failure break the login
        logger = logging.getLogger(__name__)
        logger.error(f"Failed to track API login: {str(e)}")
        import traceback

        logger.error(f"Traceback: {traceback.format_exc()}")


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@parser_classes([JSONParser])
def verify_otp_view(request):
    """
    Unified OTP verification endpoint with server-side integrity enforcement.

    This endpoint handles OTP verification for all platforms. The server decides
    when to enforce app integrity based on the app_integrity_strict_mode feature flag.
    """
    from core.feature_flags import is_feature_enabled

    # Extract request data
    verification_id = request.data.get("verificationId")
    otp_code = request.data.get("otp_code")
    phone_number = request.data.get("phoneNumber")
    device_info = request.data.get("device_info")
    referral_code = request.data.get("referral_code")  # Optional referral code

    # App Integrity fields (optional - sent by newer clients)
    integrity_token = request.data.get("integrity_token")
    integrity_platform = request.data.get("integrity_platform")  # 'ios' or 'android'
    integrity_supported = request.data.get("integrity_supported", False)

    logger.info(
        f"[OTP Verify] phone={phone_number}, integrity_supported={integrity_supported}"
    )

    # Validate required fields
    if not verification_id or not otp_code or not phone_number:
        return JsonResponse(
            {"error": "verificationId, otp_code, and phoneNumber are required."},
            status=400,
        )

    # =========================================================================
    # App Integrity Verification (Server-side enforcement)
    # =========================================================================
    integrity_verification = None

    # Check if integrity verification should be performed
    if settings.APP_INTEGRITY_ENABLED and (integrity_supported or integrity_token):
        integrity_data = {
            "integrity_token": integrity_token,
            "integrity_platform": integrity_platform,
            "integrity_supported": integrity_supported,
            "challenge": f"auth:{phone_number}:{verification_id}",
            "user_id": None,  # Will be set after user lookup
        }

        integrity_verification = verify_request_integrity(integrity_data)

        # Log integrity verification result
        platform_name = integrity_platform or "unknown"
        logger.info(
            f"App integrity verification ({platform_name}) for {phone_number}: "
            f"verified={integrity_verification.get('integrity_verified')}, "
            f"risk={integrity_verification.get('risk_level')}"
        )

        # Block high-risk attempts regardless of strict mode
        if integrity_verification.get(
            "risk_level"
        ) == "high" and not integrity_verification.get("integrity_verified"):
            capture_event(
                "app_integrity_verification_failed",
                None,
                {
                    "phone_number": phone_number,
                    "platform": integrity_verification.get("platform", "unknown"),
                    "risk_level": integrity_verification["risk_level"],
                    "has_token": integrity_verification["has_integrity_token"],
                },
            )

            return JsonResponse(
                {
                    "error": "Security verification failed. Please try again.",
                    "code": "integrity_high_risk",
                },
                status=403,
            )

    # =========================================================================
    # Strict Mode Enforcement (Server decides, not client)
    # =========================================================================

    # Create a temporary user-like object for scope checking (demo user detection)
    class TempUser:
        def __init__(self, phone):
            self.phone_number = phone
            self.id = None
            self.is_authenticated = False

    temp_user = TempUser(phone_number)
    strict_mode_enabled = is_feature_enabled("app_integrity_strict_mode", temp_user)

    if strict_mode_enabled:
        # In strict mode, server requires valid integrity verification
        # Client must provide integrity token - server enforces this
        if not integrity_verification or not integrity_verification.get(
            "integrity_verified", False
        ):
            logger.warning(
                f"Strict mode: Blocking login for {phone_number} - "
                f"integrity_supported={integrity_supported}, "
                f"has_token={bool(integrity_token)}, "
                f"verified={integrity_verification.get('integrity_verified') if integrity_verification else None}"
            )

            capture_event(
                "app_integrity_strict_mode_blocked",
                None,
                {
                    "phone_number": phone_number,
                    "integrity_supported": integrity_supported,
                    "has_token": bool(integrity_token),
                    "integrity_verified": (
                        integrity_verification.get("integrity_verified", False)
                        if integrity_verification
                        else False
                    ),
                },
            )

            return JsonResponse(
                {
                    "error": "App integrity verification required.",
                    "code": "integrity_strict_mode",
                },
                status=403,
            )

    # =========================================================================
    # Demo Account Handling
    # =========================================================================
    if is_demo_account(phone_number):
        if validate_demo_otp(phone_number, otp_code):
            demo_info = get_demo_account_info(phone_number)
            user, created = User.objects.get_or_create(
                phone_number=phone_number,
                defaults={
                    "username": phone_number,
                    "date_of_birth": __import__("datetime")
                    .date.today()
                    .replace(year=__import__("datetime").date.today().year - 18),
                    "full_name": "Demo User",
                },
            )

            # Update integrity verification with user ID
            if integrity_verification:
                integrity_verification["user_id"] = str(user.id)

            # Track login in LoginHistory
            track_api_login(request, user, device_info)

            # Send Django login signal for easyaudit
            user_logged_in.send(sender=user.__class__, request=request, user=user)

            # Track demo account login
            capture_event(
                "demo_account_login",
                user.id,
                {
                    "demo_name": demo_info.get("name") if demo_info else None,
                    "demo_purpose": demo_info.get("purpose") if demo_info else None,
                    "with_integrity": bool(integrity_verification),
                },
            )

            # Identify user in PostHog
            identify_user(
                user.id,
                {
                    "phone": user.phone_number,
                    "full_name": user.full_name,
                    "signup_date": user.date_joined.isoformat(),
                    "is_demo": True,
                },
            )

            # Track login/registration event
            capture_event(
                "user_registered" if created else "user_logged_in",
                user.id,
                {
                    "login_method": "phone_otp",
                    "platform": "demo",
                    "is_demo": True,
                    "integrity_verified": (
                        integrity_verification.get("integrity_verified")
                        if integrity_verification
                        else None
                    ),
                },
            )

            tokens = get_tokens_for_user(user)

            response_payload = {
                "user": user.id,
                "verified": True,
                "message": "Demo OTP accepted.",
                "access": tokens["access"],
                "refresh": tokens["refresh"],
                "demo": True,
            }

            # Add integrity verification info if available
            if integrity_verification:
                response_payload["integrity_verification"] = {
                    "verified": integrity_verification["integrity_verified"],
                    "risk_level": integrity_verification["risk_level"],
                    "has_token": integrity_verification["has_integrity_token"],
                }

            return JsonResponse(response_payload)
        else:
            # Demo account exists but OTP is invalid (custom_otp didn't match)
            return JsonResponse(
                {"error": "Invalid OTP code for demo account."},
                status=400,
            )

    # =========================================================================
    # Regular User OTP Verification
    # =========================================================================
    try:
        user = User.objects.get(phone_number=phone_number)
    except User.DoesNotExist:
        return JsonResponse(
            {"error": "User with this phone number does not exist."}, status=404
        )

    # Update integrity verification with user ID
    if integrity_verification:
        integrity_verification["user_id"] = str(user.id)

    # Internal verification path
    if getattr(settings, "AUTH_USE_INTERNAL_OTP", False):
        response_data = validate_internal_otp(verification_id, otp_code, phone_number)
        if response_data.get("responseCode") == 200:
            return _handle_successful_otp_verification(
                request,
                user,
                device_info,
                integrity_verification,
                "internal_otp",
                referral_code,
            )
        else:
            # Mirror external error handling shape
            code = response_data.get("responseCode")
            message = response_data.get("message", "OTP validation failed.")
            http_status = 400 if code in (702, 705, 505) else 400
            return JsonResponse(
                {"status": code, "message": message}, status=http_status
            )

    # External provider path — provider selected via OTP_PROVIDER admin toggle
    provider = get_otp_provider()
    otp_result = provider.verify_otp(verification_id, otp_code, phone_number)

    if otp_result.success:
        return _handle_successful_otp_verification(
            request,
            user,
            device_info,
            integrity_verification,
            provider.provider_name,
            referral_code,
        )

    logger.warning(
        f"OTP verification failed: provider={provider.provider_name}, "
        f"status={otp_result.status}, phone={phone_number}"
    )

    if (
        provider.provider_name == "message_central"
        and otp_result.raw_response is not None
    ):

        class _MCResponseAdapter:
            def __init__(self, data):
                self._data = data
                self.status_code = 400
                self.text = str(data)

            def json(self):
                return self._data

        user_message, http_status, internal_message = classify_message_central_error(
            _MCResponseAdapter(otp_result.raw_response)
        )
        logger.error(f"MC OTP verification error: {internal_message}")
        return JsonResponse(
            {"status": "error", "message": user_message}, status=http_status
        )

    # Twilio (or MC with no raw_response): map standardised OTPVerifyResponse status
    _twilio_status_map = {
        "expired": ("OTP has expired. Please request a new one.", 400),
        "max_attempts": ("Too many incorrect attempts. Please request a new OTP.", 429),
        "pending": ("Invalid OTP code. Please try again.", 400),
        "canceled": ("Verification was canceled. Please request a new OTP.", 400),
    }
    user_message, http_status = _twilio_status_map.get(
        otp_result.status, (otp_result.message, 400)
    )
    return JsonResponse(
        {"status": "error", "message": user_message}, status=http_status
    )


def _handle_successful_otp_verification(
    request, user, device_info, integrity_verification, platform, referral_code=None
):
    """
    Helper function to handle successful OTP verification.
    Reduces code duplication between internal and external OTP paths.
    """
    is_new_user = user.last_login is None

    # Generate referral code for user (if they don't have one)
    ReferralService.ensure_user_has_code(user)

    # Process referral if this is a new user and referral code was provided
    if is_new_user and referral_code:
        success, message = ReferralService.process_signup_referral(
            referred_user=user, referral_code=referral_code, request=request
        )
        # Log result but don't block signup
        if success:
            logger.info(f"Referral processed for user {user.id}: {message}")
        else:
            logger.warning(f"Referral failed for user {user.id}: {message}")

    # Track login in LoginHistory
    track_api_login(request, user, device_info)

    # Send Django login signal for easyaudit
    user_logged_in.send(sender=user.__class__, request=request, user=user)

    # Identify user in PostHog
    identify_user(
        user.id,
        {
            "phone": user.phone_number,
            "full_name": user.full_name,
            "date_of_birth": (
                user.date_of_birth.isoformat() if user.date_of_birth else None
            ),
            "signup_date": user.date_joined.isoformat(),
        },
    )

    # Track login or registration event
    event_props = {
        "login_method": "phone_otp",
        "platform": platform,
    }
    if integrity_verification:
        event_props["integrity_verified"] = integrity_verification.get(
            "integrity_verified"
        )
        event_props["integrity_risk_level"] = integrity_verification.get("risk_level")

    capture_event(
        "user_registered" if is_new_user else "user_logged_in",
        user.id,
        event_props,
    )

    tokens = get_tokens_for_user(user)

    response_payload = {
        "user": user.id,
        "verified": True,
        "message": "OTP validated successfully.",
        "access": tokens["access"],
        "refresh": tokens["refresh"],
    }

    # Add integrity verification info if available
    if integrity_verification:
        response_payload["integrity_verification"] = {
            "verified": integrity_verification["integrity_verified"],
            "risk_level": integrity_verification["risk_level"],
            "has_token": integrity_verification["has_integrity_token"],
        }

    return JsonResponse(response_payload)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def update_language(request):
    serializer = LanguageUpdateSerializer(data=request.data)
    if serializer.is_valid():
        audio_code = serializer.validated_data.get("language_code")
        app_code = serializer.validated_data.get("app_language_code")

        pref = request.user.pref
        updated_fields = []
        response_payload = {"status": "updated"}

        # Update audio (playback) language if provided
        if audio_code:
            previous_audio = pref.audio_language.code if pref.audio_language else None
            audio_lang = Language.objects.get(code=audio_code)
            pref.audio_language = audio_lang
            updated_fields.append("audio_language")
            response_payload["audio_language"] = audio_code

            capture_event(
                "language_changed",
                request.user.id,
                {
                    "new_language": audio_code,
                    "previous_language": previous_audio,
                    "language_name": audio_lang.name,
                    "type": "audio",
                },
            )

        # Update app (UI) language if provided
        if app_code:
            previous_app = pref.app_language.code if pref.app_language else None

            # Handle "system_default" or empty string as null (system default)
            if app_code == "system_default" or app_code == "":
                pref.app_language = None
                updated_fields.append("app_language")
                response_payload["app_language"] = None

                capture_event(
                    "app_language_changed",
                    request.user.id,
                    {
                        "new_app_language": "system_default",
                        "previous_app_language": previous_app,
                        "language_name": "System Default",
                        "type": "ui",
                    },
                )
            else:
                app_lang = Language.objects.get(code=app_code)
                pref.app_language = app_lang
                updated_fields.append("app_language")
                response_payload["app_language"] = app_code

                capture_event(
                    "app_language_changed",
                    request.user.id,
                    {
                        "new_app_language": app_code,
                        "previous_app_language": previous_app,
                        "language_name": app_lang.name,
                        "type": "ui",
                    },
                )

        if updated_fields:
            pref.save(update_fields=updated_fields)

        return Response(response_payload)

    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def update_theme(request):
    """Update user's theme preference (light/dark/system)."""
    serializer = ThemeUpdateSerializer(data=request.data)
    if serializer.is_valid():
        pref = request.user.pref
        previous = pref.theme_preference
        new_theme = serializer.validated_data["theme_preference"]
        pref.theme_preference = new_theme
        pref.save(update_fields=["theme_preference"])

        capture_event(
            "theme_changed", request.user.id, {"previous": previous, "new": new_theme}
        )

        return Response(
            {
                "success": True,
                "message": "Theme preference updated successfully.",
                "data": {"theme_preference": new_theme},
            }
        )
    return Response(
        {
            "success": False,
            "message": "Invalid theme preference.",
            "data": serializer.errors,
        },
        status=status.HTTP_400_BAD_REQUEST,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@cache_user_api(ttl=600)
def get_user_profile(request):
    """Get current user's profile information"""
    from user_management.models import CustomUser

    user = CustomUser.objects.select_related(
        "preference",
        "preference__audio_language",
        "preference__app_language",
    ).get(pk=request.user.pk)
    serializer = UserProfileSerializer(user, context={"request": request})
    return etag_response(request, serializer.data)


@api_view(["PUT", "PATCH"])
@permission_classes([IsAuthenticated])
def update_user_profile(request):
    """Update current user's profile information"""
    serializer = UserProfileSerializer(
        request.user,
        data=request.data,
        partial=request.method == "PATCH",
        context={"request": request},
    )
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def validate_token_view(request):
    """Validate JWT token and return user info if valid"""
    try:
        # If we reach here, the token is valid (verified by IsAuthenticated)
        # Return minimal user data to confirm authentication
        user_data = {
            "id": request.user.id,
            "phone_number": request.user.phone_number,
            "full_name": request.user.full_name,
            "is_valid": True,
        }
        return Response(user_data, status=status.HTTP_200_OK)
    except Exception as e:
        logger.error(f"Token validation error: {str(e)}")
        return Response(
            {"error": "Token validation failed", "is_valid": False},
            status=status.HTTP_401_UNAUTHORIZED,
        )


@api_view(["DELETE"])
@permission_classes([IsAuthenticated])
def delete_account_view(request):
    user = request.user
    try:
        with transaction.atomic():
            # Soft delete - anonymize user data but keep related records
            user.soft_delete()
            logger.info(f"User {user.id} soft deleted successfully")
    except Exception as e:
        logger.exception("Account deletion failed")
        return Response(
            {"error": "Failed to delete account", "detail": str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@parser_classes([JSONParser])
def token_refresh_view(request):
    """
    Unified JWT token refresh with server-side App Integrity enforcement.

    This endpoint handles token refresh with optional Android Play Integrity
    verification. The server decides whether to enforce integrity based on
    the 'app_integrity_strict_mode' feature flag.

    App Integrity verification happens at critical authentication points:
    1. Login (OTP verification)
    2. Token refresh (this endpoint)

    Request body:
    - refresh: JWT refresh token (required)
    - integrity_token: Platform-specific integrity token (optional)
    - integrity_platform: 'ios' or 'android' (optional)
    - integrity_supported: Whether device supports integrity (optional)

    When 'app_integrity_strict_mode' feature flag is enabled:
    - Integrity verification is REQUIRED
    - Requests without valid integrity verification are rejected with 403

    When feature flag is disabled:
    - Integrity verification is optional
    - High-risk requests are logged but allowed
    """

    refresh_token = request.data.get("refresh")
    if not refresh_token:
        return JsonResponse({"error": "Refresh token is required."}, status=400)

    # App Integrity fields (optional - iOS or Android)
    integrity_token = request.data.get("integrity_token")
    integrity_platform = request.data.get("integrity_platform")  # 'ios' or 'android'
    integrity_supported = request.data.get("integrity_supported", False)

    # Verify app integrity if provided (iOS or Android)
    integrity_verification = None
    if integrity_supported and integrity_token:
        integrity_data = {
            "integrity_token": integrity_token,
            "integrity_platform": integrity_platform,
            "integrity_supported": integrity_supported,
            "challenge": f"refresh:{refresh_token[:10]}:{timezone.now().isoformat()}",
            "user_id": None,  # Will be extracted from token
        }

        integrity_verification = verify_request_integrity(integrity_data)

        # Log integrity verification result
        platform_name = integrity_platform or "unknown"
        logger.info(
            f"App integrity verification ({platform_name}) for token refresh: {integrity_verification}"
        )

        # For token refresh, we're more permissive - log but don't block high-risk
        if (
            integrity_verification["risk_level"] == "high"
            and not integrity_verification["integrity_verified"]
        ):
            # Track security event but allow refresh
            capture_event(
                "app_integrity_refresh_high_risk",
                None,
                {
                    "platform": integrity_verification.get("platform", "unknown"),
                    "risk_level": integrity_verification["risk_level"],
                    "has_token": integrity_verification["has_integrity_token"],
                    "details": str(integrity_verification["details"]),
                },
            )

    # Use Django REST Framework SimpleJWT for token refresh
    try:
        refresh_token_obj = RefreshToken(refresh_token)

        # Get user from token for integrity context
        user_id = refresh_token_obj.payload.get("user_id")
        if integrity_verification and user_id:
            integrity_verification["user_id"] = str(user_id)

        # Check if strict mode is enabled via feature flag
        # In strict mode, we require valid integrity verification even for token refresh
        from core.feature_flags import is_feature_enabled

        # Look up user to check demo status for feature flag scoping
        user = None
        if user_id:
            try:
                user = User.objects.get(id=user_id)
            except User.DoesNotExist:
                pass

        strict_mode_enabled = is_feature_enabled("app_integrity_strict_mode", user)

        if strict_mode_enabled:
            # In strict mode, integrity verification must succeed for token refresh
            if not integrity_verification or not integrity_verification.get(
                "integrity_verified", False
            ):
                logger.warning(
                    f"Strict mode: Blocking token refresh for user {user_id} - integrity not verified"
                )

                # Track strict mode block event
                capture_event(
                    "app_integrity_strict_mode_refresh_blocked",
                    user_id,
                    {
                        "integrity_supported": integrity_supported,
                        "has_token": bool(integrity_token),
                        "integrity_verified": (
                            integrity_verification.get("integrity_verified", False)
                            if integrity_verification
                            else False
                        ),
                    },
                )

                return JsonResponse(
                    {
                        "error": "App integrity verification required.",
                        "code": "integrity_strict_mode",
                    },
                    status=403,
                )

        # Generate new access token
        new_access_token = str(refresh_token_obj.access_token)

        # Track successful token refresh
        if integrity_verification:
            capture_event(
                "token_refresh_with_integrity",
                user_id,
                {
                    "integrity_verified": integrity_verification["integrity_verified"],
                    "risk_level": integrity_verification["risk_level"],
                    "has_token": integrity_verification["has_integrity_token"],
                },
            )

        response_data = {
            "access": new_access_token,
            "refresh": str(refresh_token_obj),
        }

        # Include integrity information in response if verification was performed
        if integrity_verification:
            response_data.update(
                {
                    "integrity_verified": integrity_verification["integrity_verified"],
                    "risk_level": integrity_verification["risk_level"],
                }
            )

        return JsonResponse(response_data, status=200)

    except TokenError as e:
        logger.warning(f"Invalid refresh token: {str(e)}")
        return JsonResponse({"error": "Invalid refresh token."}, status=401)
    except Exception as e:
        logger.error(f"Token refresh error: {str(e)}")
        return JsonResponse({"error": "Token refresh failed."}, status=400)


# =========================================================================
# Email Authentication (ZeptoMail OTP)
# =========================================================================


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@parser_classes([JSONParser])
def check_email_exists_view(request):
    """Check if a user with the given email exists (email login_by only)."""
    email = request.data.get("email")
    if not email:
        return JsonResponse({"error": "Email is required"}, status=400)

    email = email.lower().strip()
    try:
        user = User.objects.get(email=email, login_by="email")
        if not user.is_active:
            return JsonResponse(
                {
                    "exists": True,
                    "is_active": False,
                    "error": "This account has been deactivated.",
                    "code": "account_deactivated",
                },
                status=403,
            )
        return JsonResponse({"exists": True, "is_active": True})
    except User.DoesNotExist:
        return JsonResponse({"exists": False})


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@parser_classes([JSONParser])
def send_email_otp_view(request):
    """Send OTP to email via ZeptoMail. Creates user if new (requires name + DOB)."""
    import re

    from wrappers.email_otp import generate_and_send_email_otp

    email = request.data.get("email")
    full_name = request.data.get("full_name")
    date_of_birth = request.data.get("date_of_birth")

    if not email:
        return JsonResponse({"error": "Email is required."}, status=400)

    email = email.lower().strip()

    # Validate email format
    if not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]+$", email):
        return JsonResponse(
            {"error": "Please enter a valid email address."}, status=400
        )

    # Check if user exists with email login
    user_exists = User.objects.filter(email=email, login_by="email").exists()

    # New user: validate name and DOB, then create
    if not user_exists:
        if not full_name or not date_of_birth:
            return JsonResponse(
                {"error": "Full name and date of birth are required for new users."},
                status=400,
            )

        full_name = full_name.strip()
        if len(full_name) < 2:
            return JsonResponse(
                {"error": "Please enter your full name (at least 2 characters)."},
                status=400,
            )

        from datetime import date, datetime

        try:
            dob = datetime.strptime(date_of_birth, "%d/%m/%Y").date()
        except ValueError:
            return JsonResponse(
                {"error": "Invalid date format. Please use DD/MM/YYYY."}, status=400
            )

        if dob > date.today():
            return JsonResponse(
                {"error": "Date of birth cannot be in the future."}, status=400
            )

        age = (date.today() - dob).days // 365
        if age < 13:
            return JsonResponse(
                {"error": "You must be at least 13 years old to create an account."},
                status=400,
            )

        try:
            User.objects.create(
                email=email,
                username=email,
                full_name=full_name,
                date_of_birth=dob,
                login_by="email",
            )
            logger.info(f"New email user created: {email}")
        except Exception:
            # Race condition: user was created between exists() check and create()
            if not User.objects.filter(email=email, login_by="email").exists():
                logger.error(f"Failed to create email user: {email}")
                return JsonResponse(
                    {
                        "error": "Unable to create account. Please try again.",
                    },
                    status=500,
                )

    # Generate and send OTP
    verification_id, error = generate_and_send_email_otp(email)
    if error:
        return JsonResponse(
            {"error": "We couldn't send the verification email. Please try again."},
            status=500,
        )

    return JsonResponse(
        {
            "status": "success",
            "data": {
                "verificationId": verification_id,
            },
        }
    )


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@parser_classes([JSONParser])
def verify_email_otp_view(request):
    """Verify email OTP and return JWT tokens."""
    from wrappers.email_otp import validate_email_otp

    verification_id = request.data.get("verificationId")
    otp_code = request.data.get("otp_code")
    email = request.data.get("email")
    device_info = request.data.get("device_info")
    referral_code = request.data.get("referral_code")

    if not verification_id or not otp_code or not email:
        return JsonResponse(
            {"error": "Please enter the verification code sent to your email."},
            status=400,
        )

    email = email.lower().strip()

    # Validate OTP
    result = validate_email_otp(verification_id, otp_code, email)

    if result.get("responseCode") != 200:
        code = result.get("responseCode")
        # Map codes to user-friendly messages
        _email_otp_errors = {
            702: ("The code you entered is incorrect. Please try again.", 400),
            705: (
                "Too many incorrect attempts. Please request a new code.",
                429,
            ),
            505: (
                "This code has expired. Please request a new one.",
                400,
            ),
        }
        user_message, http_status = _email_otp_errors.get(
            code, (result["message"], 400)
        )
        return JsonResponse(
            {"status": code, "message": user_message}, status=http_status
        )

    # OTP validated — find user
    try:
        user = User.objects.get(email=email, login_by="email")
    except User.DoesNotExist:
        return JsonResponse(
            {"error": "No account found with this email address."}, status=404
        )

    if not user.is_active:
        return JsonResponse(
            {
                "error": "Your account has been deactivated. Please contact support.",
                "code": "account_deactivated",
            },
            status=403,
        )

    return _handle_successful_email_verification(
        request, user, device_info, referral_code
    )


def _handle_successful_email_verification(
    request, user, device_info, referral_code=None
):
    """Handle successful email OTP verification — mirrors phone OTP post-verify logic."""
    is_new_user = user.last_login is None

    ReferralService.ensure_user_has_code(user)

    if is_new_user and referral_code:
        success, message = ReferralService.process_signup_referral(
            referred_user=user, referral_code=referral_code, request=request
        )
        if success:
            logger.info(f"Referral processed for email user {user.id}: {message}")
        else:
            logger.warning(f"Referral failed for email user {user.id}: {message}")

    track_api_login(request, user, device_info)
    user_logged_in.send(sender=user.__class__, request=request, user=user)

    identify_user(
        user.id,
        {
            "email": user.email,
            "full_name": user.full_name,
            "date_of_birth": (
                user.date_of_birth.isoformat() if user.date_of_birth else None
            ),
            "signup_date": user.date_joined.isoformat(),
        },
    )

    capture_event(
        "user_registered" if is_new_user else "user_logged_in",
        user.id,
        {"login_method": "email_otp", "platform": "email"},
    )

    tokens = get_tokens_for_user(user)

    return JsonResponse(
        {
            "user": user.id,
            "verified": True,
            "message": "Email verified successfully.",
            "access": tokens["access"],
            "refresh": tokens["refresh"],
        }
    )
