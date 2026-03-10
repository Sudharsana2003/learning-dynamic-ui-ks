# Django Simple History – Implementation Guide

## Overview

All critical models in the KadhaiShorts backend are tracked using [django-simple-history](https://django-simple-history.readthedocs.io/). Every create, update, and delete is recorded with **who** made the change, **when**, and **what** fields changed (old → new values). History is viewable in the Django admin with a custom diff UI, and reverting is restricted to superusers.

---

## Package & Configuration

### Installation

```
# backend/requirements.txt
django-simple-history==3.7.0
```

### Settings (`core/settings.py`)

```python
INSTALLED_APPS = [
    ...
    "simple_history",
]

MIDDLEWARE = [
    ...
    "simple_history.middleware.HistoryRequestMiddleware",  # captures request.user
]

TEMPLATES = [
    {
        "DIRS": [BASE_DIR / "templates"],  # custom history template
        ...
    },
]
```

---

## Models Protected

| # | Model | App | Registration Method |
|---|-------|-----|---------------------|
| 1 | Genre | contents | `simple_history.register()` in `apps.py` |
| 2 | Show | contents | `simple_history.register()` in `apps.py` |
| 3 | Episode | contents | `simple_history.register()` in `apps.py` |
| 4 | Trailer | contents | `simple_history.register()` in `apps.py` |
| 5 | Season | contents | `history = HistoricalRecords()` on model |
| 6 | VideoStreamingSettings | contents | `history = HistoricalRecords()` on model |
| 7 | UserCoin | coin_management | `history = HistoricalRecords()` on model |
| 8 | CoinTransaction | coin_management | `history = HistoricalRecords()` on model |
| 9 | Language | language | `history = HistoricalRecords()` on model |
| 10 | CMSRole | admin_dashboard | `history = HistoricalRecords()` on model |
| 11 | CustomUser | user_management | `history = HistoricalRecords()` on model |
| 12 | FeatureFlag | core | `history = HistoricalRecords()` on model |

### Why Two Registration Methods?

Models that use **django-modeltranslation** (Genre, Show, Episode, Trailer) cannot use the `HistoricalRecords()` field descriptor on the model class. The descriptor creates the historical model at class definition time — **before** modeltranslation adds its translated fields (`name_en`, `name_ta`, etc.). This causes `TypeError` on save because the historical model doesn't know about those fields.

**Solution**: Register these four models in `ContentsConfig.ready()` using `simple_history.register()`, which runs **after** modeltranslation has already added all translated fields.

```python
# contents/apps.py
def ready(self):
    import contents.translation  # modeltranslation runs first

    import simple_history
    from .models import Episode, Genre, Show, Trailer

    no_unique = {"unique": {"exclude": True}}

    simple_history.register(Genre, excluded_field_kwargs=no_unique)
    simple_history.register(Show, m2m_fields=["disabled_languages"], excluded_field_kwargs=no_unique)
    simple_history.register(Episode, m2m_fields=["disabled_languages"], excluded_field_kwargs=no_unique)
    simple_history.register(Trailer, excluded_field_kwargs=no_unique)

    for model in [Genre, Show, Episode, Trailer]:
        _strip_unique_from_translated_fields(model)
```

### Unique Constraint Handling

Modeltranslation copies `unique=True` from base fields (e.g. `Genre.name`) to translated fields (`name_en`, `name_ta`, etc.). Historical tables must allow duplicates since they store multiple versions of the same record.

Two layers handle this:
1. **`excluded_field_kwargs={"unique": {"exclude": True}}`** — tells simple_history to set `field.unique = False` on historical model fields.
2. **`_strip_unique_from_translated_fields()`** — patches `deconstruct()` on `TranslationField` instances. This is needed because `TranslationField.deconstruct()` delegates to the original base field (which still has `unique=True`), bypassing the runtime `.unique` attribute. Without this patch, `makemigrations` perpetually generates migrations to re-add `unique=True`.

### M2M History Tracking

Show and Episode both track changes to their `disabled_languages` many-to-many relationship. This creates separate history tables (`HistoricalShow_disabled_languages`, `HistoricalEpisode_disabled_languages`).

---

## Admin Integration

### RestrictedHistoryAdmin (`core/history_admin.py`)

All admin classes use `RestrictedHistoryAdmin` instead of the default `SimpleHistoryAdmin` to enforce role-based access:

| Action | Who Can Do It |
|--------|---------------|
| **View history** (list + diff) | Superusers and users with any admin-level CMS role (`*_admin`, `super_admin`) |
| **Revert to previous version** | Superusers only |

Reverting creates a **new** history entry (not a destructive overwrite), maintaining full auditability.

### Admin Classes

| Admin Class | Inherits From | history_list_display |
|-------------|---------------|----------------------|
| `ShowAdmin` | `RestrictedHistoryAdmin, TranslationAdmin` | `title`, `genre`, `is_coming_soon`, `is_active` |
| `EpisodeAdmin` | `RestrictedHistoryAdmin, TranslationAdmin` | `title`, `show`, `episode_number`, `coin_cost`, `is_active`, `preferred_provider` |
| `GenreAdmin` | `RestrictedHistoryAdmin, TranslationAdmin` | `name`, `is_active`, `display_order` |
| `TrailerAdmin` | `RestrictedHistoryAdmin, TranslationAdmin` | `show`, `order`, `preferred_provider`, `is_active` |
| `SeasonAdmin` | `RestrictedHistoryAdmin` | `show`, `number`, `title`, `is_active` |
| `VideoStreamingSettingsAdmin` | `RestrictedHistoryAdmin` | `default_provider` |
| `UserCoinAdmin` | `RestrictedHistoryAdmin` | `user`, `balance`, `lifetime_earned`, `lifetime_spent` |
| `CoinTransactionAdmin` | `RestrictedHistoryAdmin` | `user`, `amount`, `transaction_type`, `description` |
| `LanguageAdmin` | `RestrictedHistoryAdmin` | `code`, `name`, `is_active`, `is_audio_supported` |
| `CMSRoleAdmin` | `RestrictedHistoryAdmin` | `name`, `can_create`, `can_read`, `can_update`, `can_delete` |
| `CustomUserAdmin` | `RestrictedHistoryAdmin, UserAdmin` | `username`, `email`, `phone_number`, `user_type`, `is_active` |
| `FeatureFlagAdmin` | `RestrictedHistoryAdmin` | `key`, `enabled`, `scope` |

**MRO note**: For models with modeltranslation, `RestrictedHistoryAdmin` must come **before** `TranslationAdmin` in the inheritance list so history views are resolved first. Similarly, `CustomUserAdmin` puts it before Django's `UserAdmin`.

---

## Custom History Template

**File**: `templates/simple_history/object_history.html`

Replaces the default simple_history template with a card-based layout:

- **Header**: Change count badge, object title
- **Each entry**: Timestamp (linked to detail/revert page), user who made the change, operation badge
- **Operation badges**: Green "CREATED", Yellow "CHANGED", Red "DELETED"
- **Field-level diffs**: Each changed field shown as `old value → new value` with color coding
  - Old values: red background with strikethrough
  - New values: green background
  - Empty values: italic "empty" placeholder
- **No-change entries**: Italic message ("Initial version" for creates, "No field changes detected" otherwise)

The template uses `record.history_delta_changes` which is provided by simple_history's `HistoricalChanges` mixin to compute per-field diffs between consecutive history records.

---

## Migrations

| App | Migration | Historical Models |
|-----|-----------|-------------------|
| contents | `0041_historicalepisode_and_more` | HistoricalEpisode, HistoricalEpisode_disabled_languages, HistoricalGenre, HistoricalSeason, HistoricalShow, HistoricalShow_disabled_languages, HistoricalTrailer, HistoricalVideoStreamingSettings |
| coin_management | `0005_historicalcointransaction_historicalusercoin` | HistoricalCoinTransaction, HistoricalUserCoin |
| language | `0007_historicallanguage` | HistoricalLanguage |
| admin_dashboard | `0003_historicalcmsrole` | HistoricalCMSRole |
| user_management | `0018_historicalcustomuser` | HistoricalCustomUser |
| core | `0005_historicalfeatureflag` | HistoricalFeatureFlag |

---

## How It Works

### Automatic Tracking

Every `model.save()` and `model.delete()` automatically creates a historical record containing:

| Field | Description |
|-------|-------------|
| `history_id` | Auto-incrementing primary key |
| `history_date` | Timestamp of the change |
| `history_user` | FK to the user who made the change (captured by middleware) |
| `history_type` | `+` Created, `~` Changed, `-` Deleted |
| `history_change_reason` | Optional text reason (max 100 chars) |
| All model fields | Snapshot of every field at that point in time |

### Querying History

```python
# Get all history for an object
genre.history.all()

# Get the most recent version
genre.history.most_recent()

# Get history by a specific user
genre.history.filter(history_user=user)

# Compare two versions
old = genre.history.all()[1]
new = genre.history.all()[0]
delta = new.diff_against(old)
for change in delta.changes:
    print(f"{change.field}: {change.old} → {change.new}")
```

### Translated Field Tracking

For modeltranslation models, the historical record includes all language variants:

```
Episode history entry contains:
  title, title_en, title_ta, title_te, title_kn, title_ml
  cloudflare_video_id, cloudflare_video_id_en, cloudflare_video_id_ta, ...
  bunny_video_id, bunny_video_id_en, bunny_video_id_ta, ...
  (and all processing status fields per language)
```

---

## Key Files

```
backend/
├── core/
│   ├── settings.py              # INSTALLED_APPS, MIDDLEWARE, TEMPLATES
│   ├── history_admin.py         # RestrictedHistoryAdmin class
│   └── admin.py                 # FeatureFlagAdmin
├── contents/
│   ├── apps.py                  # simple_history.register() for translated models
│   ├── models.py                # HistoricalRecords() on Season, VideoStreamingSettings
│   └── admin.py                 # 6 admin classes with history
├── coin_management/
│   ├── models.py                # HistoricalRecords() on UserCoin, CoinTransaction
│   └── admin.py                 # 2 admin classes with history
├── language/
│   ├── models.py                # HistoricalRecords() on Language
│   └── admin.py                 # LanguageAdmin with history
├── admin_dashboard/
│   ├── models.py                # HistoricalRecords() on CMSRole
│   └── admin.py                 # CMSRoleAdmin with history
├── user_management/
│   ├── models.py                # HistoricalRecords() on CustomUser
│   └── admin.py                 # CustomUserAdmin with history
└── templates/
    └── simple_history/
        └── object_history.html  # Custom diff template
```
