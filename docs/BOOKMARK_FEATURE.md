# Bookmark (Follow / My List) Feature – Flow Documentation

## 1. Overview

The Bookmark feature allows authenticated users to save (follow) shows they want to return to later. Bookmarked shows appear in the MyList screen under the Following tab. Bookmarks are show-level (users follow an entire show, not individual episodes), and each user-show pair is unique.

<table>
  <tr>
    <th align="center">Video Feed</th>
    <th align="center">MyList – Following</th>
    <th align="center">Synopsis</th>
  </tr>
  <tr>
    <td align="center"><img src="bookmark/bookmark-video-feed.png" width="250" alt="Bookmark from Video Feed" /></td>
    <td align="center"><img src="bookmark/bookmark-mylist-following.png" width="250" alt="MyList Following Tab" /></td>
    <td align="center"><img src="bookmark/bookmark-synopsis.png" width="250" alt="Synopsis – Add to My List" /></td>
  </tr>
</table>

## 2. Scope and Constraints

Bookmarks apply to active shows only. Shows in "Coming Soon" status cannot be bookmarked.

The feature supports add from Video Player, removal from MyList.

The UI uses optimistic updates: the state changes immediately, while the network request completes in the background.

## 3. Primary User Flows

### 3.1 Add or Remove Bookmark from Video Feed

1. User taps the bookmark action for a show from Video feed.
2. The app immediately updates the local bookmark state (optimistic update) and reflects the bookmarked state.
3. A background request is sent to create the bookmark on the server.
4. On success: the show is available in MyList > Following on next refresh.
5. On failure: the app rolls back the optimistic change and shows an error with an option to retry.

### 3.2 Removal from MyList

1. User opens MyList and navigates to the Following tab.
2. User can remove Saved Shows as one by one.

## 4. Entry Points in the App

Users can toggle bookmarks from multiple surfaces in the app. While the visual treatment differs per surface, all surfaces share the same underlying behavior: optimistic local update, background API call, and rollback on failure.

- Video player overlay controls
- Synopsis / episode details area
- Explore (trailers) experience
- MyList > Following (supports unbookmark)

## 5. Error Handling and Edge Cases

### 5.1 Authentication Required

Bookmark operations require an authenticated session. If the user is not authenticated, the server returns an authorization error, and the app displays a generic failure message. The app does not automatically redirect to login.

### 5.2 Duplicate Bookmark Requests

The add-bookmark API is idempotent. If a user attempts to bookmark a show that is already bookmarked, the server responds successfully and indicates the bookmark already existed. The UI remains in the bookmarked state.

### 5.3 Removing a Non-Existent Bookmark

If a user attempts to remove a bookmark that does not exist, the server may return a not-found response. The app should rollback any optimistic change and show an error.

### 5.4 Show No Longer Eligible

If a bookmarked show becomes inactive or is deleted, it is filtered out from the Following list response and may disappear from MyList on the next refresh.

## 6. API Reference

Base URL: `/api/user_progress/`

### 6.1 List Following Shows

```
GET /user_progress/following/shows/
```

Returns: `following[]` (bookmarked shows) and `trending[]` (top shows for discovery).

### 6.2 Add Bookmark

```
POST /user_progress/following/actions/add/
```

Request body: `{ "show_id": <number> }`

Responses: 201 (created) or 200 (already existed).

### 6.3 Remove Bookmark

```
DELETE /user_progress/following/actions/remove/{show_id}/
```

Response: 200 on success; may return 404 if not found/not in Following.

## 7. Key Files Reference

### 7.1 Backend

- `backend/user_progress/models.py` – SavedShow model
- `backend/user_progress/views.py` – Following list and action endpoints
- `backend/user_progress/serializers.py` – SavedShow and request serializers
- `backend/user_progress/urls.py` – Route registration
- `backend/core/cache/signals.py` – Cache invalidation on save/delete
- `backend/tests/integration/api/test_user_progress.py` – Integration test coverage

### 7.2 Frontend

- `frontend/src/api/mylist.ts` – API client for bookmark actions
- `frontend/src/contexts/ShowActionsContext.tsx` – Global bookmark state
- `frontend/src/hooks/useFollowing.ts` – Fetch Following list and manage cache
- `frontend/src/services/cache/MyListCacheService.ts` – Cache with optimistic updates
- `frontend/src/screens/MyListScreen.tsx` – MyList screen and Following tab
- `frontend/src/screens/VideoScreen.tsx` – Bookmark actions invoked from player
- `frontend/src/components/ExploreVideoItem.tsx` – Bookmark from Explore Trailers
- `frontend/src/components/video/SynopsisTab.tsx` – "Add to MyList" button in synopsis
