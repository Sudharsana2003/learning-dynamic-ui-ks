"""
Management command to clean up invalid unlock records.

Usage:
    python manage.py cleanup_invalid_unlocks --dry-run  # Preview what will be deleted
    python manage.py cleanup_invalid_unlocks             # Actually delete invalid unlocks
"""

from django.core.management.base import BaseCommand

from user_progress.services import EpisodeUnlockService


class Command(BaseCommand):
    help = "Clean up invalid unlock records (e.g., free unlocks on now-paid episodes)"

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Preview what will be deleted without actually deleting",
        )

    def handle(self, **options):
        dry_run = options["dry_run"]

        if dry_run:
            self.stdout.write(
                self.style.WARNING("DRY RUN MODE - No changes will be made")
            )

        # Get all invalid unlocks
        invalid_unlocks = EpisodeUnlockService.get_invalid_unlocks()

        if not invalid_unlocks:
            self.stdout.write(self.style.SUCCESS("No invalid unlocks found!"))
            return

        # Display details
        self.stdout.write(
            self.style.WARNING(f"Found {len(invalid_unlocks)} invalid unlock(s):")
        )

        for unlock in invalid_unlocks:
            self.stdout.write(f"  - User: {unlock.user.username} ({unlock.user.email})")
            self.stdout.write(f"    Episode: {unlock.episode.title}")
            self.stdout.write(f"    Unlock method: {unlock.unlock_method}")
            self.stdout.write(f"    Coins spent: {unlock.coins_spent}")
            self.stdout.write(f"    Current episode cost: {unlock.episode.coin_cost}")
            self.stdout.write(
                f"    Unlocked at: {unlock.unlocked_at.strftime('%Y-%m-%d %H:%M:%S')}"
            )
            self.stdout.write("")

        if dry_run:
            self.stdout.write(
                self.style.WARNING(
                    "Run without --dry-run to actually delete these records"
                )
            )
        else:
            # Confirm deletion
            self.stdout.write(
                self.style.WARNING("This will DELETE the above unlock records.")
            )
            confirm = input("Are you sure? Type 'yes' to continue: ")

            if confirm.lower() == "yes":
                result = EpisodeUnlockService.cleanup_invalid_unlocks(dry_run=False)
                self.stdout.write(
                    self.style.SUCCESS(
                        f"Successfully deleted {result['deleted']} invalid unlock(s)"
                    )
                )
            else:
                self.stdout.write(self.style.WARNING("Cancelled - no changes made"))
