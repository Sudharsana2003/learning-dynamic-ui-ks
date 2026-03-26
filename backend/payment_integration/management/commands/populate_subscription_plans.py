"""
Management command to populate subscription plans for Kadhai Shorts.

Usage:
    python manage.py populate_subscription_plans
    python manage.py populate_subscription_plans --clear  # Clear existing plans first
"""

from decimal import Decimal

from django.core.management.base import BaseCommand

from payment_integration.models import StoreProduct, SubscriptionProductConfig


class Command(BaseCommand):
    help = "Populate subscription plans as StoreProduct entries for Kadhai Shorts membership"

    def add_arguments(self, parser):
        parser.add_argument(
            "--clear",
            action="store_true",
            help="Clear existing subscription StoreProducts before creating new ones",
        )

    def handle(self, *args, **options):  # noqa: ARG002
        if options["clear"]:
            self.stdout.write("Clearing existing subscription products...")
            deleted_count, _ = StoreProduct.objects.filter(
                product_type=StoreProduct.ProductType.SUBSCRIPTION
            ).delete()
            self.stdout.write(
                self.style.WARNING(f"Deleted {deleted_count} existing plans")
            )

        # Define subscription plans matching frontend design
        plans = [
            {
                "product_id": "sub_weekly",
                "name": "Weekly Subscription",
                "description": "Unlock all series for 7 days",
                "price": Decimal("100.00"),
                "currency": "INR",
                "revenuecat_product_id": "kadhai_weekly_subscription",
                "is_active": True,
                "display_order": 1,
                "billing_period": "weekly",
                "monthly_coin_grant": 0,
                "ad_free": True,
                "early_access": False,
                "exclusive_content": True,
                "revenuecat_entitlement_id": "premium_access",
            },
            {
                "product_id": "sub_monthly",
                "name": "Monthly Subscription",
                "description": "Unlock all series for 30 days",
                "price": Decimal("250.00"),
                "currency": "INR",
                "revenuecat_product_id": "kadhai_monthly_subscription",
                "is_active": True,
                "display_order": 2,
                "billing_period": "monthly",
                "monthly_coin_grant": 0,
                "ad_free": True,
                "early_access": True,
                "exclusive_content": True,
                "revenuecat_entitlement_id": "premium_access",
            },
            {
                "product_id": "sub_annual",
                "name": "Annual Subscription",
                "description": "Unlock all series for 1 year",
                "price": Decimal("2000.00"),
                "currency": "INR",
                "revenuecat_product_id": "kadhai_annual_subscription",
                "is_active": True,
                "display_order": 3,
                "billing_period": "yearly",
                "monthly_coin_grant": 50,
                "ad_free": True,
                "early_access": True,
                "exclusive_content": True,
                "revenuecat_entitlement_id": "premium_access",
            },
        ]

        created_count = 0
        updated_count = 0

        for plan_data in plans:
            # Separate config fields from product fields
            config_fields = {
                "billing_period": plan_data.pop("billing_period"),
                "monthly_coin_grant": plan_data.pop("monthly_coin_grant"),
                "ad_free": plan_data.pop("ad_free"),
                "early_access": plan_data.pop("early_access"),
                "exclusive_content": plan_data.pop("exclusive_content"),
                "revenuecat_entitlement_id": plan_data.pop("revenuecat_entitlement_id"),
            }

            product, created = StoreProduct.objects.update_or_create(
                product_id=plan_data["product_id"],
                defaults={
                    **plan_data,
                    "product_type": StoreProduct.ProductType.SUBSCRIPTION,
                },
            )

            SubscriptionProductConfig.objects.update_or_create(
                store_product=product,
                defaults=config_fields,
            )

            if created:
                created_count += 1
                self.stdout.write(self.style.SUCCESS(f"  Created: {product.name}"))
            else:
                updated_count += 1
                self.stdout.write(self.style.WARNING(f"  Updated: {product.name}"))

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
