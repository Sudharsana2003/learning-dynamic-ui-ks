from django.core.management.base import BaseCommand

from payment_integration.models import CoinProductConfig, StoreProduct


class Command(BaseCommand):
    help = "Seed initial coin packages as StoreProduct entries"

    def handle(self, *args, **options):
        packages = [
            {
                "product_id": "coin_starter",
                "name": "Starter Pack",
                "price": 99.00,
                "currency": "INR",
                "revenuecat_product_id": "kadhai_coins_starter",
                "platform_store_id": "kadhai.coins.starter",
                "display_order": 1,
                "coins": 50,
                "bonus_coins": 5,
            },
            {
                "product_id": "coin_value",
                "name": "Value Pack",
                "price": 199.00,
                "currency": "INR",
                "revenuecat_product_id": "kadhai_coins_value",
                "platform_store_id": "kadhai.coins.value",
                "display_order": 2,
                "coins": 120,
                "bonus_coins": 15,
            },
            {
                "product_id": "coin_premium",
                "name": "Premium Pack",
                "price": 499.00,
                "currency": "INR",
                "revenuecat_product_id": "kadhai_coins_premium",
                "platform_store_id": "kadhai.coins.premium",
                "display_order": 3,
                "coins": 300,
                "bonus_coins": 50,
            },
            {
                "product_id": "coin_ultimate",
                "name": "Ultimate Pack",
                "price": 999.00,
                "currency": "INR",
                "revenuecat_product_id": "kadhai_coins_ultimate",
                "platform_store_id": "kadhai.coins.ultimate",
                "display_order": 4,
                "coins": 600,
                "bonus_coins": 150,
            },
        ]

        for pkg in packages:
            coins = pkg.pop("coins")
            bonus_coins = pkg.pop("bonus_coins")

            product, created = StoreProduct.objects.get_or_create(
                product_id=pkg["product_id"],
                defaults={
                    **pkg,
                    "product_type": StoreProduct.ProductType.COIN_PACKAGE,
                },
            )

            if created:
                CoinProductConfig.objects.create(
                    store_product=product,
                    coins=coins,
                    bonus_coins=bonus_coins,
                )
                self.stdout.write(
                    self.style.SUCCESS(f"Created coin package: {product.name}")
                )
            else:
                self.stdout.write(
                    self.style.WARNING(f"Package already exists: {product.name}")
                )

        self.stdout.write(self.style.SUCCESS("Successfully seeded coin packages!"))
