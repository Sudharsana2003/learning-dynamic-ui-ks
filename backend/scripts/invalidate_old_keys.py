#!/usr/bin/env python3
"""
Security script to invalidate old Cloudflare Stream signing keys.

This script helps maintain security by identifying and removing old, unused,
or potentially compromised signing keys from your Cloudflare account while
preserving your currently active key.

Security Benefits:
- Reduces attack surface by removing unused keys
- Prevents unauthorized access from old/leaked keys
- Maintains clean key inventory for security auditing
- Ensures only current, known keys are active

Usage:
    python scripts/invalidate_old_keys.py

The script will:
1. Verify your current active key is working
2. List all signing keys in your Cloudflare account
3. Identify keys that are safe to remove (all except your current key)
4. Prompt for confirmation before removing old keys
5. Preserve your active key while invalidating others
"""

import logging
import os
import sys

from cloudflare import Cloudflare

import django
from django.conf import settings

# Setup Django environment (adjusted for scripts/ directory)
backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.append(backend_dir)
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")
django.setup()


# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def invalidate_old_signing_keys():
    """
    Identify and invalidate old signing keys for security purposes.

    This function maintains security by removing unused keys that could
    pose a security risk if compromised while preserving your active key.
    """

    # Get Cloudflare credentials
    account_id = getattr(settings, "CLOUDFLARE_ACCOUNT_ID", "")
    api_token = getattr(settings, "CLOUDFLARE_API_TOKEN", "")

    if not account_id or not api_token:
        print("❌ Cloudflare credentials not found in settings")
        return

    print(f"Account ID: {account_id}")
    print("=" * 60)

    try:
        # Initialize Cloudflare client
        client = Cloudflare(api_token=api_token)

        # List all signing keys for security audit
        print("🔍 SECURITY AUDIT: LISTING ALL CLOUDFLARE STREAM SIGNING KEYS")
        print("=" * 60)

        try:
            # Use the Cloudflare SDK correctly
            keys_response = client.stream.keys.get(account_id=account_id)

            # Convert to list if it's a page object
            keys_list = []
            if hasattr(keys_response, "__iter__"):
                try:
                    keys_list = list(keys_response)
                except Exception as e:
                    logger.warning(f"Failed to iterate keys response: {e}")
                    # If iteration fails, try to access data directly
                    if hasattr(keys_response, "data"):
                        keys_list = keys_response.data
                    elif hasattr(keys_response, "result"):
                        keys_list = keys_response.result
                    else:
                        # Fall back to direct API call for security audit
                        import requests

                        headers = {
                            "Authorization": f"Bearer {api_token}",
                            "Content-Type": "application/json",
                        }
                        api_url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/stream/keys"
                        response = requests.get(api_url, headers=headers)

                        if response.status_code == 200:
                            data = response.json()
                            if data.get("success"):
                                keys_list = data.get("result", [])
                            else:
                                print(
                                    f"❌ API Error: {data.get('errors', 'Unknown error')}"
                                )
                                return
                        else:
                            print(
                                f"❌ HTTP Error {response.status_code}: {response.text}"
                            )
                            return

        except Exception as e:
            print(f"❌ Failed to audit keys: {e}")
            return

        if not keys_list:
            print("✅ No signing keys found - account is secure.")
            return

        print(f"🔍 Security Audit: Found {len(keys_list)} signing key(s)")
        keys_response = keys_list  # Use the list for the rest of the function

        # Display all keys with security assessment
        active_key_found = False
        for i, key in enumerate(keys_response, 1):
            # Handle both dict and object formats
            key_id = (
                key.get("id") if isinstance(key, dict) else getattr(key, "id", None)
            )
            key_created = (
                key.get("created")
                if isinstance(key, dict)
                else getattr(key, "created", "N/A")
            )
            key_jwk = (
                key.get("jwk") if isinstance(key, dict) else getattr(key, "jwk", "N/A")
            )

            print(f"\n🔑 Security Assessment - Key #{i}:")
            print(f"   ID: {key_id}")
            print(f"   Created: {key_created}")
            print(f"   JWK: {key_jwk}")

            # Check if this is your current active key
            current_key_id = getattr(settings, "CLOUDFLARE_SIGNING_KEY_ID", "")
            if key_id == current_key_id:
                print("   ✅ ACTIVE KEY (secure - will be preserved)")
                active_key_found = True
            else:
                print(
                    "   ⚠️  INACTIVE KEY (potential security risk - can be invalidated)"
                )

        print("\n" + "=" * 60)

        # Security validation
        your_key_id = getattr(settings, "CLOUDFLARE_SIGNING_KEY_ID", "")
        if not your_key_id:
            print(
                "🚨 SECURITY WARNING: No current key ID found in CLOUDFLARE_SIGNING_KEY_ID setting"
            )
            print(
                "Cannot determine which key to preserve - manual security review required."
            )
            return

        if not active_key_found:
            print(
                "🚨 SECURITY WARNING: Your configured key ID not found in Cloudflare account"
            )
            print("This could indicate a security issue - manual review recommended.")
            return

        print(f"🔐 Active Key ID: {your_key_id}")

        # Identify keys for security invalidation (all except yours)
        keys_to_invalidate = []
        for key in keys_response:
            key_id = (
                key.get("id") if isinstance(key, dict) else getattr(key, "id", None)
            )
            if key_id != your_key_id:
                keys_to_invalidate.append(key)

        if not keys_to_invalidate:
            print("✅ SECURITY STATUS: Optimal - only your active key exists!")
            print("✅ No security invalidation needed.")
            return

        print(
            f"\n🚨 SECURITY RISK: Found {len(keys_to_invalidate)} inactive key(s) that should be invalidated:"
        )
        for key in keys_to_invalidate:
            key_id = (
                key.get("id") if isinstance(key, dict) else getattr(key, "id", None)
            )
            print(f"   🗑️  {key_id} (unused key - security risk)")

        # Security confirmation
        print("\n⚠️  SECURITY ACTION REQUIRED:")
        print(
            f"   Invalidating {len(keys_to_invalidate)} unused key(s) will improve security"
        )
        print(f"   Your active key {your_key_id} will remain functional")
        response = (
            input("\n🔒 Proceed with security invalidation? (y/N): ").strip().lower()
        )

        if response == "y":
            print("\n🔒 SECURITY INVALIDATION IN PROGRESS...")
            invalidated_count = 0

            for key in keys_to_invalidate:
                key_id = (
                    key.get("id") if isinstance(key, dict) else getattr(key, "id", None)
                )
                try:
                    print(f"   🗑️  Invalidating security risk: {key_id}")

                    # Use direct API call for key invalidation
                    import requests

                    headers = {
                        "Authorization": f"Bearer {api_token}",
                        "Content-Type": "application/json",
                    }
                    delete_url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/stream/keys/{key_id}"
                    delete_response = requests.delete(delete_url, headers=headers)

                    if delete_response.status_code == 200:
                        delete_data = delete_response.json()
                        if delete_data.get("success"):
                            print(f"   ✅ Security risk invalidated: {key_id}")
                            invalidated_count += 1
                        else:
                            print(
                                f"   ❌ Failed to invalidate {key_id}: {delete_data.get('errors', 'Unknown error')}"
                            )
                    else:
                        print(
                            f"   ❌ Failed to invalidate {key_id}: HTTP {delete_response.status_code}"
                        )

                except Exception as e:
                    print(f"   ❌ Failed to invalidate {key_id}: {e}")

            print(
                f"\n🔒 SECURITY IMPROVEMENT: Successfully invalidated {invalidated_count} "
                f"out of {len(keys_to_invalidate)} risk keys!"
            )
            print(f"✅ Your active key {your_key_id} remains secure and functional.")
            print("🛡️  Security posture improved - attack surface reduced.")

        else:
            print("🚫 Security invalidation cancelled.")
            print("⚠️  Unused keys remain active - consider manual security review.")

    except Exception as e:
        print(f"❌ Security audit error: {e}")
        import traceback

        traceback.print_exc()


def verify_current_key_security():
    """
    Verify your current key is working and secure.

    This security check ensures your active signing key is properly
    configured and functional before proceeding with invalidation.
    """
    print("\n🔒 SECURITY CHECK: VERIFYING YOUR CURRENT KEY")
    print("=" * 50)

    try:
        from contents.stream_key_manager import StreamKeyManager

        key_manager = StreamKeyManager()
        is_valid, message = key_manager.validate_key_environment()

        if is_valid:
            print("✅ Key environment is secure and valid")

            # Try to get current keys
            keys = key_manager.get_or_create_signing_keys()
            if keys and "key_id" in keys:
                print(f"✅ Active Key ID: {keys['key_id']}")
                print("✅ Private key is securely configured")

                # Test token creation for security validation
                try:
                    from contents.cloudflare_utils import CloudflareStreamClient

                    client = CloudflareStreamClient()
                    token = client.create_signed_token(
                        video_id="security_test", expires_in=300
                    )
                    if token:
                        print("✅ Security test: Token creation successful")
                        print("🔒 Your key is secure and functional")
                    else:
                        print("❌ Security test: Token creation failed")
                except Exception as e:
                    print(f"❌ Security test failed: {e}")
            else:
                print("❌ Keys not properly configured - security risk")
        else:
            print(f"❌ Key environment security issue: {message}")

    except Exception as e:
        print(f"❌ Security verification failed: {e}")


if __name__ == "__main__":
    print("🔒 CLOUDFLARE STREAM SECURITY KEY INVALIDATION TOOL")
    print("=" * 70)
    print("This tool helps maintain security by invalidating old, unused signing keys")
    print("while preserving your active key for continued operation.")
    print("=" * 70)

    # First perform security check on current key
    verify_current_key_security()

    print("\n")

    # Then perform security invalidation of old keys
    invalidate_old_signing_keys()
