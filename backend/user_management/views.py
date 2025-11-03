import logging

from rest_framework.decorators import (
    api_view,
    authentication_classes,
    permission_classes,
)
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework import status
from django.db import transaction

from django.conf import settings
from django.http import JsonResponse

from core.posthog_client import capture_event, identify_user
from language.models import Language
from .models import LoginHistory
from wrappers.auth_io import (
    get_otp_from_message_central,
    get_tokens_for_user,
    validate_otp_by_message_central,
)
from wrappers.internal_otp import generate_and_store_otp, validate_internal_otp

from .models import CustomUser as User
from .serializers import LanguageUpdateSerializer, UserProfileSerializer

logger = logging.getLogger(__name__)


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
            return JsonResponse({
                "exists": True,
                "is_active": False,
                "error": "Your account has been deactivated. Please contact support for assistance.",
                "code": "account_deactivated"
            }, status=403)
        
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

    if not country_code or not phone_number:
        return JsonResponse(
            {"error": "Country code and phone number are required"}, status=400
        )

    phone_number_str = country_code + phone_number

    demo_full_number = country_code + phone_number if country_code and phone_number else None

    # Demo phone shortcut: create user if missing and immediately return mock success
    if demo_full_number and demo_full_number == settings.DEMO_PHONE_NUMBER:
        user, created = User.objects.get_or_create(
            phone_number=demo_full_number,
            defaults={
                "username": demo_full_number,
                # Provide a safe default DOB 18 years ago if not supplied
                "date_of_birth": __import__("datetime").date.today().replace(year=__import__("datetime").date.today().year - 18),
                "full_name": full_name or "Demo User",
            },
        )
        if full_name and user.full_name != full_name:
            user.full_name = full_name
            user.save(update_fields=["full_name"])
        # Return shape consistent with external provider success
        return JsonResponse({
            "status": "success",
            "message": "Demo OTP bypass successful",
            "verificationId": "demo-verification-id",
            "demo": True,
        })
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
        )

        # Track new user registration in PostHog
        # Note: User will be fully identified after OTP verification
        logger.info(f"New user created: {phone_number_str}")

    # OTP dispatch: internal vs external
    if getattr(settings, "AUTH_USE_INTERNAL_OTP", False):
        payload, status = generate_and_store_otp(phone_number_str)
        return JsonResponse(payload, status=status)

    # External provider path (existing behavior)
    response = get_otp_from_message_central(country_code, phone_number)
    if response.status_code == 200:
        return JsonResponse(response.json())
    elif (
        response.status_code == 400
        and response.json().get("message") == "REQUEST_ALREADY_EXISTS"
    ):
        return JsonResponse(response.json())
    else:
        return JsonResponse(
            {"status": "error", "message": response.text}, status=response.status_code
        )


def track_api_login(request, user):
    """Track API-based login in LoginHistory"""
    try:
        # Get IP address
        x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
        if x_forwarded_for:
            ip_address = x_forwarded_for.split(',')[0]
        else:
            ip_address = request.META.get('REMOTE_ADDR', '')
        
        # Get user agent
        user_agent = request.META.get('HTTP_USER_AGENT', '')
        user_agent_lower = user_agent.lower()
        
        # Parse device type
        device_type = 'desktop'
        if 'mobile' in user_agent_lower or 'android' in user_agent_lower:
            device_type = 'mobile'
        elif 'tablet' in user_agent_lower or 'ipad' in user_agent_lower:
            device_type = 'tablet'
        
        # Parse browser
        browser = 'Unknown'
        if 'chrome' in user_agent_lower and 'edg' not in user_agent_lower:
            browser = 'Chrome'
        elif 'safari' in user_agent_lower and 'chrome' not in user_agent_lower:
            browser = 'Safari'
        elif 'firefox' in user_agent_lower:
            browser = 'Firefox'
        elif 'edg' in user_agent_lower:
            browser = 'Edge'
        
        # Parse OS
        os = 'Unknown'
        if 'windows' in user_agent_lower:
            os = 'Windows'
        elif 'mac' in user_agent_lower and 'iphone' not in user_agent_lower:
            os = 'macOS'
        elif 'android' in user_agent_lower:
            os = 'Android'
        elif 'iphone' in user_agent_lower or 'ipad' in user_agent_lower:
            os = 'iOS'
        elif 'linux' in user_agent_lower:
            os = 'Linux'
        
        # Create login history record
        LoginHistory.objects.create(
            user=user,
            ip_address=ip_address,
            user_agent=user_agent,
            device_type=device_type,
            browser=browser,
            os=os,
            success=True
        )
    except Exception as e:
        # Don't let tracking failure break the login
        logger = logging.getLogger(__name__)
        logger.error(f"Failed to track API login: {str(e)}")


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def verify_otp_view(request):
    verification_id = request.data.get("verificationId")
    otp_code = request.data.get("otp_code")
    phone_number = request.data.get("phoneNumber")

    if not verification_id or not otp_code or not phone_number:
        return JsonResponse(
            {"error": "verificationId, otp_code, and phoneNumber are required."},
            status=400,
        )

    # Demo phone shortcut: accept any OTP
    if phone_number == settings.DEMO_PHONE_NUMBER:
        user, created = User.objects.get_or_create(
            phone_number=phone_number,
            defaults={
                "username": phone_number,
                "date_of_birth": __import__("datetime").date.today().replace(year=__import__("datetime").date.today().year - 18),
                "full_name": "Demo User",
            },
        )

        # Track login in LoginHistory
        track_api_login(request, user)

        # Identify user in PostHog
        identify_user(user.id, {
            'phone': user.phone_number,
            'full_name': user.full_name,
            'signup_date': user.date_joined.isoformat(),
            'is_demo': True,
        })

        # Track login/registration event
        capture_event(
            'user_registered' if created else 'user_logged_in',
            user.id,
            {
                'login_method': 'phone_otp',
                'platform': 'demo',
                'is_demo': True,
            }
        )

        tokens = get_tokens_for_user(user)
        return JsonResponse(
            {
                "user": user.id,
                "verified": True,
                "message": "Demo OTP accepted.",
                "access": tokens["access"],
                "refresh": tokens["refresh"],
                "demo": True,
            }
        )

    try:
        user = User.objects.get(phone_number=phone_number)
    except User.DoesNotExist:
        return JsonResponse({"error": "User with this phone number does not exist."}, status=404)

    # Internal verification path
    if getattr(settings, "AUTH_USE_INTERNAL_OTP", False):
        response_data = validate_internal_otp(verification_id, otp_code, phone_number)
        if response_data.get("responseCode") == 200:
            # Check if this is a new user (just registered)
            is_new_user = user.last_login is None

            # Track login in LoginHistory
            track_api_login(request, user)

            # Identify user in PostHog
            identify_user(user.id, {
                'phone': user.phone_number,
                'full_name': user.full_name,
                'date_of_birth': user.date_of_birth.isoformat() if user.date_of_birth else None,
                'signup_date': user.date_joined.isoformat(),
            })

            # Track login or registration event
            capture_event(
                'user_registered' if is_new_user else 'user_logged_in',
                user.id,
                {
                    'login_method': 'phone_otp',
                    'platform': 'internal_otp',
                }
            )

            tokens = get_tokens_for_user(user)
            return JsonResponse(
                {
                    "user": user.id,
                    "verified": True,
                    "message": response_data.get(
                        "message", "OTP validated successfully."
                    ),
                    "access": tokens["access"],
                    "refresh": tokens["refresh"],
                }
            )
        else:
            # Mirror external error handling shape
            code = response_data.get("responseCode")
            message = response_data.get("message", "OTP validation failed.")
            status = 400 if code in (702, 705, 505) else 400
            return JsonResponse({"status": code, "message": message}, status=status)

    # External provider path (existing behavior)
    response = validate_otp_by_message_central(verification_id, otp_code)

    try:
        response_data = response.json()
    except ValueError:
        return JsonResponse(
            {"error": "Invalid response from OTP provider."}, status=502
        )

    if response_data.get("responseCode") == 200:
        # Check if this is a new user (just registered)
        is_new_user = user.last_login is None

        # Track login in LoginHistory
        track_api_login(request, user)

        # Identify user in PostHog
        identify_user(user.id, {
            'phone': user.phone_number,
            'full_name': user.full_name,
            'date_of_birth': user.date_of_birth.isoformat() if user.date_of_birth else None,
            'signup_date': user.date_joined.isoformat(),
        })

        # Track login or registration event
        capture_event(
            'user_registered' if is_new_user else 'user_logged_in',
            user.id,
            {
                'login_method': 'phone_otp',
                'platform': 'message_central',
            }
        )

        tokens = get_tokens_for_user(user)
        return JsonResponse(
            {
                "user": user.id,
                "verified": True,
                "message": "OTP validated successfully.",
                "access": tokens["access"],
                "refresh": tokens["refresh"],
            }
        )
    elif response_data.get("responseCode") == 702:
        return JsonResponse(
            {
                "status": response_data.get("responseCode"),
                "message": response_data.get("message"),
            },
            status=400,
        )
    elif response_data.get("responseCode") in (705, 505):
        return JsonResponse(
            {
                "status": response_data.get("responseCode"),
                "message": response_data.get("message"),
            },
            status=400,
        )

    return JsonResponse(
        {
            "status": response_data.get("responseCode"),
            "message": response_data.get("message"),
        },
        status=400,
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def update_language(request):
    serializer = LanguageUpdateSerializer(data=request.data)
    if serializer.is_valid():
        primary_code = serializer.validated_data["language_code"]
        lang = Language.objects.get(code=primary_code)

        # Get previous language for tracking
        previous_language = request.user.audio_language.code if request.user.audio_language else None

        # Assign and persist
        request.user.audio_language = lang
        request.user.save(update_fields=["audio_language"])

        # Track language change in PostHog
        capture_event(
            'language_changed',
            request.user.id,
            {
                'new_language': primary_code,
                'previous_language': previous_language,
                'language_name': lang.name,
            }
        )

        return JsonResponse({"status": "updated"})
    return JsonResponse(serializer.errors, status=400)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_user_profile(request):
    """Get current user's profile information"""
    serializer = UserProfileSerializer(request.user, context={'request': request})
    return Response(serializer.data, status=status.HTTP_200_OK)


@api_view(["PUT", "PATCH"])
@permission_classes([IsAuthenticated])
def update_user_profile(request):
    """Update current user's profile information"""
    serializer = UserProfileSerializer(
        request.user,
        data=request.data,
        partial=request.method == 'PATCH',
        context={'request': request}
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
            "is_valid": True
        }
        return Response(user_data, status=status.HTTP_200_OK)
    except Exception as e:
        logger.error(f"Token validation error: {str(e)}")
        return Response(
            {"error": "Token validation failed", "is_valid": False},
            status=status.HTTP_401_UNAUTHORIZED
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
