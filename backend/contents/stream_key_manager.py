"""
Cloudflare Stream signing key manager for Option 2 (self-signed tokens).
Handles RSA key generation, registration with Cloudflare, and JWT token creation.

This implementation provides:
- Automatic key generation and caching
- Environment-aware configuration
- Robust error handling and logging
- Production-ready key management
"""

import os
import time
import jwt
from typing import Dict, Optional, Tuple
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.backends import default_backend
from django.conf import settings
from django.core.cache import cache
from cloudflare import Cloudflare
from core.cloudflare_settings import get_cloudflare_config, CloudflareResponse
import logging

logger = logging.getLogger(__name__)


class StreamKeyManager:
    """
    Manages RSA signing keys for Cloudflare Stream self-signed tokens.

    This implements Option 2 from Cloudflare's documentation for creating
    signed tokens without API calls, improving performance and reducing latency.
    """

    def __init__(self):
        """
        Initialize the StreamKeyManager with configuration and Cloudflare client.

        Loads settings from both Django settings and centralized configuration.
        """
        self.cache_prefix = "cloudflare_stream_keys"
        self.key_cache_timeout = 3600 * 24  # 24 hours
        self.config = get_cloudflare_config()

        # Initialize Cloudflare client for key registration
        self.account_id = getattr(settings, "CLOUDFLARE_ACCOUNT_ID", "")
        self.api_token = getattr(settings, "CLOUDFLARE_API_TOKEN", "")

        if self.account_id and self.api_token:
            self.cloudflare_client = Cloudflare(api_token=self.api_token)
            logger.info("StreamKeyManager initialized with Cloudflare client")
        else:
            self.cloudflare_client = None
            logger.warning(
                "Cloudflare credentials not found. Key registration will be skipped.")

    def validate_key_environment(self) -> Tuple[bool, str]:
        """
        Validate the current environment for key management.

        Returns:
            Tuple of (is_valid, message)
        """
        if not self.account_id or not self.api_token:
            return False, "Cloudflare credentials not configured"

        if not self.cloudflare_client:
            return False, "Cloudflare client not initialized"

        return True, "Environment is valid for key management"

    def generate_rsa_keypair(self) -> Dict[str, str]:
        """
        Generate a new RSA key pair for JWT signing.

        Returns:
            Dict containing 'private_key' (PEM format) and 'public_key' (PEM format)
        """
        # Generate private key
        private_key = rsa.generate_private_key(
            public_exponent=65537,
            key_size=2048,
            backend=default_backend()
        )

        # Get public key
        public_key = private_key.public_key()

        # Serialize to PEM format
        private_pem = private_key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption()
        ).decode('utf-8')

        public_pem = public_key.public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo
        ).decode('utf-8')

        return {
            'private_key': private_pem,
            'public_key': public_pem
        }

    def register_public_key_with_cloudflare(self, public_key_pem: str) -> Optional[str]:
        """
        Register a public key with Cloudflare Stream API and get the key ID.

        Args:
            public_key_pem: Public key in PEM format

        Returns:
            str: The key ID from Cloudflare, or None if registration failed
        """
        is_valid, message = self.validate_key_environment()
        if not is_valid:
            logger.error(f"Cannot register public key: {message}")
            return None

        try:
            logger.info("Registering public key with Cloudflare Stream API")

            # Create signing key with Cloudflare Stream API
            # The body should contain the PEM-formatted public key
            result = self.cloudflare_client.stream.keys.create(
                account_id=self.account_id,
                body=public_key_pem
            )

            key_id = result.id
            logger.info(
                f"Successfully registered public key with Cloudflare. Key ID: {key_id}")

            # Log key registration for audit purposes
            logger.info(
                f"Key registration details - Account: {self.account_id[:8]}..., Key ID: {key_id}")

            return key_id

        except Exception as e:
            logger.error(f"Failed to register public key with Cloudflare: {e}")
            # Log more details about the error for debugging
            logger.debug(f"Public key format (first 100 chars): {public_key_pem[:100]}")
            logger.debug(
                f"Account ID: {self.account_id[:8]}... (truncated for security)")
            return None

    def get_or_create_signing_keys(self) -> Dict[str, str]:
        """
        Get existing signing keys from cache/storage or create new ones.

        Returns:
            Dict containing 'key_id', 'private_key', and 'public_key'
        """
        # Try to get from cache first
        cached_keys = cache.get(f"{self.cache_prefix}_signing_keys")
        if cached_keys:
            return cached_keys

        # Try to get from environment variables (for production)
        env_key_id = getattr(settings, 'CLOUDFLARE_SIGNING_KEY_ID', None)
        env_private_key = getattr(settings, 'CLOUDFLARE_SIGNING_PRIVATE_KEY', None)

        if env_key_id and env_private_key:

            # The private key from Cloudflare is base64-encoded, decode it
            try:
                import base64
                # Check if it's base64 encoded (doesn't start with -----BEGIN)
                if not env_private_key.strip().startswith('-----BEGIN'):
                    decoded_key = base64.b64decode(env_private_key).decode('utf-8')
                    env_private_key = decoded_key
                    logger.info("Decoded base64-encoded private key from environment")
            except Exception as decode_error:
                logger.warning(
                    f"Could not decode private key as base64: {decode_error}")
                # Continue with original key - might already be in PEM format

            keys = {
                'key_id': env_key_id,
                'private_key': env_private_key,
                'public_key': None  # Not needed for signing
            }
            # Cache the keys
            cache.set(f"{self.cache_prefix}_signing_keys", keys, self.key_cache_timeout)
            logger.info(f"Loaded signing keys from environment. Key ID: {env_key_id}")
            return keys

        # Generate new keys and register with Cloudflare if possible
        logger.info("No signing keys found in environment. Generating new keys...")
        keypair = self.generate_rsa_keypair()

        # Try to register the public key with Cloudflare Stream API
        key_id = self.register_public_key_with_cloudflare(keypair['public_key'])

        if not key_id:
            # Generate development key ID for local testing when Cloudflare registration fails
            key_id = "dev_key_" + str(int(time.time()))
            logger.warning(f"Using development key ID: {key_id}")
            logger.warning(
                "For production, ensure CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are set")
        else:
            logger.info(f"Registered new signing key with Cloudflare. Key ID: {key_id}")

        keys = {
            'key_id': key_id,
            'private_key': keypair['private_key'],
            'public_key': keypair['public_key']
        }

        # Cache the keys
        cache.set(f"{self.cache_prefix}_signing_keys", keys, self.key_cache_timeout)

        # Log setup instructions for production
        if not self.cloudflare_client:
            logger.info("For production setup:")
            logger.info("1. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN")
            logger.info("2. Or manually register public key and set:")
            logger.info("   CLOUDFLARE_SIGNING_KEY_ID=<key_id_from_cloudflare>")
            logger.info("   CLOUDFLARE_SIGNING_PRIVATE_KEY=<your_private_key>")

        return keys

    def create_signed_jwt_token(
        self,
        video_id: str,
        expires_in: int = 1800,
        downloadable: bool = False,
        access_rules: Optional[list] = None,
        **kwargs
    ) -> str:
        """
        Create a JWT token signed with our private key for Cloudflare Stream.

        Based on Cloudflare Stream documentation:
        https://developers.cloudflare.com/stream/viewing-videos/securing-your-stream/

        Args:
            video_id: The Cloudflare video identifier
            expires_in: Token validity duration in seconds (default: 30 minutes)
            downloadable: Whether the token allows video downloads
            access_rules: Optional list of access rules for geographic/IP restrictions
            **kwargs: Additional JWT claims

        Returns:
            str: The signed JWT token
        """
        try:
            keys = self.get_or_create_signing_keys()
            current_time = int(time.time())

            # Cloudflare Stream JWT payload format (minimal required fields)
            payload = {
                "sub": video_id,  # Subject (video ID) - required
                "kid": keys['key_id'],  # Key ID - required
                "exp": current_time + expires_in,  # Expiration time - required
            }

            # Add optional Cloudflare-specific claims
            if downloadable:
                payload["downloadable"] = downloadable

            if access_rules:
                payload["accessRules"] = access_rules

            # Add any additional claims
            payload.update(kwargs)

            # Create JWT token with proper headers
            token = jwt.encode(
                payload=payload,
                key=keys['private_key'],
                algorithm='RS256',
                headers={
                    'kid': keys['key_id'],
                    'alg': 'RS256'
                }
            )
            
            logger.info(
                f"Created JWT token for video {video_id}, expires in {expires_in}s")
            logger.debug(f"JWT payload: {payload}")
            
            return token
        except Exception as e:
            logger.error(f"Failed to create JWT token: {e}")
            raise Exception(f"Failed to create signed token: {str(e)}")


# Global instance
_key_manager = None


def get_key_manager() -> StreamKeyManager:
    """Get the global key manager instance."""
    global _key_manager
    if _key_manager is None:
        _key_manager = StreamKeyManager()
    return _key_manager


def get_signing_keys() -> Dict[str, str]:
    """
    Get signing keys for backward compatibility.

    Returns:
        Dict containing 'key_id', 'private_key', and 'jwk'
    """
    manager = get_key_manager()
    keys = manager.get_or_create_signing_keys()

    return {
        'key_id': keys['key_id'],
        'private_key': keys['private_key'],
        'jwk': keys.get('public_key', '')  # For backward compatibility
    }


def create_signed_token_optimized(video_id: str, expires_in: int = 1800, **kwargs) -> str:
    """
    Creates signed JWT token using environment keys for optimal performance.
    
    Fetches keys directly from environment and creates signed JWT token.
    Falls back to StreamKeyManager if environment keys unavailable.
    
    Args:
        video_id: Cloudflare video identifier for episode streaming
        expires_in: Token validity duration in seconds (default: 30 minutes)
        **kwargs: Additional parameters for token creation
        
    Returns:
        Signed JWT token string for secure video streaming access
    """
    import base64
    
    try:
        # Try to get keys directly from environment
        key_id = getattr(settings, 'CLOUDFLARE_SIGNING_KEY_ID', None)
        private_key_raw = getattr(settings, 'CLOUDFLARE_SIGNING_PRIVATE_KEY', None)
        
        if key_id and private_key_raw:
            # Handle base64-encoded private key
            private_key = private_key_raw
            if not private_key_raw.strip().startswith('-----BEGIN'):
                private_key = base64.b64decode(private_key_raw).decode('utf-8')
            
            # Build JWT payload
            current_time = int(time.time())
            payload = {
                "sub": video_id,
                "kid": key_id,
                "exp": current_time + expires_in,
                "downloadable": kwargs.get('downloadable', False),
            }
            
            if 'access_rules' in kwargs:
                payload["accessRules"] = kwargs['access_rules']
            
            for key, value in kwargs.items():
                if key not in ['downloadable', 'access_rules']:
                    payload[key] = value
            
            # Sign JWT token
            token = jwt.encode(
                payload=payload,
                key=private_key,
                algorithm='RS256',
                headers={'kid': key_id, 'alg': 'RS256'}
            )
            
            return token
        else:
            # Environment keys not available, use StreamKeyManager
            raise ValueError("Environment keys not configured")
            
    except Exception:
        # Fallback to StreamKeyManager
        manager = get_key_manager()
        return manager.create_signed_jwt_token(video_id, expires_in=expires_in, **kwargs)


def create_signed_token(video_id: str, expires_in: int = 1800, **kwargs) -> str:
    """
    Create a signed JWT token for video streaming with performance optimization.

    Args:
        video_id: The Cloudflare video identifier
        expires_in: Token validity duration in seconds (default: 30 minutes)
        **kwargs: Additional parameters for token creation (downloadable, access_rules, etc.)

    Returns:
        str: The signed JWT token
    """
    # Try optimized path first (uses environment keys directly)
    return create_signed_token_optimized(video_id, expires_in, **kwargs)