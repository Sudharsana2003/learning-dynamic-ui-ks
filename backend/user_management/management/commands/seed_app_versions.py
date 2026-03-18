from django.core.management.base import BaseCommand

from user_management.models import AppVersionConfig


class Command(BaseCommand):
    help = "Seed initial app version configurations for Android and iOS"

    def handle(self, *args, **options):
        platforms = [
            {
                "platform": "android",
                "latest_version": "0.0.0",
                "min_dismissable_version": "0.0.0",
                "min_force_update_version": "0.0.0",
                "is_active": True,
            },
            {
                "platform": "ios",
                "latest_version": "0.0.0",
                "min_dismissable_version": "0.0.0",
                "min_force_update_version": "0.0.0",
                "is_active": True,
            },
        ]

        for data in platforms:
            config, created = AppVersionConfig.objects.get_or_create(
                platform=data["platform"],
                defaults={
                    "latest_version": data["latest_version"],
                    "min_dismissable_version": data["min_dismissable_version"],
                    "min_force_update_version": data["min_force_update_version"],
                    "is_active": data["is_active"],
                },
            )
            platform_label = config.get_platform_display()
            if created:
                self.stdout.write(
                    self.style.SUCCESS(f"Created {platform_label} version config")
                )
            else:
                self.stdout.write(
                    f"{platform_label} version config already exists — skipped"
                )
