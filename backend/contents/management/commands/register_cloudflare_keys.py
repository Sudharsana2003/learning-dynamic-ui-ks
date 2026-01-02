"""
Django management command to manage Cloudflare Stream signing keys.
Usage: python manage.py register_cloudflare_keys
"""

import logging

from cloudflare import Cloudflare

from django.conf import settings
from django.core.management.base import BaseCommand

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Manage Cloudflare Stream signing keys"

    def add_arguments(self, parser):
        parser.add_argument(
            "--force",
            action="store_true",
            help="Force creation of new keys even if keys already exist",
        )
        parser.add_argument(
            "--list-keys",
            action="store_true",
            help="List all existing signing keys",
        )

    def handle(self, *args, **options):
        self.stdout.write("🔑 Cloudflare Stream Signing Key Manager")
        self.stdout.write("=" * 50)

        # Check if credentials are available
        account_id = getattr(settings, "CLOUDFLARE_ACCOUNT_ID", "")
        api_token = getattr(settings, "CLOUDFLARE_API_TOKEN", "")

        if not account_id or not api_token:
            self.stdout.write(
                self.style.ERROR(
                    "❌ CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be set in environment"
                )
            )
            self.stdout.write("Please add these to your .env file:")
            self.stdout.write("CLOUDFLARE_ACCOUNT_ID=your_account_id")
            self.stdout.write("CLOUDFLARE_API_TOKEN=your_api_token")
            return

        # Initialize Cloudflare client
        try:
            cf_client = Cloudflare(api_token=api_token)
            self.stdout.write("✅ Cloudflare client initialized")
        except Exception as e:
            self.stdout.write(
                self.style.ERROR(f"❌ Failed to initialize Cloudflare client: {e}")
            )
            return

        if options["list_keys"]:
            self._list_existing_keys(cf_client, account_id)
            return

        self._manage_signing_keys(cf_client, account_id, options)

    def _list_existing_keys(self, cf_client, account_id):
        """List all existing signing keys in Cloudflare."""
        try:
            self.stdout.write("📋 Listing all Cloudflare Stream signing keys...")

            # Get all keys from Cloudflare
            keys_response = cf_client.stream.keys.get(account_id=account_id)

            if hasattr(keys_response, "result") and keys_response.result:
                self.stdout.write(f"Found {len(keys_response.result)} signing key(s):")

                current_key_id = getattr(settings, "CLOUDFLARE_SIGNING_KEY_ID", None)

                for i, key in enumerate(keys_response.result, 1):
                    status = " 👈 (current)" if key.id == current_key_id else ""
                    created = getattr(key, "created_on", "unknown")
                    self.stdout.write(f"  {i}. Key ID: {key.id}{status}")
                    self.stdout.write(f"     Created: {created}")
                    self.stdout.write("")
            else:
                self.stdout.write("No signing keys found in your Cloudflare account.")

        except Exception as e:
            self.stdout.write(self.style.ERROR(f"❌ Error listing keys: {e}"))

    def _get_or_create_signing_keys(self, cf_client, account_id, force_create=False):
        """Get existing keys from Cloudflare or create new ones."""
        try:
            self.stdout.write("🔍 Checking for existing Cloudflare signing keys...")

            # Get existing keys from Cloudflare
            keys_response = cf_client.stream.keys.get(account_id=account_id)

            if (
                hasattr(keys_response, "result")
                and keys_response.result
                and not force_create
            ):
                # Use first existing key
                existing_key = keys_response.result[0]
                self.stdout.write(f"✅ Found existing key: {existing_key.id}")

                # Cloudflare provides both key ID and private key
                return {
                    "key_id": existing_key.id,
                    "private_key": existing_key.pem,
                    "success": True,
                    "was_existing": True,
                }
            else:
                # Create new key via Cloudflare API
                self.stdout.write("🔧 Creating new signing key with Cloudflare...")
                new_key_response = cf_client.stream.keys.create(
                    account_id=account_id, body={}  # Empty body for key creation
                )

                # The response is a Keys object with direct id and pem attributes
                if hasattr(new_key_response, "id") and hasattr(new_key_response, "pem"):
                    self.stdout.write(f"✅ Created new key: {new_key_response.id}")
                    return {
                        "key_id": new_key_response.id,
                        "private_key": new_key_response.pem,
                        "success": True,
                        "was_existing": False,
                    }
                else:
                    return {
                        "success": False,
                        "error": "Failed to create key - missing id or pem attributes",
                    }

        except Exception as e:
            return {"success": False, "error": str(e)}

    def _manage_signing_keys(self, cf_client, account_id, options):
        """Manage signing keys using Cloudflare's key generation."""
        # Check if keys already exist in environment
        env_key_id = getattr(settings, "CLOUDFLARE_SIGNING_KEY_ID", None)
        env_private_key = getattr(settings, "CLOUDFLARE_SIGNING_PRIVATE_KEY", None)

        if env_key_id and env_private_key and not options["force"]:
            self.stdout.write(
                self.style.WARNING("⚠️  Signing keys already exist in environment")
            )
            self.stdout.write(f"Key ID: {env_key_id}")

            # Verify the key is registered with Cloudflare
            self._verify_existing_key(cf_client, account_id, env_key_id)
            return

        # Get or create keys using Cloudflare's API
        result = self._get_or_create_signing_keys(
            cf_client, account_id, options["force"]
        )

        if not result["success"]:
            self.stdout.write(
                self.style.ERROR(f"❌ Failed to get/create keys: {result['error']}")
            )
            return

        # Test token creation
        self.stdout.write("🧪 Testing JWT token creation...")
        if self._test_token_creation(result["key_id"], result["private_key"]):
            self._show_success_output(result)
        else:
            self.stdout.write(self.style.ERROR("❌ Token creation test failed"))

    def _verify_existing_key(self, cf_client, account_id, env_key_id):
        """Verify that the environment key is registered with Cloudflare."""
        try:
            self.stdout.write(f"🔍 Verifying key registration for: {env_key_id}")

            # Get all keys and check if our key ID exists
            keys_response = cf_client.stream.keys.get(account_id=account_id)

            # Look for our key in the response
            key_found = False
            if hasattr(keys_response, "result") and keys_response.result:
                for key in keys_response.result:
                    if hasattr(key, "id") and key.id == env_key_id:
                        key_found = True
                        break

            if key_found:
                self.stdout.write(
                    self.style.SUCCESS("✅ Your key IS registered with Cloudflare")
                )

                # Test token creation with existing key
                self._test_token_creation_with_existing_key()
            else:
                self.stdout.write(
                    self.style.ERROR("❌ Your key is NOT registered with Cloudflare")
                )
                self.stdout.write("This is likely causing authentication errors")
                self.stdout.write(f"Expected key ID: {env_key_id}")
                self._show_available_keys(keys_response)

        except Exception as e:
            self.stdout.write(self.style.ERROR(f"❌ Error verifying key: {e}"))

    def _test_token_creation_with_existing_key(self):
        """Test token creation with the existing environment key."""
        try:
            from contents.stream_key_manager import create_signed_token

            test_token = create_signed_token("test_video_123", expires_in=1800)
            self.stdout.write(f"✅ Test token created: {test_token[:50]}...")
            self.stdout.write("✅ Your setup is working correctly!")

            # Generate test streaming URL
            test_video_id = "2509db5b4ae75e28667fdf7094933604"
            real_token = create_signed_token(test_video_id, expires_in=1800)
            stream_url = f"https://videodelivery.net/{real_token}/manifest/video.m3u8"
            self.stdout.write("")
            self.stdout.write("🎬 Test streaming URL generated:")
            self.stdout.write(f"   {stream_url}")

        except Exception as e:
            self.stdout.write(self.style.ERROR(f"❌ Token creation test failed: {e}"))

    def _show_available_keys(self, keys_response):
        """Show available keys in Cloudflare account."""
        self.stdout.write("Available keys in your account:")
        if hasattr(keys_response, "result") and keys_response.result:
            for key in keys_response.result:
                if hasattr(key, "id"):
                    self.stdout.write(f"  - {key.id}")
        else:
            self.stdout.write("  No keys found")

    def _test_token_creation(self, key_id, private_key):
        """Test JWT token creation with provided keys."""
        try:
            # Temporarily set environment variables for testing
            import os

            original_key_id = os.environ.get("CLOUDFLARE_SIGNING_KEY_ID")
            original_private_key = os.environ.get("CLOUDFLARE_SIGNING_PRIVATE_KEY")

            os.environ["CLOUDFLARE_SIGNING_KEY_ID"] = key_id
            os.environ["CLOUDFLARE_SIGNING_PRIVATE_KEY"] = private_key

            # Import and test after setting environment
            from contents.stream_key_manager import create_signed_token

            test_token = create_signed_token("test_video_123", expires_in=1800)

            # Restore original environment
            if original_key_id:
                os.environ["CLOUDFLARE_SIGNING_KEY_ID"] = original_key_id
            if original_private_key:
                os.environ["CLOUDFLARE_SIGNING_PRIVATE_KEY"] = original_private_key

            self.stdout.write(f"✅ Test token created: {test_token[:50]}...")
            return True

        except Exception as e:
            self.stdout.write(self.style.ERROR(f"❌ Token creation failed: {e}"))
            return False

    def _show_success_output(self, result):
        """Show success message and configuration details."""
        self.stdout.write("")
        self.stdout.write(self.style.SUCCESS("🎉 SUCCESS! Signing keys ready"))
        self.stdout.write("")
        self.stdout.write("📋 Configuration:")
        self.stdout.write(f"   Key ID: {result['key_id']}")
        self.stdout.write(
            f"   Source: {'Existing' if result.get('was_existing') else 'New'}"
        )
        self.stdout.write("")

        # Show environment configuration if needed
        env_key_id = getattr(settings, "CLOUDFLARE_SIGNING_KEY_ID", None)
        if not env_key_id or env_key_id != result["key_id"]:
            self.stdout.write("💾 To persist these keys, add to your .env file:")
            self.stdout.write(f"CLOUDFLARE_SIGNING_KEY_ID={result['key_id']}")
            self.stdout.write(
                'CLOUDFLARE_SIGNING_PRIVATE_KEY="'
                + result["private_key"].replace("\n", "\\n")
                + '"'
            )
            self.stdout.write("")

        self.stdout.write("✨ Your Cloudflare Stream setup is complete!")
        self.stdout.write(
            "You can now use signed JWT tokens for secure video streaming."
        )
