import logging
import random
import uuid
from datetime import datetime, timedelta

from django.conf import settings
from django.core.cache import cache

from wrappers.zeptomail import send_otp_email

logger = logging.getLogger(__name__)

CACHE_PREFIX = "email_otp:"
RESPONSE_OK = 200
RESPONSE_INVALID_OTP = 702
RESPONSE_TOO_MANY = 705
RESPONSE_EXPIRED = 505


def _cache_key(verification_id: str) -> str:
    return f"{CACHE_PREFIX}{verification_id}"


def generate_and_send_email_otp(email: str):
    """
    Generate OTP, store in cache, and send via ZeptoMail.

    Returns:
        (verification_id, error_message) - verification_id is None on failure.
    """
    verification_id = str(uuid.uuid4())
    otp = f"{random.randint(0, 999999):06d}"
    now = datetime.utcnow()
    expires_in = int(getattr(settings, "AUTH_OTP_EXPIRY_SECONDS", 300))
    max_attempts = int(getattr(settings, "AUTH_OTP_MAX_ATTEMPTS", 5))

    cache.set(
        _cache_key(verification_id),
        {
            "email": email,
            "otp": otp,
            "created_at": now.isoformat(),
            "expires_at": (now + timedelta(seconds=expires_in)).isoformat(),
            "attempts": 0,
            "max_attempts": max_attempts,
        },
        timeout=expires_in,
    )

    sent = send_otp_email(email, otp)
    if not sent:
        cache.delete(_cache_key(verification_id))
        return None, "Failed to send verification email. Please try again."

    logger.info(f"Email OTP generated for {email}, verification_id={verification_id}")
    return verification_id, None


def validate_email_otp(verification_id: str, otp_code: str, email: str):
    """
    Validate email OTP from cache.

    Returns dict with responseCode and message (same shape as internal_otp).
    """
    data = cache.get(_cache_key(verification_id))
    if not data:
        return {
            "responseCode": RESPONSE_EXPIRED,
            "message": "OTP expired or not found.",
        }

    attempts = data.get("attempts", 0)
    max_attempts = data.get("max_attempts", 5)
    if attempts >= max_attempts:
        return {
            "responseCode": RESPONSE_TOO_MANY,
            "message": "Too many attempts. Please request a new code.",
        }

    if data.get("email") != email:
        data["attempts"] = attempts + 1
        cache.set(_cache_key(verification_id), data, timeout=60)
        return {
            "responseCode": RESPONSE_INVALID_OTP,
            "message": "Invalid email for this verification.",
        }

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

    if data.get("otp") != otp_code:
        data["attempts"] = attempts + 1
        cache.set(_cache_key(verification_id), data, timeout=60)
        return {
            "responseCode": RESPONSE_INVALID_OTP,
            "message": "Invalid OTP.",
        }

    # Success
    cache.delete(_cache_key(verification_id))
    return {
        "responseCode": RESPONSE_OK,
        "message": "OTP validated successfully.",
    }
