from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Seed the OTPSettings singleton with the default provider (message_central)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--provider",
            choices=["message_central", "twilio_verify"],
            default="message_central",
            help="OTP provider to set (default: message_central)",
        )

    def handle(self, *args, **options):
        from otp.models import OTPSettings

        provider = options["provider"]
        obj, created = OTPSettings.objects.get_or_create(
            pk=1, defaults={"provider": provider}
        )

        if created:
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created OTP Settings with provider: {obj.get_provider_display()}"
                )
            )
        else:
            self.stdout.write(
                self.style.WARNING(
                    f"OTP Settings already exists. Current provider: {obj.get_provider_display()}"
                )
            )
