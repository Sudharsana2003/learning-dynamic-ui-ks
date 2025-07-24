from rest_framework.decorators import api_view
from django.http import JsonResponse
from .models import CustomUser as User
from wrappers.auth_io import (
    get_otp_from_message_central,
    validate_otp_by_message_central,
)


@api_view(["POST"])
def send_otp_view(request):
    country_code = request.data.get("country_code")
    phone_number = request.data.get("phone_number")
    user_id = request.data.get(
        "user_id"
    )  # Temporary implementation - We can get current user once implemented google auth

    user = User.objects.get(id=user_id)
    user.phone_number = phone_number
    user.save()

    # Make the POST request to send OTP
    response = get_otp_from_message_central(country_code, phone_number)
    # Return the response from MessageCentral
    if response.status_code == 200:
        return JsonResponse(response.json())
    elif (
        # If the request already exists, return the response
        response.status_code == 400
        and response.json().get("message") == "REQUEST_ALREADY_EXISTS"
    ):
        return JsonResponse(response.json())
    else:
        return JsonResponse(
            {"status": "error", "message": response.text}, status=response.status_code
        )


@api_view(["POST"])
def verify_otp_view(request):
    verification_id = request.data.get("verificationId")
    otp_code = request.data.get("otp_code")
    phone_number = request.data.get("phoneNumber")
    
    try:
        user = User.objects.get(phone_number=phone_number) # Temporary implementation - Can get current user once implemented google auth
    except User.DoesNotExist:
        return JsonResponse(
            {"error": "User with this phone number does not exist."}, status=404
        )

    # Make the GET request to validate OTP
    response = validate_otp_by_message_central(verification_id, otp_code)

    try:
        response_data = response.json()
    except ValueError:
        return JsonResponse(
            {"error": "Invalid response from OTP provider."}, status=502
        )

    if response_data.get("responseCode") == 200:
        user.is_verified = True
        user.save()
        return JsonResponse(
            {
                "user": user.id,
                "verified": user.is_verified,
                "message": "OTP validated successfully.",
            }
        )
    elif response_data.get("responseCode") == 702:
        # wrong OTP Provided
        return JsonResponse(
            {
                "status": response_data.get("responseCode"),
                "message": response_data.get("message"),
            },
            status=400,
        )
    elif (
        response_data.get("responseCode") == 705
        or response_data.get("responseCode") == 505
    ):
        # OTP Expired or Invalid
        return JsonResponse(
            {
                "status": response_data.get("responseCode"),
                "message": response_data.get("message"),
            },
            status=400,
        )
    else:
        # Unable to verify OTP try after sometime
        return JsonResponse(
            {
                "status": response_data.get("responseCode"),
                "message": response_data.get("message"),
            },
            status=400,
        )


@api_view(["POST"])
def resend_otp_view(request):
    country_code = request.data.get("country_code")
    phone_number = request.data.get("phone_number")

    try:
        user = User.objects.get(phone_number=phone_number)
    except User.DoesNotExist:
        user = User.objects.create(
            phone_number=phone_number, username=phone_number
        )

    # Make the POST request to resend OTP
    response = get_otp_from_message_central(country_code, phone_number)

    if response.status_code == 200:
        user.phone_number = phone_number
        user.save() 
        return JsonResponse(response.json())
    else:
        return JsonResponse(
            {"status": "error", "message": response.text}, status=response.status_code
        )
