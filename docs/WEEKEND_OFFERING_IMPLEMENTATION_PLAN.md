# Weekend Offering — Implementation Plan

## Decisions (Confirmed)

| Decision | Answer | Implementation Impact |
|----------|--------|----------------------|
| **Product type** | Consumable (like coin packages) | Use `NON_RENEWING_PURCHASE` event in webhook, same `PurchaseService.purchaseCoinPackage()` flow |
| **Targeting** | Non-subscribed users only | Backend checks `SubscriptionService.has_active_subscription()` — if active, return `eligible: false` |
| **Recurrence** | Same offer every weekend, admin-editable via custom CMS | `WeekendPassOffer` model with `is_active` toggle + full CRUD in CMS (revenue module permission) |
| **Coin behavior** | Pause coin deduction (like membership) | Extend `check_episode_access()` in `user_progress/services.py` to check `has_active_weekend_pass` alongside `has_active_subscription` |
| **Timer source** | Both server + client | Server returns `expires_at` + `server_time`; client syncs on mount then ticks locally |
| **Price localization** | Same as coin/membership pattern | `DecimalField` + `currency` CharField per offer (like `CoinPackage.price` + `CoinPackage.currency`) |
| **Feature gating** | Config-based via `FeatureFlag` system | New `enable_weekend_pass` flag in `core/fixtures/feature_flag_records.py`; backend checks `is_feature_enabled()` before returning offer; frontend checks via `FeatureFlagService` before showing badge |

**Out of scope (for now):** Push notifications, deep linking.

---

## Current Status

### What Exists (Hi-Fi Design Screen)

| Item | Status | Location |
|------|--------|----------|
| `WeekendPassScreen` component | Done (UI only) | `frontend/src/components/video/WeekendPassScreen.tsx` |
| Navigation route registered | Done | `App.tsx` (line 708) + `navigation.ts` (line 77) |
| SVG assets (6 icons) | Done | `frontend/src/assets/weekendOffer/` |
| i18n translations (7 languages) | Done | `translationEn.json` → `weekend_pass.*` (27 keys) |
| Feature branch | Exists | `users/rakesh/add-weekend-offer` (merged to main) |

### What's Missing (Gaps to Production)

| Gap | Severity | Notes |
|-----|----------|-------|
| **No backend model/API** | Critical | No `WeekendPass` model, no eligibility API, no purchase endpoint |
| **No purchase integration** | Critical | `onActivate` just calls `navigation.goBack()` — no RevenueCat flow |
| **No trigger/entry point** | Critical | No navigation TO the screen from anywhere in the app |
| **No CMS management** | Critical | No way for admins to create/edit/toggle weekend offers |
| **Hardcoded pricing** | High | `₹199` / `₹499` baked into JSX, not from API |
| **Fake countdown timer** | High | Always starts at 23:59:59, not synced to real offer expiry |
| **No eligibility logic** | High | No subscription check, no day-of-week check |
| **No coin-pause logic** | High | Backend does not check for active weekend pass in episode access |
| **No feature flag** | High | No `enable_weekend_pass` flag — feature can't be toggled on/off without deploy |
| **No analytics tracking** | Medium | No PostHog events |
| **No success/error states** | Medium | No purchase loading, success modal, or error handling |
| **Missing responsive utils** | Low | Uses raw pixel values instead of `scaleSize`/`scaleFontSize` |
| **File location mismatch** | Low | Screen lives in `components/video/` instead of `screens/` |
| **Translation inconsistency** | Low | Subtitle says "500 bonus coins" but feature row says "50 bonus coins" |

---

## Phase 1: Backend — Feature Flag, Models, APIs, Coin-Pause & CMS

**Priority: Critical | Effort: ~4-5 days**

### 1.0 Feature Flag: `enable_weekend_pass`

The entire weekend pass feature is gated behind a `FeatureFlag` — same pattern as `enable_coin_system`.
This allows the feature to be toggled on/off from the CMS/Django admin without a deploy.

#### 1.0.1 Seed the Flag

**File:** `backend/core/fixtures/feature_flag_records.py`

Add to `feature_flag_records` list (same format as `enable_coin_system` on lines 26-35):

```python
{
    "key": "enable_weekend_pass",
    "enabled": False,  # Disabled by default — enable when ready to launch
    "description": (
        "Enable the weekend pass offering feature. "
        "When enabled, eligible non-subscribed users see the weekend pass offer "
        "on the home screen (Friday-Sunday). When disabled, the entire feature "
        "is hidden and purchase APIs return feature_disabled error."
    ),
    "scope": "global",
    "allow_posthog_override": False,
},
```

Auto-seeded on next migration via `seed_feature_flags_from_fixtures()` in `core/utils.py`.

#### 1.0.2 Backend Gate: All Weekend Pass APIs

**File:** `backend/payment_integration/views.py`

Every weekend pass endpoint checks the flag first (same pattern as `enable_coin_system` check in `PaymentService`, line 227):

```python
from core.feature_flags import is_feature_enabled

class WeekendPassActiveView(APIView):
    def get(self, request):
        if not is_feature_enabled("enable_weekend_pass"):
            return Response({"offer": None, "eligible": False, "feature_enabled": False})
        # ... existing eligibility logic

class WeekendPassVerifyView(APIView):
    def post(self, request):
        if not is_feature_enabled("enable_weekend_pass"):
            return Response({"success": False, "error": "Weekend pass is currently unavailable"}, status=400)
        # ... existing verify logic
```

#### 1.0.3 Backend Gate: Episode Access (Coin-Pause)

**File:** `backend/user_progress/services.py`

The weekend pass check in `check_episode_access()` is also gated:

```python
# Only check weekend pass if feature is enabled
if is_feature_enabled("enable_weekend_pass"):
    active_weekend_pass = WeekendPassService().get_active_weekend_pass(user)
    if active_weekend_pass:
        return {"has_access": True, "access_reason": "Weekend pass active", ...}
```

#### 1.0.4 Backend Gate: Webhook Handler

**File:** `backend/payment_integration/views.py` — `RevenueCatWebhookView`

```python
# In NON_RENEWING_PURCHASE handler:
is_weekend_pass = WeekendPassOffer.objects.filter(platform_store_id=product_id).exists()
if is_weekend_pass:
    if not is_feature_enabled("enable_weekend_pass"):
        logger.warning(f"Weekend pass purchase received but feature is disabled: {product_id}")
        # Still process to avoid losing the purchase — user paid already
    result = self._handle_weekend_pass_purchase(event_data)
```

> **Important:** Webhook always processes purchases even when flag is off — the user has already been charged. The flag only controls visibility and new purchase initiation, not fulfillment of completed transactions.

#### 1.0.5 Frontend Gate: FeatureFlagService

**File:** `frontend/src/services/FeatureFlagService.ts`

Add `enable_weekend_pass` to the fetched flags list and add a helper method:

```typescript
// In fetchFlags() — add to features[] array (line 43-47):
'features[]': [
  'enable_coin_system',
  'enable_screenshot_protection',
  'enable_screenrecord_protection',
  'enable_weekend_pass',  // NEW
],

// Add fallback default (line 55-71):
enable_weekend_pass: {
  enabled: false,  // Safe default — hide if flag fetch fails
  scope: 'global',
  allow_posthog_override: false,
},

// Add helper method (after isScreenrecordProtectionEnabled):
async isWeekendPassEnabled(): Promise<boolean> {
  const flags = await this.getFlags();
  return flags.enable_weekend_pass?.enabled ?? false;
}
```

#### 1.0.6 Frontend Gate: useWeekendOffer Hook

**File:** `frontend/src/hooks/useWeekendOffer.ts`

The hook checks the feature flag BEFORE calling the API:

```typescript
import FeatureFlagService from '../services/FeatureFlagService';

export const useWeekendOffer = () => {
  // ...
  useEffect(() => {
    const check = async () => {
      try {
        // Check feature flag first — skip API call if disabled
        const featureEnabled = await FeatureFlagService.isWeekendPassEnabled();
        if (!featureEnabled) {
          setEligible(false);
          return;
        }

        const result = await getActiveWeekendOffer();
        setOffer(result.offer);
        setEligible(result.eligible);
      } finally {
        setLoading(false);
      }
    };
    check();
  }, []);
  // ...
};
```

#### 1.0.7 Feature Flag Flow Summary

```
Admin toggles enable_weekend_pass = ON (CMS or Django admin)
    ↓ cache invalidated via post_save signal (core/signals.py)
    ↓
Backend APIs start returning offer data
    ↓
Frontend FeatureFlagService picks up flag (next refresh or app restart)
    ↓
useWeekendOffer hook → calls API → shows badge on HomeScreen
    ↓
User taps badge → WeekendPassScreen → purchase flow

Admin toggles enable_weekend_pass = OFF
    ↓
Backend APIs return {offer: null, eligible: false, feature_enabled: false}
    ↓
Frontend hides badge, WeekendPassScreen shows nothing
    ↓
Active passes still work (coin-pause continues until expiry)
    ↓
Webhooks still fulfill purchases (user already paid)
```

---

### 1.1 WeekendPassOffer Model (Admin-Editable)

**File:** `backend/payment_integration/models.py`

Follow `CoinPackage` model pattern (lines 12-54) for pricing fields and `SubscriptionPlan` pattern (lines 193-231) for benefits.

```python
class WeekendPassOffer(models.Model):
    """Admin-configurable weekend pass offers. Same offer recurs every weekend,
    editable via CMS (same pattern as CoinPackage)."""

    name = models.CharField(max_length=100)  # e.g. "Weekend Binge Pass"
    description = models.TextField(blank=True)

    # Pricing — same pattern as CoinPackage.price + CoinPackage.currency
    price = models.DecimalField(
        max_digits=10, decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))]
    )
    original_price = models.DecimalField(
        max_digits=10, decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))]
    )
    currency = models.CharField(max_length=3, default="INR")
    discount_percentage = models.PositiveIntegerField(default=0)

    # Benefits
    bonus_coins = models.PositiveIntegerField(default=0)
    unlimited_access = models.BooleanField(default=True)
    ad_free = models.BooleanField(default=True)

    # RevenueCat — same fields as CoinPackage (lines 25-31)
    revenuecat_product_id = models.CharField(max_length=255, unique=True, null=True, blank=True)
    platform_store_id = models.CharField(max_length=255, blank=True)

    # Scheduling & display
    is_active = models.BooleanField(default=True)
    display_order = models.PositiveIntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["display_order", "price"]
```

### 1.2 UserWeekendPass Model (Purchase Records)

```python
class UserWeekendPass(models.Model):
    """Track user weekend pass purchases and active passes.
    Follows PurchaseOrder pattern (lines 93-170) for transaction tracking."""

    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("active", "Active"),
        ("expired", "Expired"),
        ("failed", "Failed"),
        ("refunded", "Refunded"),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="weekend_passes")
    offer = models.ForeignKey(WeekendPassOffer, on_delete=models.CASCADE, related_name="purchases")

    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")

    # Validity — server calculates Sunday 23:59:59 of current weekend
    started_at = models.DateTimeField()
    expires_at = models.DateTimeField()

    # Coins credited on purchase
    coins_credited = models.PositiveIntegerField(default=0)

    # Transaction tracking — same pattern as PurchaseOrder (lines 129-133)
    store_transaction_id = models.CharField(max_length=255, blank=True)
    revenuecat_transaction_id = models.CharField(max_length=255, blank=True)
    platform = models.CharField(max_length=20, choices=PurchaseOrder.PLATFORM_CHOICES)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "status"]),
            models.Index(fields=["expires_at", "status"]),
            models.Index(fields=["store_transaction_id"]),
        ]

    @property
    def is_active(self):
        """Same pattern as UserSubscription.is_active (line 280-282)"""
        return self.status == "active" and self.expires_at > timezone.now()
```

### 1.3 WeekendPassService

**File:** `backend/payment_integration/services.py`

Follow `SubscriptionService` pattern (lines 382-700) for access checks and `PaymentService.find_or_create_and_complete_purchase()` pattern (lines 167-261) for idempotent purchase.

```python
class WeekendPassService:
    """Service for weekend pass operations. Mirrors SubscriptionService pattern."""

    def __init__(self):
        self.coin_service = CoinAccountService()

    def get_active_weekend_pass(self, user):
        """Same pattern as SubscriptionService.get_active_subscription() (lines 388-406)"""
        return UserWeekendPass.objects.filter(
            user=user, status="active", expires_at__gt=timezone.now()
        ).select_related("offer").first()

    def has_active_weekend_pass(self, user):
        return self.get_active_weekend_pass(user) is not None

    def get_active_offer(self):
        """Get current admin-configured active offer."""
        return WeekendPassOffer.objects.filter(is_active=True).first()

    def check_eligibility(self, user):
        """Eligible = feature enabled + no active subscription + no active weekend pass + offer exists."""
        from core.feature_flags import is_feature_enabled

        # Feature flag gate (same pattern as enable_coin_system check)
        if not is_feature_enabled("enable_weekend_pass"):
            return {
                "offer": None,
                "eligible": False,
                "already_purchased": False,
                "has_subscription": False,
                "feature_enabled": False,
            }

        from .services import SubscriptionService
        has_subscription = SubscriptionService().has_active_subscription(user)
        has_active_pass = self.has_active_weekend_pass(user)
        offer = self.get_active_offer()

        return {
            "offer": offer,
            "eligible": not has_subscription and not has_active_pass and offer is not None,
            "already_purchased": has_active_pass,
            "has_subscription": has_subscription,
            "feature_enabled": True,
        }

    def get_weekend_expiry(self):
        """Calculate next Sunday 23:59:59 UTC for pass expiry."""
        now = timezone.now()
        days_until_sunday = 6 - now.weekday()
        if days_until_sunday < 0:
            days_until_sunday += 7
        sunday = (now + timedelta(days=days_until_sunday)).replace(
            hour=23, minute=59, second=59, microsecond=0
        )
        return sunday

    @transaction.atomic
    def find_or_create_and_complete_purchase(
        self, user, platform_store_id, store_transaction_id, platform,
        revenuecat_transaction_id=None
    ):
        """Idempotent purchase — same pattern as
        PaymentService.find_or_create_and_complete_purchase() (lines 167-261)"""
        # Idempotency check
        existing = UserWeekendPass.objects.filter(
            store_transaction_id=store_transaction_id, status="active"
        ).first()
        if existing:
            return {"success": True, "already_completed": True, ...}

        offer = WeekendPassOffer.objects.get(platform_store_id=platform_store_id, is_active=True)
        expires_at = self.get_weekend_expiry()

        weekend_pass = UserWeekendPass.objects.create(
            user=user, offer=offer, status="active",
            started_at=timezone.now(), expires_at=expires_at,
            store_transaction_id=store_transaction_id,
            revenuecat_transaction_id=revenuecat_transaction_id or store_transaction_id,
            platform=platform, coins_credited=offer.bonus_coins,
        )

        # Credit bonus coins
        if offer.bonus_coins > 0:
            self.coin_service.add_coins(
                user=user, amount=offer.bonus_coins,
                transaction_type="bonus",
                description=f"Weekend Pass bonus: {offer.name}",
            )

        return {"success": True, "weekend_pass_id": weekend_pass.id, ...}
```

### 1.4 Coin-Pause: Extend Episode Access Check

**File:** `backend/user_progress/services.py` — `check_episode_access()` (around line 318-330)

Current access chain:
1. Check `active_subscription` → grant access (no coins)
2. Check already unlocked
3. Check free episode
4. Check coin balance

**Add weekend pass check right after subscription check — gated behind feature flag (same response pattern):**

```python
# Existing (line 318-330):
active_subscription = subscription_service.get_active_subscription(user)
if active_subscription:
    return {"has_access": True, "access_reason": "Premium subscription active", ...}

# NEW — insert after subscription check (feature-flag gated):
if is_feature_enabled("enable_weekend_pass"):
    from payment_integration.services import WeekendPassService
    active_weekend_pass = WeekendPassService().get_active_weekend_pass(user)
    if active_weekend_pass:
    return {
        "has_access": True,
        "access_reason": "Weekend pass active",
        "coin_cost": episode.coin_cost or 0,
        "user_balance": 0,
        "can_afford": True,
        "already_unlocked": False,
        "has_subscription": False,
        "has_weekend_pass": True,
        "weekend_pass_expires_at": active_weekend_pass.expires_at.isoformat(),
    }
```

Also extend in `backend/user_progress/views.py` (around line 157-173) and `backend/user_progress/serializers.py` (add `has_weekend_pass` field alongside `has_subscription` on line 196).

### 1.5 API Endpoints

**File:** `backend/payment_integration/views.py` + `urls.py`

| Endpoint | Method | Auth | Purpose |
|----------|--------|------|---------|
| `GET /payments/weekend-pass/active/` | GET | Required | Active offer + eligibility + `expires_at` for timer sync |
| `POST /payments/weekend-pass/verify/` | POST | Required | Verify consumable purchase (same pattern as `VerifyPurchaseView`) |

**GET response (feature enabled):**
```json
{
  "feature_enabled": true,
  "offer": {
    "id": 1,
    "name": "Weekend Binge Pass",
    "price": "199.00",
    "original_price": "499.00",
    "currency": "INR",
    "discount_percentage": 60,
    "bonus_coins": 500,
    "platform_store_id": "com.kadhaishorts.weekend_pass",
    "unlimited_access": true,
    "ad_free": true
  },
  "eligible": true,
  "already_purchased": false,
  "has_subscription": false,
  "expires_at": "2026-03-15T23:59:59Z",
  "server_time": "2026-03-13T10:30:00Z"
}
```

**GET response (feature disabled):**
```json
{
  "feature_enabled": false,
  "offer": null,
  "eligible": false,
  "already_purchased": false,
  "has_subscription": false
}
```

**POST `/payments/weekend-pass/verify/` request:**
```json
{
  "platform_store_id": "com.kadhaishorts.weekend_pass",
  "store_transaction_id": "GPA.1234-5678-9012",
  "platform": "android"
}
```

### 1.6 Webhook Extension

**File:** `backend/payment_integration/views.py` — `RevenueCatWebhookView`

Extend `NON_RENEWING_PURCHASE` handler (around line 376-387):

```python
if event_type in ["INITIAL_PURCHASE", "NON_RENEWING_PURCHASE"]:
    product_id = event_data.get("product_id", "")

    is_subscription = SubscriptionPlan.objects.filter(revenuecat_product_id=product_id).exists()
    if is_subscription:
        result = self._handle_subscription_purchase(event_data)

    # NEW: Check if weekend pass product
    elif WeekendPassOffer.objects.filter(platform_store_id=product_id).exists():
        result = self._handle_weekend_pass_purchase(event_data)
    else:
        result = self._handle_purchase_event(event_data)  # Coin package (existing)
```

### 1.7 CMS Admin Management (Custom Dashboard)

Follow the exact patterns from `coin_package_management` in the custom CMS.

**Reference files:**
- View: `admin_dashboard/views.py` → `coin_package_management()` (lines 3890-4000)
- Template: `admin_dashboard/templates/admin_dashboard/coin_package_management.html`
- URLs: `admin_dashboard/urls.py` (lines 204-214)
- Sidebar: `admin_dashboard/templates/admin_dashboard/base.html` (Monetization section, lines 356-419)
- Permissions: `admin_dashboard/permissions.py` — uses `revenue` module permissions

#### 1.7.1 CMS Views

**File:** `backend/admin_dashboard/views.py`

```python
@login_required
@requires_revenue_reader
def weekend_pass_management(request):
    """Manage weekend pass offers — Revenue Reader+ access.
    Same single-view pattern as coin_package_management()."""

    if request.method == "POST":
        action = request.POST.get("action")

        if action == "create_offer":
            if not check_role_permission(request.user, "revenue", "create"):
                messages.error(request, "You do not have permission to create offers.")
                return redirect("admin_dashboard:weekend_pass_management")

            offer = WeekendPassOffer.objects.create(
                name=request.POST.get("name"),
                description=request.POST.get("description", ""),
                price=Decimal(request.POST.get("price")),
                original_price=Decimal(request.POST.get("original_price")),
                currency=request.POST.get("currency", "INR"),
                discount_percentage=int(request.POST.get("discount_percentage", 0)),
                bonus_coins=int(request.POST.get("bonus_coins", 0)),
                unlimited_access=bool(request.POST.get("unlimited_access")),
                ad_free=bool(request.POST.get("ad_free")),
                revenuecat_product_id=request.POST.get("revenuecat_product_id") or None,
                platform_store_id=request.POST.get("platform_store_id", ""),
                is_active=bool(request.POST.get("is_active")),
                display_order=int(request.POST.get("display_order", 0)),
            )
            messages.success(request, f'Offer "{offer.name}" created!')

        elif action == "update_offer":
            if not check_role_permission(request.user, "revenue", "update"):
                messages.error(request, "You do not have permission to update offers.")
                return redirect("admin_dashboard:weekend_pass_management")

            offer = WeekendPassOffer.objects.get(id=request.POST.get("offer_id"))
            # Update all fields from POST data...
            offer.save()
            messages.success(request, f'Offer "{offer.name}" updated!')

        return redirect("admin_dashboard:weekend_pass_management")

    # GET: List + stats
    offers = WeekendPassOffer.objects.all().order_by("display_order")

    # Stats: total purchases, active passes, revenue
    from payment_integration.models import UserWeekendPass
    total_purchases = UserWeekendPass.objects.filter(status="active").count()
    # ... aggregate revenue, etc.

    context = {
        "offers": offers,
        "total_purchases": total_purchases,
        # permissions for template gating
        "can_create": check_role_permission(request.user, "revenue", "create"),
        "can_update": check_role_permission(request.user, "revenue", "update"),
        "can_delete": check_role_permission(request.user, "revenue", "delete"),
    }
    return render(request, "admin_dashboard/weekend_pass_management.html", context)


@login_required
@requires_revenue_manager
def weekend_pass_toggle_active(request, offer_id):
    """Toggle offer is_active — same pattern as coin_package_toggle_active()."""
    if request.method == "POST":
        offer = get_object_or_404(WeekendPassOffer, id=offer_id)
        offer.is_active = not offer.is_active
        offer.save()
        status = "activated" if offer.is_active else "deactivated"
        messages.success(request, f'Offer "{offer.name}" {status}.')
    return redirect("admin_dashboard:weekend_pass_management")


@login_required
@requires_revenue_reader
def weekend_pass_purchase_history(request):
    """View all weekend pass purchases — Revenue Reader+ access."""
    purchases = UserWeekendPass.objects.all().select_related(
        "user", "offer"
    ).order_by("-created_at")

    context = {"purchases": purchases}
    return render(request, "admin_dashboard/weekend_pass_purchases.html", context)
```

#### 1.7.2 CMS URLs

**File:** `backend/admin_dashboard/urls.py`

```python
# Weekend Pass Management (under Monetization section, alongside coin-packages/ and subscriptions/)
path("weekend-passes/", views.weekend_pass_management, name="weekend_pass_management"),
path("weekend-passes/<int:offer_id>/toggle-active/",
     views.weekend_pass_toggle_active, name="weekend_pass_toggle_active"),
path("weekend-passes/purchases/",
     views.weekend_pass_purchase_history, name="weekend_pass_purchase_history"),
```

#### 1.7.3 CMS Template

**File:** `backend/admin_dashboard/templates/admin_dashboard/weekend_pass_management.html`

Follow `coin_package_management.html` structure:

- **Stats row:** Active offers count, total purchases, total revenue
- **Offer cards/table:** Name, price, original price, discount %, bonus coins, currency, is_active badge, RevenueCat product ID
- **Create modal:** Form with all fields, action=`create_offer`, permission-gated button
- **Edit modal:** Pre-filled form, action=`update_offer`, hidden `offer_id` field
- **Toggle button:** Separate form POST to `weekend_pass_toggle_active`
- **Permission gating in template:**
  ```html
  {% if can_create %}
    <button data-bs-toggle="modal" data-bs-target="#createOfferModal">Create Offer</button>
  {% else %}
    <button disabled title="Requires Revenue Manager role">
      <i class="fas fa-lock"></i> Create Offer
    </button>
  {% endif %}
  ```

#### 1.7.4 Sidebar Navigation

**File:** `backend/admin_dashboard/templates/admin_dashboard/base.html`

Add under the Monetization section (after Subscriptions, around line 374):

```html
<!-- Weekend Passes -->
{% if user_permissions.revenue.can_read %}
  <a class="nav-link {% if 'weekend_pass' in request.resolver_match.url_name %}active{% endif %}"
     href="{% url 'admin_dashboard:weekend_pass_management' %}">
    <i class="fas fa-calendar-week me-2"></i>Weekend Passes
  </a>
{% else %}
  <span class="nav-link disabled" title="Requires Revenue Reader role">
    <i class="fas fa-lock me-2"></i>Weekend Passes
  </span>
{% endif %}
```

#### 1.7.5 Django Admin (Fallback)

**File:** `backend/payment_integration/admin.py`

Also register in Django admin for super admin direct access:

```python
@admin.register(WeekendPassOffer)
class WeekendPassOfferAdmin(admin.ModelAdmin):
    list_display = ["name", "price", "original_price", "currency",
                    "discount_percentage", "bonus_coins", "is_active", "display_order"]
    list_editable = ["is_active", "display_order"]
    list_filter = ["is_active", "currency", "created_at"]
    search_fields = ["name", "revenuecat_product_id", "platform_store_id"]
    readonly_fields = ["created_at", "updated_at"]


@admin.register(UserWeekendPass)
class UserWeekendPassAdmin(admin.ModelAdmin):
    list_display = ["user", "offer", "status", "started_at", "expires_at", "coins_credited"]
    list_filter = ["status", "started_at", "expires_at"]
    search_fields = ["user__email", "store_transaction_id"]
    readonly_fields = ["created_at", "updated_at"]
    raw_id_fields = ["user", "offer"]
```

---

## Phase 2: Frontend — Purchase Flow Integration

**Priority: Critical | Effort: ~2-3 days**

### 2.1 API Client

**File:** `frontend/src/api/payment.ts` (extend existing)

```typescript
export const getActiveWeekendOffer = async (): Promise<WeekendOfferResponse> => {
  const response = await api.get('/payments/weekend-pass/active/');
  return response.data;
};

export const verifyWeekendPassPurchase = async (data: {
  platform_store_id: string;
  store_transaction_id: string;
  platform: string;
}) => {
  return api.post('/payments/weekend-pass/verify/', data);
};
```

### 2.2 Types

**File:** `frontend/src/types/navigation.ts` — update route params

```typescript
// Change from:
WeekendPassScreen: undefined;
// To:
WeekendPassScreen: { offer: WeekendPassOffer } | undefined;
```

### 2.3 Update WeekendPassScreen

**File:** Move `frontend/src/components/video/WeekendPassScreen.tsx` → `frontend/src/screens/WeekendPassScreen.tsx`

| Current (UI-only) | Target (Production) | Reference |
|---|---|---|
| Hardcoded `₹199` / `₹499` | `offer.price` / `offer.original_price` from API | `CoinPackage.price` pattern |
| `INITIAL_SECONDS = 23*3600+59*60+59` | Calculate from `expires_at - server_time`, tick locally | Server `expires_at` + `server_time` |
| `onActivate = () => navigation.goBack()` | `PurchaseService.purchaseCoinPackage()` + `verifyWeekendPassPurchase()` | `FestivalOfferScreen` handlePurchase (line 107-120) |
| No loading/error state | `useState` for `purchasing` + `purchaseError` | `FestivalOfferScreen` lines 104-105 |
| No success modal | Reuse `MembershipSuccessModal` | `DetailedMembershipScreen` line 10 |
| Raw pixel values | `scaleSize()` / `scaleFontSize()` | `FestivalOfferScreen` throughout |

**Purchase flow (consumable, same as FestivalOfferScreen):**

```typescript
const handleActivate = useCallback(async () => {
  if (!offer) return;
  setPurchaseError(null);

  // Build CoinPackage-compatible object for PurchaseService
  const weekendPackage: CoinPackage = {
    id: offer.id,
    coins: 0,
    bonus_coins: offer.bonus_coins,
    price: offer.price,
    currency: offer.currency,
    platform_store_id: offer.platform_store_id,
  };

  await PurchaseService.purchaseCoinPackage(weekendPackage, {
    onLoading: setPurchasing,
    onError: setPurchaseError,
    onSuccess: () => setShowSuccessModal(true),
  });
}, [offer]);
```

**Timer sync (both server + client):**

```typescript
// On mount: fetch server time and expires_at
const { expires_at, server_time } = await getActiveWeekendOffer();

// Calculate drift-adjusted seconds remaining
const serverNow = new Date(server_time).getTime();
const expiry = new Date(expires_at).getTime();
const drift = Date.now() - serverNow;
const adjustedRemaining = Math.max(0, Math.floor((expiry - Date.now() + drift) / 1000));

setSecondsLeft(adjustedRemaining);
// Then tick locally every 1s (existing useEffect already handles this)
```

---

## Phase 3: Entry Points & Triggers

**Priority: Critical | Effort: ~1-2 days**

### 3.1 Eligibility Hook

**File:** `frontend/src/hooks/useWeekendOffer.ts` (new)

```typescript
export const useWeekendOffer = () => {
  const [offer, setOffer] = useState<WeekendPassOffer | null>(null);
  const [eligible, setEligible] = useState(false);
  const [loading, setLoading] = useState(true);
  const navigation = useNavigation();

  useEffect(() => {
    const check = async () => {
      try {
        const result = await getActiveWeekendOffer();
        setOffer(result.offer);
        setEligible(result.eligible);
      } finally {
        setLoading(false);
      }
    };
    check();
  }, []);

  const navigate = useCallback(() => {
    if (offer) navigation.navigate('WeekendPassScreen', { offer });
  }, [offer, navigation]);

  return { offer, eligible, loading, navigate };
};
```

### 3.2 Home Screen Badge

**File:** `frontend/src/screens/HomeScreen.tsx`

Re-enable the commented-out festival badge pattern (lines 1016-1034), adapted for weekend:

```typescript
const { offer: weekendOffer, eligible: weekendEligible, navigate: openWeekend } = useWeekendOffer();

// Floating badge (bottom-right):
{weekendEligible && weekendOffer && (
  <TouchableOpacity style={styles.weekendFloat} onPress={openWeekend}>
    <CrownIcon width={28} height={28} />
    <Text style={styles.weekendBadgeText}>Weekend Pass</Text>
  </TouchableOpacity>
)}
```

### 3.3 Show on App Open (Friday-Sunday)

- Check eligibility on app launch / foreground resume via `useWeekendOffer` hook
- Show badge if eligible and not dismissed this session

---

## Phase 4: Analytics

**Priority: Medium | Effort: ~0.5 day**

### PostHog Events

**File:** `frontend/src/screens/WeekendPassScreen.tsx`

| Event | When | Properties |
|-------|------|------------|
| `weekend_pass_viewed` | Screen mounted | `offer_id`, `price`, `currency` |
| `weekend_pass_activate_tapped` | CTA pressed | `offer_id`, `price` |
| `weekend_pass_purchased` | Purchase success | `offer_id`, `price`, `bonus_coins` |
| `weekend_pass_purchase_failed` | Purchase error | `offer_id`, `error` |
| `weekend_pass_dismissed` | Back button pressed | `offer_id`, `time_on_screen` |
| `weekend_pass_timer_expired` | Countdown hits 0 | `offer_id` |
| `weekend_pass_badge_shown` | Home badge rendered | `offer_id` |
| `weekend_pass_badge_tapped` | Home badge tapped | `offer_id` |

---

## Phase 5: Polish & Edge Cases

**Priority: Medium-Low | Effort: ~1 day**

- [ ] **Mid-weekend purchase:** Server calculates `expires_at` as Sunday 23:59:59 regardless of purchase day — shorter validity, same price
- [ ] **Timezone:** Server stores `expires_at` in UTC; client displays relative countdown (handled by timer sync)
- [ ] **Active pass indicator:** Show "Weekend Pass Active" badge on home screen when `has_active_pass: true`
- [ ] **Serializer extension:** Add `has_weekend_pass` to `EpisodeAccessStatusSerializer` (alongside `has_subscription` on line 196)
- [ ] **Frontend locked state:** Update `useEpisodeData` to recognize `has_weekend_pass` and treat episodes as unlocked
- [ ] **Light mode:** Card gradient is always dark red — verify surrounding UI
- [ ] **Translation fix:** Reconcile "500 bonus coins" (subtitle) vs "50 bonus coins" (feature row) — should match `offer.bonus_coins` from API
- [ ] **Accessibility:** Add `accessibilityLabel` / `accessibilityRole` to CTA, timer, and badge
- [ ] **Pass expiry mid-session:** Show toast and revert to coin-based access

---

## File Changes Summary

### New Files

| File | Purpose |
|------|---------|
| `backend/payment_integration/models.py` (extend) | `WeekendPassOffer` + `UserWeekendPass` models |
| `backend/payment_integration/serializers.py` (extend) | `WeekendPassOfferSerializer` |
| `backend/payment_integration/services.py` (extend) | `WeekendPassService` class |
| `backend/admin_dashboard/views.py` (extend) | `weekend_pass_management()`, `weekend_pass_toggle_active()`, `weekend_pass_purchase_history()` |
| `backend/admin_dashboard/templates/admin_dashboard/weekend_pass_management.html` | CMS offer CRUD template |
| `backend/admin_dashboard/templates/admin_dashboard/weekend_pass_purchases.html` | CMS purchase history template |
| `frontend/src/hooks/useWeekendOffer.ts` | Eligibility check + feature flag gate + offer fetch hook |

### Modified Files

| File | Changes |
|------|---------|
| `backend/core/fixtures/feature_flag_records.py` | Add `enable_weekend_pass` flag (disabled by default) |
| `frontend/src/services/FeatureFlagService.ts` | Add `enable_weekend_pass` to fetched flags + `isWeekendPassEnabled()` helper |
| `frontend/src/components/video/WeekendPassScreen.tsx` | Move to `screens/`, wire purchase, real timer, API data, success modal |
| `frontend/src/screens/HomeScreen.tsx` | Add weekend offer floating badge (feature-flag gated) |
| `frontend/src/types/navigation.ts` | Add route params for `WeekendPassScreen` |
| `frontend/App.tsx` | Update import path |
| `frontend/src/api/payment.ts` | Add `getActiveWeekendOffer()` + `verifyWeekendPassPurchase()` |
| `backend/payment_integration/views.py` | New API views (flag-gated) + extend `RevenueCatWebhookView` |
| `backend/payment_integration/urls.py` | New API endpoints |
| `backend/payment_integration/admin.py` | Django admin registration (fallback) |
| `backend/admin_dashboard/urls.py` | CMS routes for weekend pass management |
| `backend/admin_dashboard/templates/admin_dashboard/base.html` | Sidebar nav entry under Monetization |
| `backend/user_progress/services.py` | Add weekend pass check in `check_episode_access()` (flag-gated) |
| `backend/user_progress/views.py` | Add weekend pass check in playback view (flag-gated) |
| `backend/user_progress/serializers.py` | Add `has_weekend_pass` field |

---

## Estimated Timeline

| Phase | Duration | Dependencies | Parallelizable |
|-------|----------|-------------|----------------|
| Phase 1: Backend (models, APIs, coin-pause, CMS) | 4-5 days | RevenueCat product ID setup | Phase 2.1-2.2 can start |
| Phase 2: Frontend purchase flow | 2-3 days | Phase 1 APIs ready | — |
| Phase 3: Entry points (badge, hook) | 1-2 days | Phase 2 complete | — |
| Phase 4: Analytics | 0.5 day | Phase 3 complete | Can start after Phase 2 |
| Phase 5: Polish & edge cases | 1 day | All phases | — |
| **Total** | **~8-11 days** | | |

### Parallel Work Tracks

```
Track A (Backend):  Phase 1.1-1.7 (models + APIs + CMS) ──────────────►
Track B (Frontend): ── Phase 2.1-2.2 (types/API) ── wait ── Phase 2.3 + 3 + 4 ──►
                                                       ↑
                                                 Phase 1 APIs ready
```

### Pre-requisites (Before Starting)

1. **RevenueCat:** Create consumable product `com.kadhaishorts.weekend_pass` in RevenueCat dashboard + App Store Connect / Google Play Console
2. **App Store / Play Store:** Set up consumable in-app purchase with pricing for target regions
3. **Django migration:** `WeekendPassOffer` before `UserWeekendPass` (FK dependency)
