"""
Management command to initialize default reward tasks.

Creates the reward tasks shown in the "Earn Rewards" screen.
Safe to run multiple times (idempotent - updates existing tasks).
"""

from django.core.management.base import BaseCommand

from rewards.models import RewardTask


class Command(BaseCommand):
    help = "Initialize default reward tasks for Earn Rewards feature"

    def handle(self, *args, **options):
        """Create or update default reward tasks."""

        default_tasks = [
            {
                "task_type": "enable_notifications",
                "title": "Turn On Notifications",
                "coin_reward": 20,
                "frequency": "once",
                "external_url": "",
            },
            {
                "task_type": "follow_youtube",
                "title": "Follow Us On YouTube",
                "coin_reward": 50,
                "frequency": "once",
                "external_url": "https://youtube.com/@kadhaishorts",
            },
            {
                "task_type": "follow_instagram",
                "title": "Follow Us On Instagram",
                "coin_reward": 10,
                "frequency": "once",
                "external_url": "https://instagram.com/kadhaishorts",
            },
            {
                "task_type": "follow_facebook",
                "title": "Follow Us On Facebook",
                "coin_reward": 10,
                "frequency": "once",
                "external_url": "https://facebook.com/kadhaishorts",
            },
            {
                "task_type": "follow_twitter",
                "title": "Follow Us On Twitter",
                "coin_reward": 10,
                "frequency": "once",
                "external_url": "https://twitter.com/kadhaishorts",
            },
        ]

        created_count = 0
        updated_count = 0

        for task_data in default_tasks:
            task, created = RewardTask.objects.update_or_create(
                task_type=task_data["task_type"],
                defaults={
                    "title": task_data["title"],
                    "coin_reward": task_data["coin_reward"],
                    "frequency": task_data["frequency"],
                    "external_url": task_data["external_url"],
                    "is_active": True,
                },
            )

            if created:
                created_count += 1
                self.stdout.write(self.style.SUCCESS(f"✓ Created: {task.title}"))
            else:
                updated_count += 1
                self.stdout.write(self.style.WARNING(f"↻ Updated: {task.title}"))

        self.stdout.write(
            self.style.SUCCESS(
                f"\n✓ Initialization complete: "
                f"{created_count} created, {updated_count} updated"
            )
        )
