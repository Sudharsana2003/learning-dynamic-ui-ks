# StoreProduct — Unified Product Architecture

## Overview

All purchasable products (coins, subscriptions, weekend passes, content unlocks) stored in a single `StoreProduct` table. Type-specific config in FK tables. One service, one webhook handler, no duplicates.

## Architecture

```
StoreProduct (single table)
  ├── CoinProductConfig (FK) — coins, bonus_coins, for_new_users_only
  ├── SubscriptionProductConfig (FK) — billing_period, ad_free, entitlement
  └── WeekendPassProductConfig (FK) — availability window, bonus_coins
  (Content products need no config table — product_type is enough)
```

FK (ManyToOne) allows multiple configs per product (e.g. regular vs new-user coin bonus).

## StoreProduct Model

**File**: `payment_integration/models.py`

| Field | Type |
|---|---|
| `product_id` | CharField, unique (e.g. "coin_500", "episode_unlock_2") |
| `product_type` | CharField choices: coin_package, subscription, episode_unlock, series_unlock, weekend_pass |
| `name` | CharField |
| `description` | TextField |
| `price` | DecimalField |
| `original_price` | DecimalField (nullable, for strikethrough) |
| `currency` | CharField (default "INR") |
| `discount_percent` | PositiveIntegerField |
| `platform_store_id` | CharField (App Store / Google Play ID) |
| `revenuecat_product_id` | CharField (unique, nullable) |
| `display_order` | PositiveIntegerField |
| `is_active` | BooleanField |

## Order Models → StoreProduct

```python
PurchaseOrder.product         → StoreProduct (coin_package)
UserSubscription.product      → StoreProduct (subscription)
UserWeekendPass.product       → StoreProduct (weekend_pass)
ContentPurchaseOrder.product  → StoreProduct (episode_unlock/series_unlock)
CoinTransaction.package       → StoreProduct (coin_package)
```

## UnifiedPurchaseService

**File**: `payment_integration/services.py`

Single class replaces PaymentService, SubscriptionService, WeekendPassService, ContentPurchaseService.

**Core**: `find_product()` + `complete_purchase()` routes by `product_type`.

**All methods**:
- Purchase: `complete_purchase()`, `_complete_coin_purchase()`, `_complete_content_purchase()`, `_complete_weekend_pass()`, `_complete_subscription()`
- Refund: `process_refund()`, `get_purchase_history()`
- Subscription: `get_active_subscription()`, `has_active_subscription()`, `get_subscription_status()`, `create_subscription()`, `renew_subscription()`, `cancel_subscription()`, `expire_subscription()`, `set_grace_period()`, `check_content_access()`, `get_subscription_history()`
- Weekend pass: `get_active_weekend_pass()`, `has_active_weekend_pass()`, `get_active_offer()`, `check_eligibility()`, `get_weekend_expiry()`
- Content: `has_series_access()`, `has_episode_access()`, `has_content_access()`

## Webhook

**File**: `payment_integration/views.py` → `_handle_unified_purchase()`

Single StoreProduct lookup. Subscriber attributes (`pending_episode_id`, `pending_show_id`) for content purchases.

## API Endpoints

```
GET  /payments/products/?type=...          Unified product listing (StoreProductSerializer)
POST /payments/verify/                     Unified purchase verification (all types)
GET  /payments/packages/                   Coin packages with new-user filtering
POST /payments/webhooks/revenuecat/        RevenueCat webhook
GET  /payments/subscriptions/status/       Subscription status
GET  /payments/subscriptions/access/       Content access check
POST /payments/subscriptions/restore/      Restore purchases
GET  /payments/weekend-pass/active/        Weekend pass eligibility
GET  /payments/history/                    Purchase history
GET  /payments/dashboard/                  Payment dashboard
POST /payments/refunds/request/            Refund request
GET  /payments/orders/{id}/status/         Order status polling
```

## Frontend

**File**: `frontend/src/api/payment.ts`

```typescript
// Unified
getProducts(type?)              → GET /payments/products/?type=...
verifyPurchase(data)            → POST /payments/verify/

// Type-specific (use unified under the hood)
getCoinPackages()               → GET /payments/packages/
getSubscriptionPlans()          → getProducts('subscription') + shape transform
verifyContentPurchase(data)     → verifyPurchase(data)
verifyWeekendPassPurchase(data) → verifyPurchase(data)

// Status
getSubscriptionStatus()         → GET /payments/subscriptions/status/
getActiveWeekendOffer()         → GET /payments/weekend-pass/active/
```

`getSubscriptionPlans()` transforms `StoreProduct[]` → `SubscriptionPlan[]` shape for existing screen compatibility.

## CMS

- `/dashboard/store-products/` — unified product management (all types)
- `/dashboard/coin-packages/` — reads/writes StoreProduct directly
- `/dashboard/subscriptions/` — reads/writes StoreProduct directly
- `/dashboard/weekend-passes/` — reads/writes StoreProduct directly

## Key Files

| File | Purpose |
|---|---|
| `payment_integration/models.py` | StoreProduct + 3 config tables + order models |
| `payment_integration/services.py` | UnifiedPurchaseService |
| `payment_integration/views.py` | StoreProductsView, UnifiedVerifyPurchaseView, webhook |
| `payment_integration/serializers.py` | StoreProductSerializer + config serializers |
| `payment_integration/admin.py` | StoreProductAdmin with inline configs |
| `payment_integration/urls.py` | All endpoints |
| `admin_dashboard/views.py` | CMS views (all write StoreProduct) |
| `admin_dashboard/templates/.../store_product_management.html` | Unified CMS page |
| `frontend/src/api/payment.ts` | All payment API calls |

## Migrations

| Migration | Action |
|---|---|
| `payment_integration/0010` | Create StoreProduct + configs + ContentPurchaseOrder, add product FK to orders, migrate data + seed content products, remove old FK fields |
| `coin_management/0006` | Update CoinTransaction.package FK → StoreProduct (RemoveField + AddField) |
| `payment_integration/0011` | Delete old models: CoinPackage, SubscriptionPlan, WeekendPassOffer (after coin_management/0006) |

**Ordering**: 0010 creates StoreProduct and removes old FKs from order models → 0006 changes CoinTransaction FK (must happen before CoinPackage is deleted) → 0011 deletes old models.

**Data migration notes**:
- Uses `getattr(obj, "name_en", None) or obj.name` to handle django-modeltranslation fields
- Sets both `name` and `name_en` on StoreProduct for translation compatibility
- Uses `platform_store_id` or `revenuecat_product_id` as `product_id` (not auto-generated IDs)
- Seeds episode_unlock_2 and series_unlock_15 directly into StoreProduct

## API Response Flattening

Backend views that return product data flatten the nested config for frontend compatibility:

| Endpoint | Flattening |
|---|---|
| `GET /payments/packages/` | `CoinPackagesView` returns flat `coins`, `bonus_coins`, `total_coins`, `name` (not nested `coin_config`) |
| `GET /payments/weekend-pass/active/` | `WeekendPassActiveView` returns flat `title_line1`, `availability_start_day`, `bonus_coins` (not nested `weekend_pass_config`) |
| `GET /payments/products/?type=subscription` | `getSubscriptionPlans()` in frontend transforms `StoreProduct[]` → `SubscriptionPlan[]` shape |

## Removed

| Removed | Replaced By |
|---|---|
| `CoinPackage` | `StoreProduct(type=coin_package)` + `CoinProductConfig` |
| `SubscriptionPlan` | `StoreProduct(type=subscription)` + `SubscriptionProductConfig` |
| `WeekendPassOffer` | `StoreProduct(type=weekend_pass)` + `WeekendPassProductConfig` |
| `ContentPurchasePackage` | `StoreProduct(type=episode_unlock/series_unlock)` |
| `PaymentService` | `UnifiedPurchaseService` |
| `SubscriptionService` | `UnifiedPurchaseService` |
| `WeekendPassService` | `UnifiedPurchaseService` |
| `ContentPurchaseService` | `UnifiedPurchaseService` |
| 4 webhook handlers | `_handle_unified_purchase()` |
| 7 old endpoints | 12 clean endpoints (no duplicates) |
