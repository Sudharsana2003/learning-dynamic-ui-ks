"""
Management command to populate subscription plans for Kadhai Shorts.

Usage:
    python manage.py populate_subscription_plans
    python manage.py populate_subscription_plans --clear  # Clear existing plans first
"""

from decimal import Decimal

from django.core.management.base import BaseCommand

from payment_integration.models import SubscriptionPlan


class Command(BaseCommand):
    help = "Populate subscription plans for Kadhai Shorts membership"

    def add_arguments(self, parser):
        parser.add_argument(
            "--clear",
            action="store_true",
            help="Clear existing subscription plans before creating new ones",
        )

    def handle(self, *args, **options):  # noqa: ARG002
        if options["clear"]:
            self.stdout.write("Clearing existing subscription plans...")
            deleted_count, _ = SubscriptionPlan.objects.all().delete()
            self.stdout.write(
                self.style.WARNING(f"Deleted {deleted_count} existing plans")
            )

        # Define subscription plans matching frontend design
        plans = [
            {
                "name": "Weekly Subscription",
                "description": "Unlock all series for 7 days",
                "price": Decimal("100.00"),
                "currency": "INR",
                "billing_period": "weekly",
                "monthly_coin_grant": 0,
                "ad_free": True,
                "early_access": False,
                "exclusive_content": True,
                "revenuecat_entitlement_id": "premium_access",
                "revenuecat_product_id": "kadhai_weekly_subscription",
                "is_active": True,
                "display_order": 1,
            },
            {
                "name": "Monthly Subscription",
                "description": "Unlock all series for 30 days",
                "price": Decimal("250.00"),
                "currency": "INR",
                "billing_period": "monthly",
                "monthly_coin_grant": 0,
                "ad_free": True,
                "early_access": True,
                "exclusive_content": True,
                "revenuecat_entitlement_id": "premium_access",
                "revenuecat_product_id": "kadhai_monthly_subscription",
                "is_active": True,
                "display_order": 2,
            },
            {
                "name": "Annual Subscription",
                "description": "Unlock all series for 1 year",
                "price": Decimal("2000.00"),
                "currency": "INR",
                "billing_period": "yearly",
                "monthly_coin_grant": 50,  # Bonus coins each month
                "ad_free": True,
                "early_access": True,
                "exclusive_content": True,
                "revenuecat_entitlement_id": "premium_access",
                "revenuecat_product_id": "kadhai_annual_subscription",
                "is_active": True,
                "display_order": 3,
            },
        ]

        created_count = 0
        updated_count = 0

        for plan_data in plans:
            plan, created = SubscriptionPlan.objects.update_or_create(
                revenuecat_product_id=plan_data["revenuecat_product_id"],
                defaults=plan_data,
            )

            if created:
                created_count += 1
                self.stdout.write(
                    self.style.SUCCESS(
                        f"  Created: {plan.name} ({plan.billing_period})"
                    )
                )
            else:
                updated_count += 1
                self.stdout.write(
                    self.style.WARNING(
                        f"  Updated: {plan.name} ({plan.billing_period})"
                    )
                )

        self.stdout.write("")
        self.stdout.write(
            self.style.SUCCESS(
                f"Done! Created: {created_count}, Updated: {updated_count}"
            )
        )
        self.stdout.write("")
        self.stdout.write("Next steps:")
        self.stdout.write("  1. Create these products in RevenueCat dashboard")
        self.stdout.write(
            "  2. Create matching products in App Store Connect / Google Play Console"
        )
        self.stdout.write("  3. Link products to RevenueCat")
        self.stdout.write("")
        self.stdout.write("RevenueCat Product IDs to create:")
        for plan_data in plans:
            self.stdout.write(f"  - {plan_data['revenuecat_product_id']}")
