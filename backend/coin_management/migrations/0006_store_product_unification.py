"""Update CoinTransaction.package FK from CoinPackage → StoreProduct."""

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("coin_management", "0005_historicalcointransaction_historicalusercoin"),
        ("payment_integration", "0010_store_product_unification"),
    ]

    operations = [
        migrations.RemoveField(model_name="cointransaction", name="package"),
        migrations.AddField(
            model_name="cointransaction",
            name="package",
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="coin_transactions",
                to="payment_integration.storeproduct",
            ),
        ),
        migrations.RemoveField(model_name="historicalcointransaction", name="package"),
        migrations.AddField(
            model_name="historicalcointransaction",
            name="package",
            field=models.ForeignKey(
                blank=True, db_constraint=False, null=True,
                on_delete=django.db.models.deletion.DO_NOTHING,
                related_name="+",
                to="payment_integration.storeproduct",
            ),
        ),
    ]
