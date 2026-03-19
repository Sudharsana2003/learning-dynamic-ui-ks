import logging

import requests

from django.conf import settings

logger = logging.getLogger(__name__)

ZEPTOMAIL_API_URL = "https://api.zeptomail.in/v1.1/email"


def send_otp_email(email: str, otp: str) -> bool:
    """Send OTP code to email via ZeptoMail transactional email API."""
    api_token = getattr(settings, "ZEPTOMAIL_API_TOKEN", "")
    from_email = getattr(settings, "ZEPTOMAIL_FROM_EMAIL", "noreply@kadhaishorts.com")
    from_name = getattr(settings, "ZEPTOMAIL_FROM_NAME", "Kadhai Shorts")

    if not api_token:
        logger.error("ZEPTOMAIL_API_TOKEN not configured")
        return False

    payload = {
        "from": {"address": from_email, "name": from_name},
        "to": [{"email_address": {"address": email}}],
        "subject": "Your Kadhai Shorts Login Code",
        "htmlbody": (
            '<div style="font-family: Arial, sans-serif; max-width: 480px;'
            ' margin: 0 auto; padding: 24px;">'
            '<h2 style="color: #CF2E4E; margin-bottom: 16px;">Kadhai Shorts</h2>'
            '<p style="font-size: 16px; color: #333;">Your verification code is:</p>'
            '<div style="background: #f5f5f5; padding: 16px; border-radius: 8px;'
            ' text-align: center; margin: 16px 0;">'
            '<span style="font-size: 32px; font-weight: bold; letter-spacing: 8px;'
            f' color: #CF2E4E;">{otp}</span>'
            "</div>"
            '<p style="font-size: 14px; color: #666;">'
            "This code expires in 5 minutes. Do not share it with anyone.</p>"
            "</div>"
        ),
    }

    # Token may already include the auth prefix (e.g. "Zoho-enczapikey ...")
    if api_token.startswith("Zoho-"):
        authorization = api_token
    else:
        authorization = f"Zoho-encrtoken {api_token}"

    headers = {
        "Authorization": authorization,
        "Content-Type": "application/json",
    }

    try:
        response = requests.post(
            ZEPTOMAIL_API_URL, json=payload, headers=headers, timeout=10
        )
        if response.status_code in (200, 201):
            logger.info(f"OTP email sent to {email}")
            return True
        else:
            logger.error(f"ZeptoMail error {response.status_code}: {response.text}")
            return False
    except requests.RequestException as e:
        logger.error(f"ZeptoMail request failed: {e}")
        return False
