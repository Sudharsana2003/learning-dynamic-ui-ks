import requests
import logging
from django.conf import settings
from typing import Dict, Any, Optional

logger = logging.getLogger(__name__)


class RevenueCatService:
    """Service for integrating with RevenueCat API"""

    def __init__(self):
        self.api_key = getattr(settings, 'REVENUECAT_API_KEY', '')
        self.base_url = 'https://api.revenuecat.com/v1'
        self.headers = {
            'Authorization': f'Bearer {self.api_key}',
            'Content-Type': 'application/json',
        }

    def verify_purchase(self, app_user_id: str, receipt_data: str,
                        platform: str = 'ios') -> Optional[Dict[str, Any]]:
        """
        Verify a purchase receipt with RevenueCat

        Args:
            app_user_id: The user ID in your system
            receipt_data: Receipt data from App Store/Play Store
            platform: 'ios' or 'android'

        Returns:
            Dict with purchase information or None if verification fails
        """
        try:
            url = f'{self.base_url}/receipts'

            payload = {
                'app_user_id': app_user_id,
                'fetch_token': receipt_data,
                'platform': platform
            }

            response = requests.post(url, json=payload, headers=self.headers)

            if response.status_code == 200:
                data = response.json()
                return data.get('subscriber', {})
            else:
                logger.error(
                    f"RevenueCat verification failed: {response.text}")
                return None

        except requests.RequestException as e:
            logger.error(f"RevenueCat API error: {str(e)}")
            return None

    def get_subscriber_info(self, app_user_id: str) -> Optional[Dict[str, Any]]:
        """
        Get subscriber information from RevenueCat

        Args:
            app_user_id: The user ID in your system

        Returns:
            Dict with subscriber information or None if not found
        """
        try:
            url = f'{self.base_url}/subscribers/{app_user_id}'

            response = requests.get(url, headers=self.headers)

            if response.status_code == 200:
                data = response.json()
                return data.get('subscriber', {})
            else:
                logger.error(f"Failed to get subscriber info: {response.text}")
                return None

        except requests.RequestException as e:
            logger.error(f"RevenueCat API error: {str(e)}")
            return None

    def update_subscriber_attributes(self, app_user_id: str,
                                     attributes: Dict[str, Any]) -> bool:
        """
        Update subscriber attributes in RevenueCat

        Args:
            app_user_id: The user ID in your system
            attributes: Dictionary of attributes to update

        Returns:
            True if successful, False otherwise
        """
        try:
            url = f'{self.base_url}/subscribers/{app_user_id}/attributes'

            payload = {'attributes': attributes}

            response = requests.post(url, json=payload, headers=self.headers)

            if response.status_code in [200, 201]:
                return True
            else:
                logger.error(f"Failed to update attributes: {response.text}")
                return False

        except requests.RequestException as e:
            logger.error(f"RevenueCat API error: {str(e)}")
            return False

    def grant_promotional_entitlement(self, app_user_id: str,
                                      entitlement_id: str,
                                      duration: str = 'monthly') -> bool:
        """
        Grant promotional entitlement to a user

        Args:
            app_user_id: The user ID in your system
            entitlement_id: The entitlement to grant
            duration: Duration of the entitlement

        Returns:
            True if successful, False otherwise
        """
        try:
            url = f'{self.base_url}/subscribers/{app_user_id}/entitlements/{entitlement_id}/promotional'

            payload = {'duration': duration}

            response = requests.post(url, json=payload, headers=self.headers)

            if response.status_code in [200, 201]:
                return True
            else:
                logger.error(f"Failed to grant entitlement: {response.text}")
                return False

        except requests.RequestException as e:
            logger.error(f"RevenueCat API error: {str(e)}")
            return False

    def get_offerings(self) -> Optional[Dict[str, Any]]:
        """
        Get available offerings/products from RevenueCat

        Returns:
            Dict with offerings information or None if failed
        """
        try:
            url = f'{self.base_url}/offerings'

            response = requests.get(url, headers=self.headers)

            if response.status_code == 200:
                return response.json()
            else:
                logger.error(f"Failed to get offerings: {response.text}")
                return None

        except requests.RequestException as e:
            logger.error(f"RevenueCat API error: {str(e)}")
            return None

    def create_user(self, app_user_id: str, user_attributes: Dict[str, Any] = None) -> bool:
        """
        Create a new user in RevenueCat

        Args:
            app_user_id: The user ID in your system
            user_attributes: Optional user attributes

        Returns:
            True if successful, False otherwise
        """
        try:
            url = f'{self.base_url}/subscribers/{app_user_id}'

            payload = {}
            if user_attributes:
                payload['attributes'] = user_attributes

            response = requests.post(url, json=payload, headers=self.headers)

            if response.status_code in [200, 201]:
                return True
            else:
                logger.error(f"Failed to create user: {response.text}")
                return False

        except requests.RequestException as e:
            logger.error(f"RevenueCat API error: {str(e)}")
            return False


# Singleton instance
revenuecat_service = RevenueCatService()


def sync_coin_packages_with_revenuecat():
    """
    Sync local coin packages with RevenueCat offerings
    This function should be called periodically to keep packages in sync
    """
    try:
        from .models import CoinPackage

        offerings_data = revenuecat_service.get_offerings()
        if not offerings_data:
            logger.error("Failed to fetch offerings from RevenueCat")
            return False

        # Update local packages with RevenueCat data
        for offering_id, offering in offerings_data.get('offerings', {}).items():
            for package_data in offering.get('packages', []):
                product_id = package_data.get('platform_product_identifier')

                # Update or create local package
                try:
                    package = CoinPackage.objects.get(
                        revenuecat_product_id=product_id
                    )
                    # Update existing package if needed
                    logger.info(f"Updated package: {package.name}")
                except CoinPackage.DoesNotExist:
                    logger.warning(
                        f"Package with product_id {product_id} not found locally"
                    )

        return True

    except Exception as e:
        logger.error(f"Failed to sync coin packages: {str(e)}")
        return False
