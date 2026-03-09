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
    Return an OTP provider instance based on the admin-configured OTPSettings.

    Priority:
    1. OTPSettings.provider field (admin panel)
    2. OTP_PROVIDER setting / env var  (fallback if DB lookup fails)

    Returns:
        OTPProviderBase instance
    """
    # 1. Admin panel (DB)
    try:
        from otp.models import OTPSettings

        provider_name = OTPSettings.get_provider()
        logger.info(f"[OTP] Using provider: {provider_name} (admin setting)")
        return _get_provider_class(provider_name)()
    except Exception as e:
        logger.error(f"[OTP] DB lookup failed: {e}. Falling back to settings.")

    # 2. Hardcoded fallback (DB unreachable)
    logger.info(
        f"[OTP] Using provider: {PROVIDER_MESSAGE_CENTRAL} (hardcoded fallback)"
    )
    return _get_provider_class(PROVIDER_MESSAGE_CENTRAL)()
