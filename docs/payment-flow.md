# Coin Purchase Flow

## Overview

The coin purchase system uses a **webhook + client verify dual-path** pattern. The frontend purchases directly from Apple/Google via RevenueCat SDK, then two independent paths credit coins — whichever runs first wins, the second is an idempotent no-op.

```
User taps "Buy"
      |
      v
  Frontend App ---- Step 1: Purchase via RevenueCat SDK (direct to Apple/Google)
      |
      |  Purchase succeeds -> gets store_transaction_id
      |
      |---- Step 2: POST /payments/orders/verify/ (immediate)
      |                    |
      |                    v
      |             Backend -----> find_or_create_and_complete_purchase()
      |                              -> Creates order + credits coins
      |
  Meanwhile...
      |
  RevenueCat Server ---- Step 3: Webhook -> POST /payments/webhooks/revenuecat/
                                   |
                                   v
                          Backend -----> find_or_create_and_complete_purchase()
                                           -> Already completed? No-op (idempotent)
```

Both paths call the same shared service method: `PaymentService.find_or_create_and_complete_purchase()`.

---

## Client Responsibility (Frontend)

**Key files:**
- `frontend/src/services/PurchaseService.ts` — Purchase orchestration
- `frontend/src/api/payment.ts` — API functions (`verifyPurchase`)

**Flow:**

| Step | What happens | Code |
|------|-------------|------|
| 1 | Fetch RevenueCat offerings, find the matching package | `safePurchases.getOfferings()` |
| 2 | Initiate purchase directly with Apple/Google via RevenueCat SDK | `safePurchases.purchasePackage(targetPackage)` |
| 3 | Extract `transaction.transactionIdentifier` (store TX ID) from result | `purchaseResult.transaction.transactionIdentifier` |
| 4 | Call backend verify endpoint with `{platform_store_id, store_transaction_id, platform}` | `verifyPurchase(...)` |
| 5 | On success -> update UI with new coin balance | `callbacks.onSuccess(totalCoins)` |
| 6 | On failure -> show "coins will be credited shortly" (webhook will handle it) | Graceful fallback |

**Important:** The client **never** creates an order on the backend before purchasing. It goes straight to the store. This means:
- If the backend is down, users can still purchase (webhook credits coins later)
- No orphaned "pending" orders from abandoned purchases
- No unnecessary latency from a pre-order API call

---

## Server Responsibility (Backend)

**Key files:**
- `backend/payment_integration/services.py` — `PaymentService` (business logic)
- `backend/payment_integration/views.py` — `VerifyPurchaseView`, `RevenueCatWebhookView`

### Two Entry Points

#### Path A — Client Verify (`POST /payments/orders/verify/`)
- Called by the frontend immediately after purchase
- Authenticated (requires logged-in user via JWT)
- Accepts: `platform_store_id`, `store_transaction_id`, `platform`
- Returns: `{success, coins_granted, new_balance, already_completed}`

#### Path B — Webhook (`POST /payments/webhooks/revenuecat/`)
- Called by RevenueCat servers automatically
- Authenticated via `Authorization` header secret (`REVENUECAT_AUTHORIZATION_SECRET`)
- Accepts: RevenueCat event payload with `app_user_id`, `product_id`, `transaction_id`, `original_transaction_id`
- Has both `store_transaction_id` AND `revenuecat_transaction_id`

### Shared Service Method — `find_or_create_and_complete_purchase()`

Both paths call this method. It performs:

1. **Idempotency check** — Is `store_transaction_id` already on a completed order? Return success, skip coin grant
2. **Package lookup** — Find `CoinPackage` by `platform_store_id`
3. **Feature flag check** — Is `enable_coin_system` enabled?
4. **Find or create order** — Look for a pending order for this user+package (with `select_for_update()`), or create a new one
5. **Complete purchase** — Call `verify_and_complete_purchase()` which:
   - Locks the order row (`select_for_update()`)
   - Checks for duplicate store TX across other orders
   - Grants coins via `CoinAccountService.add_coins()`
   - Marks order as completed
   - Records both transaction IDs for audit trail

All wrapped in `@transaction.atomic` — if anything fails, everything rolls back.

---

## Race Condition Protection

```
Webhook arrives ----+
                    +--> Both hit find_or_create_and_complete_purchase()
Client verify ------+
                          |
                          v
                select_for_update() on PurchaseOrder
                (DB row lock -- second caller waits)
                          |
                          v
                First caller: creates order + grants coins
                Second caller: sees store_transaction_id already completed
                               -> returns success with already_completed: true
```

No double-granting. No race conditions. The `store_transaction_id` is the primary idempotency key, and the `CoinTransaction.revenuecat_transaction_id` UNIQUE constraint is a DB-level safety net.

---

## SDK Constraint

RevenueCat SDK v9.2.2 `purchasePackage()` returns `MakePurchaseResult`:

```typescript
{
  productIdentifier: string,
  customerInfo: CustomerInfo,
  transaction: {
    transactionIdentifier: string,  // Store TX ID (Apple/Google)
    productIdentifier: string,
    purchaseDate: string
  }
}
```

**No RevenueCat-specific transaction ID is available client-side.** Only `transactionIdentifier` (store TX). Therefore:
- Client verify sends `store_transaction_id` only (no `revenuecat_transaction_id`)
- Webhook sends both (RevenueCat has its own TX ID via `original_transaction_id`)
- The service method accepts `revenuecat_transaction_id` as **optional**, falling back to `store_transaction_id`

---

## Webhook Events Handled

| Event Type | Handler | What it does |
|------------|---------|-------------|
| `INITIAL_PURCHASE` | `_handle_purchase_event` | Credits coins (coin packages) or creates subscription |
| `NON_RENEWING_PURCHASE` | `_handle_purchase_event` | Same as above |
| `RENEWAL` | `_handle_subscription_renewal` | Extends subscription expiry |
| `CANCELLATION` | `_handle_subscription_cancellation` | Marks subscription cancelled |
| `EXPIRATION` | `_handle_subscription_expiration` | Marks subscription expired |
| `BILLING_ISSUE` | `_handle_billing_issue` | Sets subscription to grace period |
| `PRODUCT_CHANGE` | `_handle_product_change` | Upgrades/downgrades plan |

The webhook distinguishes coin packages from subscriptions by checking if `product_id` matches a `SubscriptionPlan`. If not, it's treated as a coin purchase.

---

## Refund Flow

Handled via `PaymentService.process_refund()`:
- Deducts coins proportionally to refund amount
- Checks user has enough coins before deducting
- Marks order as "refunded"
- RevenueCat also sends `CANCELLATION` webhook events for subscription refunds

---

## Key API Endpoints

| Endpoint | Method | Auth | Purpose |
|----------|--------|------|---------|
| `/api/payments/packages/` | GET | None | List available coin packages |
| `/api/payments/orders/verify/` | POST | JWT | Client-side purchase verification |
| `/api/payments/orders/create/` | POST | JWT | Create purchase order (legacy, not used by current flow) |
| `/api/payments/dashboard/` | GET | JWT | User coin balance + recent orders |
| `/api/payments/history/` | GET | JWT | Purchase history |
| `/api/payments/webhooks/revenuecat/` | POST | Auth header | RevenueCat webhook receiver |

---

## Testing

- **Backend unit tests**: `cd backend && python manage.py test tests.unit.payment_integration`
- **Full E2E flow**: Requires internal test build (TestFlight / Google Internal Testing) with RevenueCat sandbox
- **Webhook testing**: Use RevenueCat dashboard to send test webhook events
- **Idempotency**: Both webhook and client verify arriving for same transaction -> coins credited exactly once
