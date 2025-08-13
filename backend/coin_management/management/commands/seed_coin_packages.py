from django.core.management.base import BaseCommand
from payment_integration.models import CoinPackage


class Command(BaseCommand):
    help = 'Seed initial coin packages'

    def handle(self, *args, **options):
        packages = [
            {
                'name': 'Starter Pack',
                'coins': 50,
                'price': 99.00,
                'currency': 'INR',
                'bonus_coins': 5,
                'display_order': 1,
                'revenuecat_product_id': 'kadhai_coins_starter',
                'platform_store_id': 'kadhai.coins.starter'
            },
            {
                'name': 'Value Pack',
                'coins': 120,
                'price': 199.00,
                'currency': 'INR',
                'bonus_coins': 15,
                'display_order': 2,
                'revenuecat_product_id': 'kadhai_coins_value',
                'platform_store_id': 'kadhai.coins.value'
            },
            {
                'name': 'Premium Pack',
                'coins': 300,
                'price': 499.00,
                'currency': 'INR',
                'bonus_coins': 50,
                'display_order': 3,
                'revenuecat_product_id': 'kadhai_coins_premium',
                'platform_store_id': 'kadhai.coins.premium'
            },
            {
                'name': 'Ultimate Pack',
                'coins': 600,
                'price': 999.00,
                'currency': 'INR',
                'bonus_coins': 150,
                'display_order': 4,
                'revenuecat_product_id': 'kadhai_coins_ultimate',
                'platform_store_id': 'kadhai.coins.ultimate'
            }
        ]

        for package_data in packages:
            package, created = CoinPackage.objects.get_or_create(
                revenuecat_product_id=package_data['revenuecat_product_id'],
                defaults=package_data
            )

            if created:
                self.stdout.write(
                    self.style.SUCCESS(
                        f'Created coin package: {package.name}'
                    )
                )
            else:
                self.stdout.write(
                    self.style.WARNING(
                        f'Package already exists: {package.name}'
                    )
                )

        self.stdout.write(
            self.style.SUCCESS('Successfully seeded coin packages!')
        )
