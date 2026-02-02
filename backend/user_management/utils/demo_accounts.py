"""
Demo account utilities for OTP bypass functionality.

This module provides functions to check if a phone number is a demo account
and whether it should bypass OTP validation.
"""

import logging

from django.conf import settings

logger = logging.getLogger(__name__)


def normalize_phone_number(phone_number: str) -> str:
    """
    Normalize phone number for comparison.
    Handles format variations:
    - +919876543210 → 919876543210
    - 919876543210 → 919876543210
    - 9876543210 → 9876543210
    """
    if not phone_number:
        return ""
    # Remove common formatting characters
    normalized = phone_number.replace("+", "").replace(" ", "").replace("-", "")
    return normalized


def get_demo_account(phone_number: str):
    """
    Get a DemoAccount instance for the given phone number if it exists and is active.

    Args:
        phone_number: Phone number to look up (any format)

    Returns:
        DemoAccount instance if found and active, None otherwise
    """
    from user_management.models import DemoAccount

    if not phone_number:
        return None

    normalized = normalize_phone_number(phone_number)

    # Try exact match first
    demo = DemoAccount.objects.filter(phone_number=phone_number, is_active=True).first()

    if demo:
        return demo

    # Try normalized match (handles +91 vs 91 variations)
    demo = (
        DemoAccount.objects.filter(is_active=True)
        .extra(
            where=[
                "REPLACE(REPLACE(REPLACE(phone_number, '+', ''), ' ', ''), '-', '') = %s"
            ],
            params=[normalized],
        )
        .first()
    )

    return demo


def is_demo_account(phone_number: str) -> bool:
    """
    Check if a phone number is registered as an active demo account.

    Uses two-tier lookup:
    1. Database first (preferred): Queries DemoAccount table for active entries
    2. Environment variable fallback (backward compatibility): Checks DEMO_PHONE_NUMBER setting

    Args:
        phone_number: Phone number to check (any format)

    Returns:
        True if this is a demo account, False otherwise
    """
    if not phone_number:
        return False

    # 1. Check database (preferred)
    demo = get_demo_account(phone_number)
    if demo and demo.should_bypass_otp():
        logger.debug(f"Demo account found in database: {demo.name}")
        return True

    # 2. Fallback to environment variable for backward compatibility
    env_demo_phone = getattr(settings, "DEMO_PHONE_NUMBER", None)
    if env_demo_phone:
        normalized_input = normalize_phone_number(phone_number)
        normalized_env = normalize_phone_number(env_demo_phone)
        if normalized_input == normalized_env:
            logger.debug(
                "Demo account matched via DEMO_PHONE_NUMBER environment variable"
            )
            return True

    return False


def validate_demo_otp(phone_number: str, otp_code: str) -> bool:
    """
    Validate OTP for a demo account.

    Args:
        phone_number: Phone number to check
        otp_code: OTP code provided by user

    Returns:
        True if:
        - Phone is in DemoAccount table with custom_otp matching, or
        - Phone is in DemoAccount table with no custom_otp (any OTP accepted), or
        - Phone matches DEMO_PHONE_NUMBER env var (any OTP accepted)

        False if:
        - Not a demo account, or
        - Demo account has custom_otp that doesn't match
    """
    if not phone_number:
        return False

    # 1. Check database demo account
    demo = get_demo_account(phone_number)
    if demo:
        is_valid = demo.validate_otp(otp_code)
        if is_valid:
            logger.info(f"Demo OTP validated for: {demo.name}")
        else:
            logger.warning(f"Demo OTP validation failed for: {demo.name}")
        return is_valid

    # 2. Fallback to environment variable (accepts any OTP)
    env_demo_phone = getattr(settings, "DEMO_PHONE_NUMBER", None)
    if env_demo_phone:
        normalized_input = normalize_phone_number(phone_number)
        normalized_env = normalize_phone_number(env_demo_phone)
        if normalized_input == normalized_env:
            logger.info("Demo OTP validated via DEMO_PHONE_NUMBER (any OTP accepted)")
            return True

    return False


def get_demo_account_info(phone_number: str) -> dict | None:
    """
    Get demo account information for tracking/logging purposes.

    Args:
        phone_number: Phone number to look up

    Returns:
        Dictionary with demo account info, or None if not a demo account
    """
    demo = get_demo_account(phone_number)
    if demo:
        return {
            "id": str(demo.id),
            "name": demo.name,
            "phone_number": demo.phone_number,
            "purpose": demo.purpose,
            "has_custom_otp": bool(demo.custom_otp),
        }

    # Check environment variable fallback
    env_demo_phone = getattr(settings, "DEMO_PHONE_NUMBER", None)
    if env_demo_phone:
        normalized_input = normalize_phone_number(phone_number)
        normalized_env = normalize_phone_number(env_demo_phone)
        if normalized_input == normalized_env:
            return {
                "id": "env-fallback",
                "name": "Environment Variable Demo",
                "phone_number": env_demo_phone,
                "purpose": "Legacy DEMO_PHONE_NUMBER setting",
                "has_custom_otp": False,
            }

    return None
