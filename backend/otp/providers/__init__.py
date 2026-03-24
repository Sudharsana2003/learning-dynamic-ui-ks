import logging

logger = logging.getLogger(__name__)

# Canonical provider name constants
PROVIDER_MESSAGE_CENTRAL = "message_central"
PROVIDER_TWILIO_VERIFY = "twilio_verify"

# Ordered fallback: if the primary fails, try the other one
_FALLBACK_MAP = {
    PROVIDER_MESSAGE_CENTRAL: PROVIDER_TWILIO_VERIFY,
    PROVIDER_TWILIO_VERIFY: PROVIDER_MESSAGE_CENTRAL,
}


def _get_provider_class(provider_name: str):
    """Return the provider class for the given name (lazy-imported to avoid circular deps)."""
    from otp.providers.message_central import MessageCentralProvider
    from otp.providers.twilio import TwilioVerifyProvider

    registry = {
        PROVIDER_MESSAGE_CENTRAL: MessageCentralProvider,
        PROVIDER_TWILIO_VERIFY: TwilioVerifyProvider,
    }
    cls = registry.get(provider_name.lower())
    if cls is None:
        raise ValueError(
            f"Unknown OTP provider: '{provider_name}'. "
            f"Supported: {list(registry.keys())}"
        )
    return cls


def get_fallback_provider_name(primary_name: str) -> str:
    """Return the fallback provider name for the given primary."""
    return _FALLBACK_MAP.get(primary_name)


def get_otp_provider():
    """
    Return the SMS provider for the initial OTP send.

    Priority:
    1. OTPSettings.provider field (CMS setting)
    2. Hardcoded fallback if DB is unreachable

    Returns:
        OTPProviderBase instance
    """
    try:
        from otp.models import OTPSettings

        provider_name = OTPSettings.get_provider()
        logger.info(f"[OTP] Using send provider: {provider_name} (CMS setting)")
        return _get_provider_class(provider_name)()
    except Exception as e:
        logger.error(f"[OTP] DB lookup failed: {e}. Falling back to default.")

    logger.info(
        f"[OTP] Using send provider: {PROVIDER_MESSAGE_CENTRAL} (hardcoded fallback)"
    )
    return _get_provider_class(PROVIDER_MESSAGE_CENTRAL)()


def get_otp_resend_provider():
    """
    Return the SMS provider for OTP resends.

    Priority:
    1. OTPSettings.resend_provider field (CMS setting)
    2. Hardcoded fallback if DB is unreachable

    Returns:
        OTPProviderBase instance
    """
    try:
        from otp.models import OTPSettings

        provider_name = OTPSettings.get_resend_provider()
        logger.info(f"[OTP] Using resend provider: {provider_name} (CMS setting)")
        return _get_provider_class(provider_name)()
    except Exception as e:
        logger.error(f"[OTP] DB lookup failed: {e}. Falling back to default.")

    logger.info(
        f"[OTP] Using resend provider: {PROVIDER_MESSAGE_CENTRAL} (hardcoded fallback)"
    )
    return _get_provider_class(PROVIDER_MESSAGE_CENTRAL)()
