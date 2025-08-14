# wrappers/internal_otp.py
import random
import uuid
from datetime import datetime, timedelta

from django.conf import settings
from django.core.cache import cache

CACHE_PREFIX = "internal_otp:"
RESPONSE_OK = 200
RESPONSE_INVALID_OTP = 702
RESPONSE_TOO_MANY = 705
RESPONSE_EXPIRED = 505


def _cache_key(verification_id: str) -> str:
    return f"{CACHE_PREFIX}{verification_id}"


def generate_and_store_otp(phone_number: str):
    """
    Returns a tuple: (payload_dict_for_client, http_status)
    Payload structure mimics external provider enough for your views.
    """
    verification_id = str(uuid.uuid4())
    otp = f"{random.randint(0, 999999):06d}"
    now = datetime.utcnow()
    expires_in = int(getattr(settings, "AUTH_OTP_EXPIRY_SECONDS", 300))
    max_attempts = int(getattr(settings, "AUTH_OTP_MAX_ATTEMPTS", 5))

    cache.set(
        _cache_key(verification_id),
        {
            "phone_number": phone_number,
            "otp": otp,
            "created_at": now.isoformat(),
            "expires_at": (now + timedelta(seconds=expires_in)).isoformat(),
            "attempts": 0,
            "max_attempts": max_attempts,
        },
        timeout=expires_in,
    )

    print("OTP----------------->", otp)

    # Shape compatible enough with your existing code path
    return (
        {
            "data": {
                "status": "success",
                "verificationId": verification_id,
                "message": "OTP created (internal). Check server logs for the code.",
            }
        },
        200,
    )


def validate_internal_otp(verification_id: str, otp_code: str, phone_number: str):
    """
    Returns a dict shaped like the external provider's response.
    {
      "responseCode": <int>,
      "message": <str>
    }
    """
    data = cache.get(_cache_key(verification_id))
    if not data:
        return {
            "responseCode": RESPONSE_EXPIRED,
            "message": "OTP expired or not found.",
        }

    # Keep attempts in cache
    attempts = data.get("attempts", 0)
    max_attempts = data.get("max_attempts", 5)
    if attempts >= max_attempts:
        return {
            "responseCode": RESPONSE_TOO_MANY,
            "message": "Too many attempts. OTP locked.",
        }

    # Phone number should match the one OTP was created for
    if data.get("phone_number") != phone_number:
        data["attempts"] = attempts + 1
        cache.set(
            _cache_key(verification_id), data, timeout=60
        )  # small ttl to retain attempts
        return {
            "responseCode": RESPONSE_INVALID_OTP,
            "message": "Invalid phone number for this verificationId.",
        }

    # Check expiry
    try:
        expires_at = datetime.fromisoformat(data["expires_at"])
    except Exception:
        expires_at = None
    if not expires_at or expires_at < datetime.utcnow():
        cache.delete(_cache_key(verification_id))
        return {
            "responseCode": RESPONSE_EXPIRED,
            "message": "OTP expired.",
        }

    # Validate code
    if data.get("otp") != otp_code:
        data["attempts"] = attempts + 1
        cache.set(
            _cache_key(verification_id), data, timeout=60
        )  # retain until overall expiry
        return {
            "responseCode": RESPONSE_INVALID_OTP,
            "message": "Invalid OTP.",
        }

    # Success → cleanup
    cache.delete(_cache_key(verification_id))
    return {
        "responseCode": RESPONSE_OK,
        "message": "OTP validated successfully.",
    }
