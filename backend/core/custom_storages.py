import logging
import os
from datetime import datetime, timedelta

from azure.storage.blob import BlobSasPermissions, generate_blob_sas
from storages.backends.azure_storage import AzureStorage

logger = logging.getLogger(__name__)


class MediaStorage(AzureStorage):
    account_name = os.environ.get("AZURE_STORAGE_ACCOUNT_NAME")
    account_key = os.environ.get("AZURE_STORAGE_ACCOUNT_KEY")
    azure_container = os.environ.get("AZURE_STORAGE_CONTAINER", "kadhaishortsmedia")
    location = "userFiles"
    file_overwrite = False

    # Generate secure signed URLs with 1-hour expiry for all media access
    querystring_auth = True
    expiration_secs = 3600

    def url(self, name, expire=None, parameters=None):
        """Generate time-limited signed URL for secure media file access

        Creates Azure Storage SAS tokens with read-only permissions that expire
        after the specified time period, ensuring secure access to media files.
        """
        try:
            if expire is None:
                expire = 3600  # Default 1 hour expiry

            # Create SAS token with read-only permissions
            expiry_time = datetime.utcnow() + timedelta(seconds=expire)

            sas_token = generate_blob_sas(
                account_name=self.account_name,
                container_name=self.azure_container,
                blob_name=self._normalize_name(name),
                account_key=self.account_key,
                permission=BlobSasPermissions(read=True),
                expiry=expiry_time,
            )

            # Construct complete signed URL with SAS token
            base_url = f"https://{self.account_name}.blob.core.windows.net"
            blob_path = f"{self.azure_container}/{self._normalize_name(name)}"
            return f"{base_url}/{blob_path}?{sas_token}"

        except Exception as e:
            logger.error(f"Failed to generate signed URL for {name}: {e}")
            # Fallback to standard URL generation if SAS creation fails
            return super().url(name)


class StaticStorage(AzureStorage):
    account_name = os.environ.get(
        "AZURE_STATIC_STORAGE_ACCOUNT_NAME",
        os.environ.get("AZURE_STORAGE_ACCOUNT_NAME"),
    )
    account_key = os.environ.get(
        "AZURE_STATIC_STORAGE_ACCOUNT_KEY", os.environ.get("AZURE_STORAGE_ACCOUNT_KEY")
    )
    azure_container = os.environ.get(
        "AZURE_STATIC_STORAGE_CONTAINER", "kadhaishortsstatic"
    )
    file_overwrite = True  # Static files can be overwritten
