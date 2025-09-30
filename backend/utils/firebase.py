import os
import json
import base64
import firebase_admin
from firebase_admin import credentials
from django.conf import settings
import logging
from google.oauth2.service_account import Credentials

logger = logging.getLogger(__name__)

# Global variable to track initialization status
_firebase_initialized = False
_firebase_app = None


def _normalize_private_key(service_account_info: dict):
    """
    Ensure private_key is usable by firebase_admin.
    Converts any literal '\\n' sequences to actual newlines if needed.
    """
    pk = service_account_info.get("private_key")
    if not pk:
        return
    # Case 1: already contains real newlines -> leave
    # Case 2: escaped literal \n sequences -> convert
    if "\\n" in pk and "\n" not in pk.strip().split():
        service_account_info["private_key"] = pk.replace("\\n", "\n")


def initialize_firebase():
    """
    Initialize Firebase Admin SDK with service account credentials.

    Uses GOOGLE_SERVICE_ACCOUNT_CREDENTIALS_JSON environment variable.
    Ensures initialization happens only once and reuses existing app if present.
    """
    global _firebase_initialized, _firebase_app

    if _firebase_initialized and _firebase_app:
        logger.debug("Firebase Admin SDK already initialized")
        return _firebase_app

    try:
        # Get service account info
        json_str = settings.GOOGLE_SERVICE_ACCOUNT_CREDENTIALS_JSON
        if not json_str:
            raise ValueError("GOOGLE_SERVICE_ACCOUNT_CREDENTIALS_JSON not set")
        service_account_info = json.loads(json_str)

        logger.info("Using Firebase service account from environment variable")

        # Normalize private key formatting
        _normalize_private_key(service_account_info)

        project_id = service_account_info.get("project_id")
        if not project_id:
            raise ValueError("project_id missing in service account credentials")

        cred = credentials.Certificate(service_account_info)

        if not firebase_admin._apps:
            _firebase_app = firebase_admin.initialize_app(
                cred,
                {"projectId": project_id},
                name="[DEFAULT]",
            )
            _firebase_initialized = True
            logger.info(
                f"✅ Firebase Admin SDK initialized successfully (Project: {project_id})"
            )
        else:
            _firebase_app = firebase_admin.get_app()
            _firebase_initialized = True
            logger.debug("Reusing existing Firebase app instance")

        return _firebase_app

    except Exception as e:
        logger.error(f"❌ Firebase initialization failed: {e}")
        raise


def get_firebase_app():
    """
    Get the initialized Firebase app instance.
    Raises RuntimeError if not initialized.
    """
    global _firebase_app
    if not _firebase_initialized or not _firebase_app:
        raise RuntimeError(
            "Firebase Admin SDK not initialized. Call initialize_firebase() first."
        )
    return _firebase_app


def is_firebase_initialized():
    """Return True if Firebase is initialized."""
    return _firebase_initialized and _firebase_app is not None


def reinitialize_firebase():
    """
    Force re-initialization of Firebase Admin SDK.
    Deletes existing app (if any) and re-initializes.
    """
    global _firebase_initialized, _firebase_app
    try:
        if _firebase_app:
            firebase_admin.delete_app(_firebase_app)
            logger.info("Previous Firebase app deleted before re-init")
        _firebase_initialized = False
        _firebase_app = None
        return initialize_firebase()
    except Exception as e:
        logger.error(f"Failed to reinitialize Firebase: {e}")
        raise

