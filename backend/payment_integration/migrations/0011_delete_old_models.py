"""Delete old package models after all FK references are removed."""

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ("payment_integration", "0010_store_product_unification"),
        ("coin_management", "0006_store_product_unification"),
    ]

    operations = [
        migrations.DeleteModel(name="CoinPackage"),
        migrations.DeleteModel(name="SubscriptionPlan"),
        migrations.DeleteModel(name="WeekendPassOffer"),
    ]
