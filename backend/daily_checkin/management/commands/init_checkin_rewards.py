"""
Management command to initialize default check-in rewards.

Usage:
    python manage.py init_checkin_rewards
"""

from django.core.management.base import BaseCommand

from daily_checkin.services import DailyCheckInService


class Command(BaseCommand):
    help = "Initialize default check-in reward configuration"

    def handle(self, *args, **options):
        self.stdout.write("Initializing default check-in rewards...")

        try:
            DailyCheckInService.initialize_default_rewards()

            self.stdout.write(
                self.style.SUCCESS("✓ Successfully initialized check-in rewards")
            )
            self.stdout.write("\nReward schedule:")
            self.stdout.write("  Day 1: 10 coins")
            self.stdout.write("  Day 2: 10 coins")
            self.stdout.write("  Day 3: 30 coins")
            self.stdout.write("  Day 4: 20 coins")
            self.stdout.write("  Day 5: 25 coins")
            self.stdout.write("  Day 6: 30 coins")
            self.stdout.write("  Day 7: 50 coins")

        except Exception as e:
            self.stdout.write(self.style.ERROR(f"✗ Failed to initialize rewards: {e}"))
