"""
Complete StoreProduct unification in a single migration:
- Create StoreProduct + config tables + ContentPurchaseOrder
- Seed content purchase products (episode_unlock_2, series_unlock_15)
- Migrate data from old models (CoinPackage, SubscriptionPlan, WeekendPassOffer)
- Remove old models and FK fields
- Add translation fields for django-modeltranslation
"""

from decimal import Decimal

import django.core.validators
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


def migrate_and_seed(apps, schema_editor):
    """Migrate old model data + seed content products into StoreProduct."""
    StoreProduct = apps.get_model("payment_integration", "StoreProduct")
    CoinProductConfig = apps.get_model("payment_integration", "CoinProductConfig")
    SubscriptionProductConfig = apps.get_model("payment_integration", "SubscriptionProductConfig")
    WeekendPassProductConfig = apps.get_model("payment_integration", "WeekendPassProductConfig")
    CoinPackage = apps.get_model("payment_integration", "CoinPackage")
    SubscriptionPlan = apps.get_model("payment_integration", "SubscriptionPlan")
    WeekendPassOffer = apps.get_model("payment_integration", "WeekendPassOffer")
    PurchaseOrder = apps.get_model("payment_integration", "PurchaseOrder")
    UserSubscription = apps.get_model("payment_integration", "UserSubscription")
    UserWeekendPass = apps.get_model("payment_integration", "UserWeekendPass")

    def _get_name(obj):
        """Get name from translated field (name_en) or fallback to base name."""
        return getattr(obj, "name_en", None) or obj.name or ""

    def _get_desc(obj):
        """Get description from translated field or fallback."""
        return getattr(obj, "description_en", None) or getattr(obj, "description", "") or ""

    def _get_product_id(obj, prefix):
        """Use platform_store_id or revenuecat_product_id as product_id, fallback to prefix_pk."""
        return getattr(obj, "platform_store_id", None) or getattr(obj, "revenuecat_product_id", None) or f"{prefix}_{obj.pk}"

    # --- CoinPackage → StoreProduct + CoinProductConfig ---
    coin_map = {}
    for old in CoinPackage.objects.all():
        name = _get_name(old)
        sp = StoreProduct.objects.create(
            product_id=_get_product_id(old, "coin"), product_type="coin_package",
            name=name, name_en=name,
            price=old.price, currency=old.currency, platform_store_id=old.platform_store_id or "",
            revenuecat_product_id=old.revenuecat_product_id, is_active=old.is_active,
            display_order=old.display_order,
        )
        CoinProductConfig.objects.create(
            store_product=sp, coins=old.coins, bonus_coins=old.bonus_coins,
            for_new_users_only=old.for_new_users_only,
        )
        coin_map[old.pk] = sp.pk
    for order in PurchaseOrder.objects.filter(package__isnull=False):
        if order.package_id in coin_map:
            order.product_id = coin_map[order.package_id]
            order.save(update_fields=["product_id"])

    # --- SubscriptionPlan → StoreProduct + SubscriptionProductConfig ---
    sub_map = {}
    for old in SubscriptionPlan.objects.all():
        name = _get_name(old)
        desc = _get_desc(old)
        sp = StoreProduct.objects.create(
            product_id=_get_product_id(old, "sub"), product_type="subscription",
            name=name, name_en=name, description=desc, description_en=desc,
            price=old.price, currency=old.currency,
            revenuecat_product_id=old.revenuecat_product_id, is_active=old.is_active,
            display_order=old.display_order,
        )
        SubscriptionProductConfig.objects.create(
            store_product=sp, billing_period=old.billing_period,
            monthly_coin_grant=old.monthly_coin_grant, ad_free=old.ad_free,
            early_access=old.early_access, exclusive_content=old.exclusive_content,
            revenuecat_entitlement_id=old.revenuecat_entitlement_id or "",
        )
        sub_map[old.pk] = sp.pk
    for sub in UserSubscription.objects.filter(plan__isnull=False):
        if sub.plan_id in sub_map:
            sub.product_id = sub_map[sub.plan_id]
            sub.save(update_fields=["product_id"])

    # --- WeekendPassOffer → StoreProduct + WeekendPassProductConfig ---
    wp_map = {}
    for old in WeekendPassOffer.objects.all():
        name = _get_name(old)
        desc = _get_desc(old)
        sp = StoreProduct.objects.create(
            product_id=_get_product_id(old, "wp"), product_type="weekend_pass",
            name=name, name_en=name, description=desc, description_en=desc,
            price=old.price, original_price=old.original_price,
            currency=old.currency, discount_percent=old.discount_percentage,
            platform_store_id=old.platform_store_id or "",
            revenuecat_product_id=old.revenuecat_product_id, is_active=old.is_active,
            display_order=old.display_order,
        )
        WeekendPassProductConfig.objects.create(
            store_product=sp, title_line1=old.title_line1, title_line2=old.title_line2,
            bonus_coins=old.bonus_coins, unlimited_access=old.unlimited_access,
            ad_free=old.ad_free, availability_start_day=old.availability_start_day,
            availability_end_day=old.availability_end_day,
        )
        wp_map[old.pk] = sp.pk
    for wp in UserWeekendPass.objects.filter(offer__isnull=False):
        if wp.offer_id in wp_map:
            wp.product_id = wp_map[wp.offer_id]
            wp.save(update_fields=["product_id"])

    # --- Seed content purchase products directly into StoreProduct ---
    StoreProduct.objects.get_or_create(
        product_id="episode_unlock_2",
        defaults={
            "product_type": "episode_unlock",
            "name": "Unlock this episode", "name_en": "Unlock this episode",
            "price": Decimal("2.00"), "currency": "INR",
            "platform_store_id": "episode_unlock_2", "is_active": True,
        },
    )
    StoreProduct.objects.get_or_create(
        product_id="series_unlock_15",
        defaults={
            "product_type": "series_unlock",
            "name": "Unlock full series", "name_en": "Unlock full series",
            "price": Decimal("15.00"), "original_price": Decimal("60.00"),
            "currency": "INR", "discount_percent": 75,
            "platform_store_id": "series_unlock_15", "is_active": True,
        },
    )


class Migration(migrations.Migration):
    dependencies = [
        ("payment_integration", "0009_coinsystemconfig_coinpackage_for_new_users_only"),
        ("contents", "0043_episode_bunny_processing_status_bn_and_more"),
        ("language", "0007_historicallanguage"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # ---- Create StoreProduct ----
        migrations.CreateModel(name="StoreProduct", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("product_id", models.CharField(help_text="Internal product identifier (e.g. coin_500, episode_unlock_2)", max_length=100, unique=True)),
            ("product_type", models.CharField(choices=[("coin_package", "Coin Package"), ("subscription", "Subscription"), ("episode_unlock", "Episode Unlock"), ("series_unlock", "Series Unlock"), ("weekend_pass", "Weekend Pass")], max_length=20)),
            ("name", models.CharField(max_length=100)),
            ("name_en", models.CharField(max_length=100, null=True)),
            ("name_ta", models.CharField(max_length=100, null=True)),
            ("name_hi", models.CharField(max_length=100, null=True)),
            ("name_te", models.CharField(max_length=100, null=True)),
            ("name_kn", models.CharField(max_length=100, null=True)),
            ("name_ml", models.CharField(max_length=100, null=True)),
            ("name_bn", models.CharField(max_length=100, null=True)),
            ("description", models.TextField(blank=True, default="")),
            ("description_en", models.TextField(blank=True, default="", null=True)),
            ("description_ta", models.TextField(blank=True, default="", null=True)),
            ("description_hi", models.TextField(blank=True, default="", null=True)),
            ("description_te", models.TextField(blank=True, default="", null=True)),
            ("description_kn", models.TextField(blank=True, default="", null=True)),
            ("description_ml", models.TextField(blank=True, default="", null=True)),
            ("description_bn", models.TextField(blank=True, default="", null=True)),
            ("price", models.DecimalField(decimal_places=2, max_digits=10, validators=[django.core.validators.MinValueValidator(Decimal("0.01"))])),
            ("original_price", models.DecimalField(blank=True, decimal_places=2, help_text="Original price before discount (for strikethrough display)", max_digits=10, null=True)),
            ("currency", models.CharField(default="INR", max_length=3)),
            ("discount_percent", models.PositiveIntegerField(default=0)),
            ("platform_store_id", models.CharField(blank=True, help_text="App Store / Google Play product ID", max_length=255)),
            ("revenuecat_product_id", models.CharField(blank=True, max_length=255, null=True, unique=True)),
            ("display_order", models.PositiveIntegerField(default=0)),
            ("is_active", models.BooleanField(default=True)),
            ("created_at", models.DateTimeField(auto_now_add=True)),
            ("updated_at", models.DateTimeField(auto_now=True)),
        ], options={"ordering": ["display_order", "price"]}),
        # ---- Create config tables ----
        migrations.CreateModel(name="CoinProductConfig", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("coins", models.PositiveIntegerField(validators=[django.core.validators.MinValueValidator(1)])),
            ("bonus_coins", models.PositiveIntegerField(default=0)),
            ("for_new_users_only", models.BooleanField(default=False, help_text="If enabled, shown only to new users (within validity window).")),
            ("store_product", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="coin_configs", to="payment_integration.storeproduct")),
        ], options={"verbose_name": "Coin Package Config"}),
        migrations.CreateModel(name="SubscriptionProductConfig", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("billing_period", models.CharField(choices=[("weekly", "Weekly"), ("monthly", "Monthly"), ("quarterly", "Quarterly"), ("yearly", "Yearly"), ("lifetime", "Lifetime")], max_length=20)),
            ("monthly_coin_grant", models.PositiveIntegerField(default=0)),
            ("ad_free", models.BooleanField(default=True)),
            ("early_access", models.BooleanField(default=False)),
            ("exclusive_content", models.BooleanField(default=False)),
            ("revenuecat_entitlement_id", models.CharField(blank=True, default="", max_length=255)),
            ("store_product", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="subscription_configs", to="payment_integration.storeproduct")),
        ], options={"verbose_name": "Subscription Config"}),
        migrations.CreateModel(name="WeekendPassProductConfig", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("title_line1", models.CharField(blank=True, default="Unlock Your Ultimate", max_length=200)),
            ("title_line2", models.CharField(blank=True, default="Weekend Binge!", max_length=200)),
            ("icon", models.ImageField(blank=True, null=True, upload_to="weekend_pass_icons/")),
            ("bonus_coins", models.PositiveIntegerField(default=0)),
            ("unlimited_access", models.BooleanField(default=True)),
            ("ad_free", models.BooleanField(default=True)),
            ("availability_start_day", models.PositiveSmallIntegerField(choices=[(0, "Monday"), (1, "Tuesday"), (2, "Wednesday"), (3, "Thursday"), (4, "Friday"), (5, "Saturday"), (6, "Sunday")], default=4, help_text="0=Mon, 6=Sun")),
            ("availability_end_day", models.PositiveSmallIntegerField(choices=[(0, "Monday"), (1, "Tuesday"), (2, "Wednesday"), (3, "Thursday"), (4, "Friday"), (5, "Saturday"), (6, "Sunday")], default=6, help_text="0=Mon, 6=Sun")),
            ("store_product", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="weekend_pass_configs", to="payment_integration.storeproduct")),
        ], options={"verbose_name": "Weekend Pass Config"}),
        # ---- Create ContentPurchaseOrder (uses StoreProduct directly) ----
        migrations.CreateModel(name="ContentPurchaseOrder", fields=[
            ("id", models.UUIDField(default=__import__("uuid").uuid4, editable=False, primary_key=True, serialize=False)),
            ("episode", models.ForeignKey(blank=True, help_text="Set for episode-level purchases", null=True, on_delete=django.db.models.deletion.CASCADE, related_name="content_purchases", to="contents.episode")),
            ("show", models.ForeignKey(blank=True, help_text="Set for series-level purchases", null=True, on_delete=django.db.models.deletion.CASCADE, related_name="content_purchases", to="contents.show")),
            ("amount", models.DecimalField(decimal_places=2, max_digits=10)),
            ("currency", models.CharField(default="INR", max_length=3)),
            ("status", models.CharField(choices=[("pending", "Pending"), ("completed", "Completed"), ("failed", "Failed"), ("refunded", "Refunded")], default="pending", max_length=20)),
            ("platform", models.CharField(choices=[("ios", "iOS App Store"), ("android", "Google Play Store"), ("web", "Web")], max_length=20)),
            ("store_transaction_id", models.CharField(blank=True, max_length=255)),
            ("revenuecat_transaction_id", models.CharField(blank=True, max_length=255)),
            ("created_at", models.DateTimeField(auto_now_add=True)),
            ("updated_at", models.DateTimeField(auto_now=True)),
            ("completed_at", models.DateTimeField(blank=True, null=True)),
            ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="content_purchases", to=settings.AUTH_USER_MODEL)),
            ("product", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="content_orders", to="payment_integration.storeproduct")),
        ], options={"ordering": ["-created_at"], "indexes": [
            models.Index(fields=["user", "-created_at"], name="payment_int_user_id_8f0fba_idx"),
            models.Index(fields=["user", "show", "status"], name="payment_int_user_id_e9fe42_idx"),
            models.Index(fields=["user", "episode", "status"], name="payment_int_user_id_e464d1_idx"),
            models.Index(fields=["store_transaction_id"], name="payment_int_store_t_96a8e8_idx"),
        ]}),
        # ---- Add nullable product FK to existing order models ----
        migrations.AddField(model_name="purchaseorder", name="product", field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name="coin_orders", to="payment_integration.storeproduct")),
        migrations.AddField(model_name="usersubscription", name="product", field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name="subscriptions", to="payment_integration.storeproduct")),
        migrations.AddField(model_name="userweekendpass", name="product", field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name="weekend_passes", to="payment_integration.storeproduct")),
        # ---- Migrate data + seed content products ----
        migrations.RunPython(migrate_and_seed, migrations.RunPython.noop),
        # ---- Remove old FK fields ----
        migrations.RemoveField(model_name="purchaseorder", name="package"),
        migrations.RemoveField(model_name="usersubscription", name="plan"),
        migrations.RemoveField(model_name="userweekendpass", name="offer"),
        # ---- Make product FK non-nullable ----
        migrations.AlterField(model_name="purchaseorder", name="product", field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="coin_orders", to="payment_integration.storeproduct")),
        migrations.AlterField(model_name="usersubscription", name="product", field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="subscriptions", to="payment_integration.storeproduct")),
        migrations.AlterField(model_name="userweekendpass", name="product", field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="weekend_passes", to="payment_integration.storeproduct")),
    ]
