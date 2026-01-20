import logging
from typing import Optional, Tuple

import requests

from django.conf import settings

logger = logging.getLogger(__name__)


class CloudflareImagesClient:
    def __init__(self):
        self.account_id = getattr(settings, "CLOUDFLARE_ACCOUNT_ID", "")
        self.api_token = getattr(settings, "CLOUDFLARE_API_TOKEN", "")

        if not self.account_id or not self.api_token:
            raise ValueError(
                "CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be set in settings"
            )

    def upload_image(
        self, image_file, filename: str, metadata: Optional[dict] = None
    ) -> Tuple[bool, Optional[str], Optional[str]]:
        """
        Upload an image to Cloudflare Images.

        Args:
            image_file: File object or bytes to upload
            filename: Original filename for identification
            metadata: Optional metadata to attach to the image

        Returns:
            Tuple of (success: bool, image_url: Optional[str], error: Optional[str])
        """
        try:
            url = f"https://api.cloudflare.com/client/v4/accounts/{self.account_id}/images/v1"

            headers = {"Authorization": f"Bearer {self.api_token}"}

            files = {"file": (filename, image_file, "image/*")}

            data = {}
            if metadata:
                data["metadata"] = str(metadata)

            response = requests.post(
                url, headers=headers, files=files, data=data, timeout=30
            )

            if response.status_code == 200:
                result = response.json()
                if result.get("success"):
                    image_data = result.get("result", {})
                    image_url = (
                        image_data.get("variants", [])[0]
                        if image_data.get("variants")
                        else None
                    )

                    if not image_url:
                        image_id = image_data.get("id")
                        if image_id:
                            image_url = f"https://imagedelivery.net/{self.account_id}/{image_id}/public"

                    logger.info(
                        f"Successfully uploaded image to Cloudflare: {filename} -> {image_url}"
                    )
                    return True, image_url, None
                else:
                    error_msg = result.get("errors", [{}])[0].get(
                        "message", "Unknown error"
                    )
                    logger.error(f"Cloudflare Images API error: {error_msg}")
                    return False, None, error_msg
            else:
                error_msg = f"HTTP {response.status_code}: {response.text}"
                logger.error(f"Cloudflare Images upload failed: {error_msg}")
                return False, None, error_msg

        except requests.RequestException as e:
            error_msg = f"Network error uploading to Cloudflare: {str(e)}"
            logger.error(error_msg)
            return False, None, error_msg
        except Exception as e:
            error_msg = f"Unexpected error uploading to Cloudflare: {str(e)}"
            logger.error(error_msg)
            return False, None, error_msg


def upload_image_to_cloudflare(
    image_file, filename: str
) -> Tuple[bool, Optional[str], Optional[str]]:
    """
    Upload image to Cloudflare Images.

    Args:
        image_file: File object or bytes to upload
        filename: Original filename

    Returns:
        Tuple of (success: bool, image_url: Optional[str], error: Optional[str])
    """
    try:
        client = CloudflareImagesClient()
    except ValueError as e:
        error_msg = f"Cloudflare Images not configured: {e}"
        logger.error(error_msg)
        return False, None, error_msg

    if hasattr(image_file, "seek"):
        image_file.seek(0)

    return client.upload_image(image_file, filename)
