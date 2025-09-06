import os
import logging

from storages.backends.azure_storage import AzureStorage

logger = logging.getLogger(__name__)


class MediaStorage(AzureStorage):
    account_name = os.environ.get("AZURE_STORAGE_ACCOUNT_NAME")
    account_key = os.environ.get("AZURE_STORAGE_ACCOUNT_KEY")
    azure_container = os.environ.get("AZURE_STORAGE_CONTAINER", "kadhaishortsmedia")
    location = "userFiles"
    file_overwrite = False


class StaticStorage(AzureStorage):
    account_name = os.environ.get("AZURE_STATIC_STORAGE_ACCOUNT_NAME", 
                                  os.environ.get("AZURE_STORAGE_ACCOUNT_NAME"))
    account_key = os.environ.get("AZURE_STATIC_STORAGE_ACCOUNT_KEY",
                                 os.environ.get("AZURE_STORAGE_ACCOUNT_KEY"))
    azure_container = os.environ.get("AZURE_STATIC_STORAGE_CONTAINER", "kadhaishortsstatic")
    file_overwrite = True  # Static files can be overwritten