# Show Rating Feature

## Overview

The Show Rating feature lets users rate a show on a 1–5 star scale and leave optional text feedback. It surfaces in two places: an **auto popup** that appears when a user reaches episode 5 of any season after organically scrolling through the feed, and a **manual entry point** via the "Rated >" button inside the Episodes modal that is gated behind completing at least 3 episodes. Both paths share the same backend endpoints and upsert the same `Rating` record.

---

## Table of Contents

1. [Backend](#backend)
   - [Database Model](#database-model)
   - [Migration](#migration)
   - [API Endpoints](#api-endpoints)
   - [Views & Helper Function](#views--helper-function)
   - [Serializers](#serializers)
   - [URL Routing](#url-routing)
   - [Django Admin](#django-admin)
2. [Frontend](#frontend)
   - [API Layer](#api-layer)
   - [ShowRatingModal Component](#showratingmodal-component)
   - [BottomSheetRating Component](#bottomsheetrating-component)
   - [VideoScreen — Auto Popup Integration](#videoscreen--auto-popup-integration)
   - [EpisodesModalEnhanced — Manual Rating Integration](#episodesmodalenhanced--manual-rating-integration)
   - [Internationalisation](#internationalisation)
3. [Business Logic & Flows](#business-logic--flows)
   - [Auto Popup Flow](#auto-popup-flow)
   - [Manual Rating Flow](#manual-rating-flow)
4. [Edge Cases](#edge-cases)
5. [Performance & Optimisations](#performance--optimisations)
6. [File Reference](#file-reference)

---

## Backend

### Database Model

**File:** `backend/contents/models.py`

The `Rating` model stores one record per user per show. It has a `unique_together` constraint on `(user, show)` so that every write goes through an upsert (`update_or_create`) rather than ever creating duplicates.

The `rating` and `comment` fields are both nullable and blank-allowed. This is intentional — the first write to a `Rating` record can be just `popup_shown=true` with no stars selected yet. The backend handles partial updates by only including keys in the `defaults` dict that were actually sent in the request body, so a `popup_shown` write will never accidentally clear a previously saved rating.

The `popup_shown` boolean is stored server-side. This means it persists across app reinstalls and multiple devices — once the popup has been shown to a user for a given show, `popup_shown` will always return `true` from the API regardless of which device is used.

On every `save()` call the model busts two show-level cache entries (`invalidate_show_metadata` and `invalidate_show_all_caches`) so that the updated `average_rating` and `total_ratings` values propagate immediately to any show list or detail responses that are served from cache.

```python
class Rating(models.Model):
    user        = models.ForeignKey(User, on_delete=models.CASCADE, related_name="show_ratings")
    show        = models.ForeignKey(Show, on_delete=models.CASCADE, related_name="ratings")
    rating      = models.PositiveSmallIntegerField(
                      choices=[(i, f"{i} Star{'s' if i>1 else ''}") for i in range(1,6)],
                      null=True, blank=True
                  )
    comment     = models.TextField(null=True, blank=True)
    popup_shown = models.BooleanField(default=False)
    created_at  = models.DateTimeField(auto_now_add=True)
    updated_at  = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("user", "show")
        ordering = ["-updated_at"]

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        from contents.cache_service import content_cache
        content_cache.invalidate_show_metadata(self.show_id)
        content_cache.invalidate_show_all_caches(self.show_id)
```

---

### Migration

**File:** `backend/contents/migrations/0041_rating.py`

Generated on 2026-02-19. Creates the `contents_rating` table with all fields described above including `popup_shown`. No data migration needed — all records start with `popup_shown=False`.

---

### API Endpoints

Two endpoints serve the entire feature:

| Method | URL | Auth | Description |
|--------|-----|------|-------------|
| `GET` | `/api/contents/shows/<show_id>/rating/` | Required | Fetch aggregate stats and the authenticated user's existing rating |
| `POST` | `/api/contents/shows/<show_id>/rate/` | Required | Submit or update a rating (upsert) |

#### GET — Response Shape

```json
{
  "average_rating": 4.5,
  "total_ratings": 1234,
  "user_rating": 5,
  "user_comment": "Great show!",
  "popup_shown": false,
  "completed_episodes_count": 7
}
```

`user_rating` and `user_comment` are `null` when the user has never rated. `popup_shown` tells the frontend whether to fire the auto popup. `completed_episodes_count` is used by the Episodes modal to decide whether to open the rating sheet or show the gate toast.

#### POST — Request Body

Every field is optional. Any combination is accepted.

```json
{
  "rating": 5,
  "comment": "Amazing drama!",
  "popup_shown": true
}
```

#### POST — Response Shape

```json
{
  "success": true,
  "message": "Rating submitted successfully",
  "rating": 5,
  "comment": "Amazing drama!",
  "average_rating": 4.52,
  "total_ratings": 1235
}
```

The `message` field returns `"Rating updated successfully"` on any subsequent submission for the same user+show.

---

### Views & Helper Function

**File:** `backend/contents/views.py`

#### `get_rating_statistics(show, user=None)`

This helper is the single source of truth for all rating data. When called with just a show it runs one aggregation query (`Avg` + `Count`) to compute the public stats. When a `user` is also passed it adds a second targeted query to fetch that user's individual rating record and a third query to count how many episodes they have completed for that show.

The three-query pattern was chosen over a single annotated queryset because the per-user data is only needed in authenticated contexts — the helper can serve unauthenticated show detail pages (no user argument) without computing unnecessary per-user data.

```python
def get_rating_statistics(show, user=None):
    stats = Rating.objects.filter(show=show).aggregate(
        avg_rating=Avg("rating"),
        total_ratings=Count("rating")
    )
    result = {
        "average_rating": round(stats["avg_rating"], 2) if stats["avg_rating"] else 0.0,
        "total_ratings": stats["total_ratings"],
    }
    if user:
        user_rating_obj = Rating.objects.filter(show=show, user=user).first()
        result["user_rating"]             = user_rating_obj.rating   if user_rating_obj else None
        result["user_comment"]            = user_rating_obj.comment  if user_rating_obj else None
        result["popup_shown"]             = user_rating_obj.popup_shown if user_rating_obj else False
        result["completed_episodes_count"] = EpisodeResumeState.objects.filter(
            user=user, episode__show=show, is_completed=True
        ).count()
    return result
```

#### `get_show_rating_stats` (GET view)

Validates the show exists and is active, then delegates entirely to `get_rating_statistics` and returns the result. Returns `404` if the show is not found or not active.

#### `rate_show` (POST view)

After validating the show, it deserializes the request body with `RatingCreateUpdateSerializer`. The key logic is in how `defaults` is built before calling `update_or_create` — only fields that were actually present in the request body are included. This guarantees partial-update semantics: sending just `popup_shown=true` will never wipe out a previously saved star rating.

```python
defaults = {}
if "rating"   in serializer.validated_data: defaults["rating"]   = serializer.validated_data["rating"]
if "comment"  in serializer.validated_data: defaults["comment"]  = serializer.validated_data["comment"]
if popup_shown_value:                        defaults["popup_shown"] = True

rating_obj, created = Rating.objects.update_or_create(
    user=request.user, show=show, defaults=defaults
)
```

After the upsert the view re-runs `get_rating_statistics` (without user) to compute and return fresh aggregate stats in the same response so the client can update its displayed average immediately.

---

### Serializers

**File:** `backend/contents/serializers.py`

`RatingCreateUpdateSerializer` is a plain `Serializer` (not a `ModelSerializer`) because all three fields are optional and the view applies them selectively rather than letting the serializer write to the model directly.

```python
class RatingCreateUpdateSerializer(serializers.Serializer):
    rating      = serializers.IntegerField(min_value=1, max_value=5, required=False, allow_null=True)
    comment     = serializers.CharField(required=False, allow_blank=True, max_length=1000)
    popup_shown = serializers.BooleanField(required=False, default=False)
```

`ShowSerializer` exposes `average_rating` and `total_ratings` as `SerializerMethodField`s. Both methods first check for pre-annotated attributes on the queryset (to avoid extra queries when the list view annotates them in bulk) and only fall back to direct queries when the annotation is absent.

---

### URL Routing

**File:** `backend/contents/urls.py`

```python
path("shows/<int:show_id>/rating/", get_show_rating_stats, name="show-rating-stats"),
path("shows/<int:show_id>/rate/",   rate_show,             name="rate-show"),
```

Both routes sit under the `/api/contents/` prefix and require authentication via the global DRF permission classes.

---

### Django Admin

**File:** `backend/contents/admin.py`

The `RatingAdmin` class registers the model for read-only review by admins. `has_add_permission` returns `False` — ratings must come from real users through the app, never from the admin panel.

```python
@admin.register(Rating)
class RatingAdmin(admin.ModelAdmin):
    list_display  = ("user", "show", "rating", "comment", "created_at", "updated_at")
    list_filter   = ("rating", "created_at", "updated_at")
    search_fields = ("user__email", "show__title", "comment")
    ordering      = ("-updated_at",)

    def has_add_permission(self, request):
        return False
```

---

## Frontend

### API Layer

**File:** `frontend/src/api/rating.ts`

Two thin wrappers around `apiClient` that match the backend endpoints. All fields in `rateShow` are typed as optional to enforce at the TypeScript level that partial payloads are the expected usage.

```typescript
export const getShowRatingStats = (showId: number) =>
  apiClient.get(`/contents/shows/${showId}/rating/`);

export const rateShow = (
  showId: number,
  data: { rating?: number; comment?: string; popup_shown?: boolean }
) => apiClient.post(`/contents/shows/${showId}/rate/`, data);
```

---

### ShowRatingModal Component

**File:** `frontend/src/components/video/ShowRatingModal.tsx`

This is the centered overlay modal that appears automatically when the auto-popup condition is met. It renders on top of the video feed with a semi-transparent `LinearGradient` background and a keyboard-aware animation so the comment input slides up correctly when the software keyboard appears.

On opening the modal immediately calls `getShowRatingStats` to pre-populate any stars and comment the user may have already submitted. This prevents the user from accidentally submitting a blank update over an existing rating.

The star row is a row of five tappable icons that update local state. Below the stars is an optional multi-line `TextInput` capped at 1000 characters and 4 lines. On submission the component calls `rateShow` with only the fields that carry actual values. On success it swaps the form out for a green checkmark and the `submit_success` message, then auto-dismisses after 1.5 seconds.

---

### BottomSheetRating Component

**File:** `frontend/src/components/video/BottomSheetRating.tsx`

This is the bottom-sheet variant opened from inside the Episodes modal. Its layout has a header row with a close icon on the left and a Submit button on the right so the user can dismiss without submitting. The star labels ("Very Poor" through "Must-Watch") appear below the selected star. The comment input is limited to 500 characters and 3–4 lines, slightly shorter than the modal variant. On a successful submit the Submit button is replaced by a "Submitted ✓" label in green. The component uses a keyboard-shift animation to push itself up when the comment input gains focus.

---

### VideoScreen — Auto Popup Integration

**File:** `frontend/src/screens/VideoScreen.tsx`

The video feed tracks which episodes the user has viewed for each show using two module-level (outside the component) data structures:

- `viewedEpisodesPerShow: Map<showId, Set<episodeId>>` — accumulates every episode that becomes the active video during a session.
- `ratingPopupCheckedThisSession: Set<showId>` — prevents the GET call from firing more than once per show per session.

These live at module level rather than in component state so they survive remounts of `VideoScreen` (which happens every time the user navigates away and back).

When an episode becomes active, the episode is added to its show's `Set` in `viewedEpisodesPerShow`. Then, if the current episode number is 5 and the current season number is set, the logic checks three conditions before firing the popup:

1. The viewed count for this show must be at least 5 (ensures the user arrived here by scrolling, not by jumping directly from the episode list).
2. The show must not already be in `ratingPopupCheckedThisSession` (prevents repeated API calls in the same session).
3. The `popup_shown` field from the backend GET must be `false` (prevents re-showing on another device).

If all three pass, the frontend immediately calls `POST /rate/` with `popup_shown: true` in a fire-and-forget manner (`.catch(() => {})`) so the modal is not delayed by the write. Then, after a 2-second `setTimeout`, `ShowRatingModal` becomes visible.

---

### EpisodesModalEnhanced — Manual Rating Integration

**File:** `frontend/src/components/video/EpisodesModalEnhanced.tsx`

When the Episodes modal opens it calls `getShowRatingStats` and stores the result in local state: `averageRating`, `totalRatings`, `userHasRated`, and `completedEpisodesCount`. The average and count are displayed in the modal header as `★ {averageRating}  ({totalRatings})`.

When the user taps the "Rated >" button the gate is evaluated:

- If `userHasRated` is `true` — the user has already submitted a rating — the gate is bypassed entirely and `BottomSheetRating` opens immediately. This covers the case where the user wants to update their existing rating.
- If `userHasRated` is `false` and `completedEpisodesCount < 3` — a toast message slides in with the gate text and the handler returns early without opening the sheet.
- If `userHasRated` is `false` and `completedEpisodesCount >= 3` — the sheet opens normally.

The toast animation is a simple opacity fade using Animated API, not a third-party library.

---

### Internationalisation

All user-visible strings for the rating feature are defined in the translation files for all five supported languages.

**Files:** `frontend/src/utils/languages/translation{En,Kn,Ml,Ta,Te}.json`

```json
{
  "show_rating_modal": {
    "title": "Loving the drama so far?",
    "subtitle": "Tap to rate and tell us what you think!",
    "comment_placeholder": "Share your thoughts on the story, subtitles, voice acting, or anything else",
    "submit": "Submit",
    "submitting": "Submitting...",
    "submit_success": "Thanks for your feedback!"
  },
  "bottom_sheet_rating": {
    "title": "Tap the stars to rate this Drama",
    "comment_placeholder": "Share your thoughts on the story, subtitles, voice acting, or anything else",
    "submit": "Submit",
    "submitted": "Submitted",
    "star_1": "Very Poor",
    "star_2": "Fair",
    "star_3": "Good",
    "star_4": "Recommended",
    "star_5": "Must-Watch"
  },
  "episode_modal": {
    "rating_gate_message": "Please watch at least 3 episodes before rating."
  }
}
```

Covered in: English, Kannada, Malayalam, Tamil, Telugu.

---

## Business Logic & Flows

### Auto Popup Flow

When the user scrolls to episode 5 of any season the `VideoScreen` first checks whether the user actually arrived organically by verifying that they have viewed at least 5 episodes of the show during this session. A direct jump from the episode list would only register one viewed episode, so the popup would not fire. This distinguishes engaged watchers from users who happened to tap episode 5 directly.

Once the organic-scroll check passes, the code checks a session-level deduplification set to avoid hitting the backend more than once per show per session. If the show has not been checked yet in this session it calls `GET /rating/` to ask the backend whether `popup_shown` is already true. If the backend says it has been shown (on any prior session or device) the popup is silently skipped. If the backend says it has not been shown, the frontend fires a non-blocking `POST /rate/` with only `popup_shown: true` to mark it as shown, then waits 2 seconds and renders `ShowRatingModal` over the video.

The 2-second delay prevents the popup from jarring the user the instant episode 5 starts playing.

### Manual Rating Flow

The "Rated >" button in the Episodes modal is the explicit entry point. When tapped it first checks whether the user has ever submitted a rating for this show. If they have, the rating sheet opens unconditionally — there is no point gating a re-rate. If they have not rated yet, it checks `completedEpisodesCount` from the most recent `getShowRatingStats` response. Fewer than 3 completed episodes triggers the gate toast. Three or more opens `BottomSheetRating`.

Inside the sheet the user can optionally pick stars, optionally type a comment, and tap Submit. The component calls `POST /rate/` with only the filled-in fields, shows the "Submitted ✓" confirmation, and auto-closes after 1.5 seconds. On the backend side the upsert ensures this always produces exactly one `Rating` record per user+show.

---

## Edge Cases

| S.No | Edge Case | Behavior | Covered |
|------|-----------|----------|---------|
| 1 | Tap "Rated >" with < 3 completed episodes, never rated | Toast: "Please watch at least 3 episodes before rating." | Yes |
| 2 | Tap "Rated >" with 3+ completed episodes | Rating bottom sheet opens | Yes |
| 3 | Scroll ep 1 → 2 → 3 → 4 → 5 organically | Auto popup fires at ep 5 after 2 s | Yes |
| 4 | Jump directly to ep 5 from episode list (only 1 episode viewed in session) | No auto popup — `viewedCount < 5` guard prevents it | Yes |
| 5 | Rate via auto popup at ep 5, then tap "Rated >" with < 3 completed | Rating bottom sheet opens — `userHasRated === true` bypasses the gate | Yes |
| 6 | Rate at ep 4 via "Rated >", then scroll to ep 5 | Auto popup still fires — `popup_shown` check is independent of whether the user has rated | Yes |
| 7 | Show with 2 seasons | Auto popup fires once at ep 5 of each season (per-season episode numbering) — `popup_shown` is per-show so after rating in season 1 the popup will not re-fire in season 2 | Yes |
| 8 | User completes ep 7, 8, 9 (any 3 random) then taps "Rated >" | Bottom sheet opens — gate checks total `completed_episodes_count`, not specific episode numbers | Yes |
| 9 | Auto popup was shown for season 1, user revisits ep 5 of season 1 | No popup — `popup_shown === true` returned by backend; session dedup also prevents a second API call | Yes |
| 10 | User rates at ep 3 via "Rated >", then scrolls to ep 5 | Auto popup still fires — `popup_shown` is only set when the popup is shown, not when the user rates; rating status has no effect on popup logic | Yes |

---

## Performance & Optimisations

| Area | Technique |
|------|-----------|
| Aggregate stats query | `get_rating_statistics()` runs a single `.aggregate(Avg, Count)` query — never queries per-row to compute averages |
| Show list serializer | `average_rating` and `total_ratings` prefer annotated attributes already present on the queryset (from bulk list queries) and only fall back to direct queries as a safety net |
| Cache invalidation | `Rating.save()` busts `content_cache.invalidate_show_metadata` and `invalidate_show_all_caches` so updated averages propagate to cached list responses immediately |
| Session-level dedup | `ratingPopupCheckedThisSession` Set ensures the GET endpoint is called at most once per show per app session, even if the user scrolls past episode 5 multiple times |
| Module-level Map | `viewedEpisodesPerShow` lives outside the component so episode view history survives `VideoScreen` remounts within the same session |
| Non-blocking popup write | The `POST popup_shown=true` is fire-and-forget — the 2-second delay and the modal display are not awaited on the write completing |
| Lazy stats fetch | Rating stats are fetched only when the Episodes modal opens, not on screen mount |
| Pre-population on modal open | `ShowRatingModal` calls `getShowRatingStats` on open and pre-fills the star row and comment field with the user's existing data, preventing accidental blank overwrites |

---

## File Reference

### Backend

| File | What it Contains |
|------|-----------------|
| [backend/contents/models.py](../backend/contents/models.py) | `Rating` model — fields, `unique_together`, cache invalidation on `save()` |
| [backend/contents/migrations/0041_rating.py](../backend/contents/migrations/0041_rating.py) | Initial migration creating the `contents_rating` table |
| [backend/contents/serializers.py](../backend/contents/serializers.py) | `RatingCreateUpdateSerializer`; `average_rating` and `total_ratings` SerializerMethodFields in `ShowSerializer` |
| [backend/contents/views.py](../backend/contents/views.py) | `get_rating_statistics()` helper; `get_show_rating_stats` GET view; `rate_show` POST view |
| [backend/contents/urls.py](../backend/contents/urls.py) | URL patterns wiring both endpoints |
| [backend/contents/admin.py](../backend/contents/admin.py) | `RatingAdmin` — read-only registration, `has_add_permission` blocked |

### Frontend

| File | What it Contains |
|------|-----------------|
| [frontend/src/api/rating.ts](../frontend/src/api/rating.ts) | `getShowRatingStats` and `rateShow` API wrappers |
| [frontend/src/components/video/ShowRatingModal.tsx](../frontend/src/components/video/ShowRatingModal.tsx) | Centered overlay popup used by the auto-popup |
| [frontend/src/components/video/BottomSheetRating.tsx](../frontend/src/components/video/BottomSheetRating.tsx) | Bottom-sheet variant used by the Episodes modal |
| [frontend/src/screens/VideoScreen.tsx](../frontend/src/screens/VideoScreen.tsx) | Auto-popup trigger, session tracking maps, `ShowRatingModal` host |
| [frontend/src/components/video/EpisodesModalEnhanced.tsx](../frontend/src/components/video/EpisodesModalEnhanced.tsx) | "Rated >" gate logic, average rating display, `BottomSheetRating` host |
| [frontend/src/utils/languages/translationEn.json](../frontend/src/utils/languages/translationEn.json) | English strings (and equivalent `Kn`, `Ml`, `Ta`, `Te` files) |
