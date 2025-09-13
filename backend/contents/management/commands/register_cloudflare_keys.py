"""
Django management command to register Cloudflare Stream signing keys.
Usage: python manage.py register_cloudflare_keys
"""

from django.core.management.base import BaseCommand
from django.conf import settings
from contents.stream_key_manager import StreamKeyManager
from cloudflare import Cloudflare


class Command(BaseCommand):
    help = 'Register a new signing key with Cloudflare Stream API'

    def add_arguments(self, parser):
        parser.add_argument(
            '--force',
            action='store_true',
            help='Force registration even if keys already exist',
        )
        parser.add_argument(
            '--use-existing',
            action='store_true',
            help='Use existing keys from environment if available',
        )

    def handle(self, *args, **options):
        self.stdout.write("🔑 Cloudflare Stream Signing Key Registration")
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

        # Check if keys already exist
        env_key_id = getattr(settings, 'CLOUDFLARE_SIGNING_KEY_ID', None)
        env_private_key = getattr(settings, 'CLOUDFLARE_SIGNING_PRIVATE_KEY', None)

        if env_key_id and env_private_key and not options['force']:
            self.stdout.write(
                self.style.WARNING(
                    "⚠️  Signing keys already exist in environment"
                )
            )
            self.stdout.write(f"Key ID: {env_key_id}")

            # Check if the key is registered with Cloudflare
            try:
                self.stdout.write(f"Checking key registration for key ID: {env_key_id}")

                # Get all keys and check if our key ID exists
                cf_client = Cloudflare(api_token=api_token)
                keys_response = cf_client.stream.keys.get(account_id=account_id)

                # Look for our key in the response
                key_found = False
                if hasattr(keys_response, 'result') and keys_response.result:
                    for key in keys_response.result:
                        if hasattr(key, 'id') and key.id == env_key_id:
                            key_found = True
                            break

                if key_found:
                    self.stdout.write(self.style.SUCCESS(
                        "✅ Your key IS registered with Cloudflare"))
                    self.stdout.write(f"Key ID: {env_key_id}")

                    # Test token creation
                    self.stdout.write("🧪 Testing JWT token creation...")
                    try:
                        from contents.stream_key_manager import create_signed_token
                        test_token = create_signed_token(
                            "test_video_123", expires_in=1800)
                        self.stdout.write(f"✅ Test token created: {test_token[:50]}...")
                        self.stdout.write("✅ Your setup is working correctly!")

                        # Test a real streaming URL
                        test_video_id = "2509db5b4ae75e28667fdf7094933604"
                        real_token = create_signed_token(test_video_id, expires_in=1800)
                        stream_url = f"https://videodelivery.net/{real_token}/manifest/video.m3u8"
                        self.stdout.write("")
                        self.stdout.write("🎬 Test streaming URL generated:")
                        self.stdout.write(f"   {stream_url[:100]}...")

                    except Exception as e:
                        self.stdout.write(
                            self.style.ERROR(f"❌ Token creation test failed: {e}")
                        )
                else:
                    self.stdout.write(self.style.ERROR(
                        "❌ Your key is NOT registered with Cloudflare"))
                    self.stdout.write(
                        "This is likely causing the 401 unauthorized error")
                    self.stdout.write(f"Expected key ID: {env_key_id}")
                    self.stdout.write("Available keys:")
                    if hasattr(keys_response, 'result') and keys_response.result:
                        for key in keys_response.result:
                            if hasattr(key, 'id'):
                                self.stdout.write(f"  - {key.id}")

            except Exception as key_error:
                self.stdout.write(self.style.ERROR(
                    f"❌ Error checking key registration: {key_error}"))
                self.stdout.write("")
                self.stdout.write("This might be due to:")
                self.stdout.write("1. Invalid API token")
                self.stdout.write("2. Incorrect account ID")
                self.stdout.write("3. API permission issues")

            self.stdout.write("")

        # Initialize key manager
        try:
            manager = StreamKeyManager()
            self.stdout.write("✅ StreamKeyManager initialized")

            # Generate or get keys
            if options['use_existing'] and env_key_id and env_private_key:
                self.stdout.write("📥 Using existing keys from environment")
                keys = {
                    'key_id': env_key_id,
                    'private_key': env_private_key,
                    'public_key': None
                }
            else:
                self.stdout.write("🔧 Generating new RSA key pair...")
                keypair = manager.generate_rsa_keypair()

                self.stdout.write("📤 Registering public key with Cloudflare...")
                key_id = manager.register_public_key_with_cloudflare(
                    keypair['public_key'])

                if not key_id:
                    self.stdout.write(
                        self.style.ERROR(
                            "❌ Failed to register public key with Cloudflare"
                        )
                    )
                    return

                keys = {
                    'key_id': key_id,
                    'private_key': keypair['private_key'],
                    'public_key': keypair['public_key']
                }

            # Test token creation
            self.stdout.write("🧪 Testing JWT token creation...")
            try:
                from contents.stream_key_manager import create_signed_token
                test_token = create_signed_token("test_video_123", expires_in=1800)
                self.stdout.write(f"✅ Test token created: {test_token[:50]}...")
            except Exception as e:
                self.stdout.write(
                    self.style.ERROR(f"❌ Token creation test failed: {e}")
                )
                return

            # Success output
            self.stdout.write("")
            self.stdout.write(self.style.SUCCESS("🎉 SUCCESS! Signing keys registered"))
            self.stdout.write("")
            self.stdout.write("📋 Configuration:")
            self.stdout.write(f"   Key ID: {keys['key_id']}")
            self.stdout.write("")

            if not env_key_id or not env_private_key:
                self.stdout.write("💾 To persist these keys, add to your .env file:")
                self.stdout.write(f"CLOUDFLARE_SIGNING_KEY_ID={keys['key_id']}")
                self.stdout.write("CLOUDFLARE_SIGNING_PRIVATE_KEY=\"" +
                                  keys['private_key'].replace('\n', '\\n') + "\"")
                self.stdout.write("")

            self.stdout.write("✨ Your Cloudflare Stream setup is now complete!")
            self.stdout.write(
                "You can now use self-signed JWT tokens for video streaming.")

        except Exception as e:
            self.stdout.write(
                self.style.ERROR(f"❌ Registration failed: {e}")
            )
            self.stdout.write("")
            self.stdout.write("🔍 Troubleshooting:")
            self.stdout.write(
                "1. Verify your Cloudflare API token has Stream permissions")
            self.stdout.write("2. Check that your account ID is correct")
            self.stdout.write("3. Ensure your internet connection is stable")
