import base64

from django.conf import settings
import requests
from rest_framework_simplejwt.tokens import RefreshToken

MESSAGE_CENTRAL_BASE_URL = "https://cpaas.messagecentral.com"

def extract_message_central_error(response):
    """
    Extracts a clean error message from a Message Central response object.
    Tries common fields: 'message', 'error', 'detail'.
    Falls back to response.text or a generic message if needed.
    """
    try:
        data = response.json()
        if isinstance(data, str):
            return data
        return (
            data.get("message")
            or data.get("error")
            or data.get("detail")
            or "Failed to process request"
        )
    except Exception:
        # If not JSON, fallback to text or generic
        return response.text if response.text else "Failed to process request"

def generate_token(customer_id):
    password = getattr(settings, "MSG_CENTRAL_PASSWORD")
    base64_string = base64.b64encode(password.encode("utf-8")).decode("utf-8")
    url = f"{MESSAGE_CENTRAL_BASE_URL}/auth/v1/authentication/token?customerId={customer_id}&key={base64_string}&scope=NEW"
    headers = {
        "accept": "*/*",
    }
    response = requests.get(url, headers=headers)
    print(f"Generated token response: {response.status_code}, {response.text}")
    if response.status_code == 200:
        return response.json().get("token")
    else:
        return None


def get_otp_from_message_central(country_code, phone_number):
    customer_id = getattr(settings, "MSG_CENTRAL_CUSTOMER_ID")
    auth_token = generate_token(customer_id)
    url = f"{MESSAGE_CENTRAL_BASE_URL}/verification/v3/send"
    print(f"url: {url}")

    # Build the request parameters
    params = {
        "countryCode": country_code,
        "mobileNumber": phone_number,
        "flowType": "SMS",
        "otpLength": "6",
    }

    headers = {
        "authToken": auth_token,
    }
    # Make the POST request to send OTP
    response = requests.post(url, data=params, headers=headers)
    print(f"OTP request response: {response.status_code}, {response.text}")
    return response


def validate_otp_by_message_central(verification_id, otp_code):
    customer_id = getattr(settings, "MSG_CENTRAL_CUSTOMER_ID")
    auth_token = generate_token(customer_id)
    url = f"{MESSAGE_CENTRAL_BASE_URL}/verification/v3/validateOtp"

    # Build the request parameters
    params = {
        "verificationId": verification_id,
        "code": otp_code,
    }
    headers = {
        "authToken": auth_token,
    }
    # Make the GET request to validate OTP
    response = requests.get(url, params=params, headers=headers)
    return response


def get_tokens_for_user(user):
    refresh = RefreshToken.for_user(user)
    return {
        "refresh": str(refresh),
        "access": str(refresh.access_token),
    }
