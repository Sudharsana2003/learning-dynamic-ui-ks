from django.core.management.base import BaseCommand

from support_tickets.models import IssueCategory


class Command(BaseCommand):
    help = "Populate initial issue categories"

    def handle(self, *args, **kwargs):
        """Create initial issue categories if they don't exist."""

        categories = [
            {"name": "Account Issue", "display_order": 1},
            {"name": "Payment Issue", "display_order": 2},
            {"name": "App Issue", "display_order": 3},
            {"name": "Content Issue", "display_order": 4},
            {"name": "Feature Request", "display_order": 5},
            {"name": "Other", "display_order": 6},
        ]

        created_count = 0
        existing_count = 0

        for category_data in categories:
            category, created = IssueCategory.objects.get_or_create(
                name=category_data["name"],
                defaults={"display_order": category_data["display_order"]},
            )

            if created:
                created_count += 1
                self.stdout.write(
                    self.style.SUCCESS(f"Created category: {category.name}")
                )
            else:
                existing_count += 1
                self.stdout.write(
                    self.style.WARNING(f"Category already exists: {category.name}")
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"\nSummary: {created_count} created, {existing_count} already existed"
            )
        )
