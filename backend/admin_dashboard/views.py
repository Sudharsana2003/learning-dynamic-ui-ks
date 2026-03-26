import json
import logging
import re
from datetime import timedelta

from django.contrib import messages
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.decorators import login_required
from django.core.paginator import Paginator
from django.db import IntegrityError, models, transaction
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from analytics.models import AnalyticsEvent
from analytics.services import AnalyticsService
from contents.bunny_stream_utils import BunnyStreamClient
from contents.models import Episode, Genre, Season, Show
from core.posthog_client import capture_event
from daily_checkin.models import CheckInHistory, CheckInRewardConfig, CheckInStreak
from language.models import Language
from rewards.models import RewardTask, UserRewardClaim
from user_management.models import CustomUser

from .permissions import (
    check_role_permission,
    requires_any_cms_role,
    requires_coin_admin,
    requires_coin_manager,
    requires_coin_permission,
    requires_coin_reader,
    requires_content_admin,
    requires_content_manager,
    requires_content_reader,
    requires_revenue_admin,
    requires_revenue_reader,
    requires_super_admin,
    requires_user_manager,
    requires_user_reader,
)

logger = logging.getLogger(__name__)


# Authentication Views


def dashboard_login(request):
    """
    Custom login view for admin dashboard only.
    Does NOT grant access to Django admin (/admin/).
    Requires allow_cms_login permission.
    Supports authentication via email only.
    """
    from .permissions import check_cms_access

    # Redirect if already logged in and has permissions
    if request.user.is_authenticated and check_cms_access(request.user):
        return redirect("admin_dashboard:dashboard_home")

    if request.method == "POST":
        email = request.POST.get("email")
        password = request.POST.get("password")
        remember_me = request.POST.get("remember_me")

        user = None

        # Authenticate via email only
        if email:
            try:
                # Find user by email
                user_obj = CustomUser.objects.get(email=email)
                # Try authenticating with the username
                user = authenticate(
                    request, username=user_obj.username, password=password
                )
            except CustomUser.DoesNotExist:
                user = None

        if user is not None:
            # Check if user has CMS access permission
            if check_cms_access(user):
                login(request, user)

                # Set session expiry based on remember_me
                if not remember_me:
                    # Session expires when browser closes
                    request.session.set_expiry(0)
                else:
                    # Session expires in 30 days
                    request.session.set_expiry(2592000)  # 30 days in seconds

                messages.success(
                    request, f"Welcome back, {user.full_name or user.email}!"
                )

                # Redirect to next URL or dashboard home
                next_url = request.POST.get("next") or request.GET.get("next")
                if next_url and next_url.startswith("/dashboard/"):
                    return redirect(next_url)
                return redirect("admin_dashboard:dashboard_home")
            else:
                messages.error(
                    request,
                    "You do not have CMS access permission. Please contact your administrator.",
                )
        else:
            messages.error(request, "Invalid email or password.")

    # Get next URL for redirect after login
    next_url = request.GET.get("next", "")

    return render(request, "admin_dashboard/login.html", {"next": next_url})


def dashboard_logout(request):
    """Logout from admin dashboard"""
    username = (
        request.user.full_name or request.user.username
        if request.user.is_authenticated
        else None
    )
    logout(request)

    if username:
        messages.success(
            request, f"You have been logged out successfully. Goodbye, {username}!"
        )
    else:
        messages.success(request, "You have been logged out successfully.")

    return redirect("admin_dashboard:dashboard_login")


@login_required
@requires_any_cms_role
def profile(request):
    """User profile page showing account info and permissions"""
    from .permissions import user_permissions

    user_roles = request.user.cms_roles.select_related("role").all()

    # Get permissions using the context processor
    permissions_context = user_permissions(request)

    context = {
        "user_roles": user_roles,
        "user_permissions": permissions_context.get("user_permissions", {}),
        "user_role": permissions_context.get("user_role", ""),
        "is_super_admin": permissions_context.get("is_super_admin", False),
    }

    return render(request, "admin_dashboard/profile.html", context)


@login_required
def change_password(request):
    """Change password for current user"""
    from django.contrib.auth import update_session_auth_hash
    from django.contrib.auth.forms import PasswordChangeForm

    if request.method == "POST":
        form = PasswordChangeForm(request.user, request.POST)
        if form.is_valid():
            user = form.save()
            # Keep the user logged in after password change
            update_session_auth_hash(request, user)
            messages.success(request, "Your password was successfully updated!")
            return redirect("admin_dashboard:profile")
        else:
            for error in form.errors.values():
                messages.error(request, error)
    else:
        form = PasswordChangeForm(request.user)

    return render(request, "admin_dashboard/change_password.html", {"form": form})


# Dashboard Views


@login_required
@requires_any_cms_role
def dashboard_home(request):
    """Main admin dashboard home page - accessible to all CMS roles"""
    # Get statistics
    total_shows = Show.objects.count()
    total_episodes = Episode.objects.count()
    active_episodes = Episode.objects.filter(is_active=True).count()
    # Count episodes processing on either provider
    from django.db.models import Q

    processing_episodes = (
        Episode.objects.filter(
            Q(cloudflare_processing_status__in=["pending", "uploading", "processing"])
            | Q(bunny_processing_status__in=["pending", "uploading", "processing"])
        )
        .distinct()
        .count()
    )

    # Video provider statistics
    cloudflare_episodes = Episode.objects.filter(
        cloudflare_video_id__isnull=False, cloudflare_processing_status="ready"
    ).count()
    bunny_episodes = Episode.objects.filter(
        bunny_video_id__isnull=False, bunny_processing_status="ready"
    ).count()
    no_video_episodes = Episode.objects.filter(
        Q(cloudflare_video_id__isnull=True)
        | Q(cloudflare_processing_status__in=["pending", "failed"]),
        Q(bunny_video_id__isnull=True)
        | Q(bunny_processing_status__in=["pending", "failed"]),
    ).count()

    # Recent episodes
    recent_episodes = Episode.objects.select_related("show").order_by("-created_at")[:5]

    # Language statistics
    languages = Language.objects.all()

    # Analytics data
    analytics_metrics = AnalyticsService.get_dashboard_metrics(days=30)

    # Real-time stats
    import json
    from datetime import timedelta

    from django.utils import timezone

    today_events = AnalyticsEvent.objects.filter(
        timestamp__date=timezone.now().date()
    ).count()

    online_users = (
        AnalyticsEvent.objects.filter(
            timestamp__gte=timezone.now() - timedelta(minutes=30)
        )
        .values("user")
        .distinct()
        .count()
    )

    context = {
        "total_shows": total_shows,
        "total_episodes": total_episodes,
        "active_episodes": active_episodes,
        "processing_episodes": processing_episodes,
        "cloudflare_episodes": cloudflare_episodes,
        "bunny_episodes": bunny_episodes,
        "no_video_episodes": no_video_episodes,
        "recent_episodes": recent_episodes,
        "languages": languages,
        "user_role": get_user_role(request.user),
        "analytics_metrics": analytics_metrics,
        "analytics_metrics_json": json.dumps(
            analytics_metrics
        ),  # Add JSON version for JavaScript
        "today_events": today_events,
        "online_users": online_users,
    }
    return render(request, "admin_dashboard/dashboard.html", context)


# Content Management Views


@login_required
@requires_content_reader
def show_list(request):
    """List all shows with search and filtering - Content Reader+ access"""
    shows = Show.objects.all().select_related("genre")

    # Enhanced search functionality - search across show names, episode names, genres, descriptions, and tags
    search_query = request.GET.get("search")
    if search_query and search_query.strip() and search_query.lower() != "none":
        from django.db.models import Q

        shows = shows.filter(
            Q(title__icontains=search_query)  # Show name
            | Q(description__icontains=search_query)  # Show description
            | Q(tags__icontains=search_query)  # Show tags
            | Q(episodes__title__icontains=search_query)  # Episode names
            | Q(genre__name__icontains=search_query)  # Genre name
        ).distinct()

    # Genre filter
    genre_filter = request.GET.get("genre")
    if genre_filter and genre_filter.strip():
        try:
            # Convert to integer for proper filtering
            genre_id = int(genre_filter)
            shows = shows.filter(genre_id=genre_id)
        except (ValueError, TypeError):
            # Invalid genre ID, ignore filter
            genre_filter = None

    # Pagination
    paginator = Paginator(shows, 20)
    page_number = request.GET.get("page")
    shows = paginator.get_page(page_number)

    genres = Genre.objects.all()

    context = {
        "shows": shows,
        "genres": genres,
        "search_query": search_query,
        "genre_filter": genre_filter,
        "user_role": get_user_role(request.user),
    }
    return render(request, "admin_dashboard/show_list.html", context)


@login_required
@requires_content_manager
def show_create(request):
    """Create new show with multi-language support - Content Manager+ access"""
    if request.method == "POST":
        try:
            with transaction.atomic():
                title = request.POST.get("title", "").strip()

                # Check for duplicate title (case-insensitive)
                if Show.objects.filter(title__iexact=title).exists():
                    messages.error(
                        request,
                        f'A show with the title "{title}" already exists. Please choose a different title.',
                    )
                    raise ValueError("Duplicate title")

                show = Show.objects.create(
                    # English (required)
                    title=title,
                    description=request.POST.get("description", "").strip() or None,
                    # Tamil translations (NULL if empty)
                    title_ta=request.POST.get("title_ta", "").strip() or None,
                    description_ta=request.POST.get("description_ta", "").strip()
                    or None,
                    # Telugu translations (NULL if empty)
                    title_te=request.POST.get("title_te", "").strip() or None,
                    description_te=request.POST.get("description_te", "").strip()
                    or None,
                    # Kannada translations (NULL if empty)
                    title_kn=request.POST.get("title_kn", "").strip() or None,
                    description_kn=request.POST.get("description_kn", "").strip()
                    or None,
                    # Malayalam translations (NULL if empty)
                    title_ml=request.POST.get("title_ml", "").strip() or None,
                    description_ml=request.POST.get("description_ml", "").strip()
                    or None,
                    # Other fields
                    genre_id=(
                        int(request.POST.get("genre"))
                        if request.POST.get("genre")
                        else None
                    ),
                    thumbnail=request.POST.get("thumbnail_url", "").strip() or None,
                    word_art=request.POST.get("word_art_url", "").strip() or None,
                    tags=request.POST.get("tags", "").strip() or "",
                    is_coming_soon=request.POST.get("is_coming_soon") == "on",
                )

                # Count how many languages have translations
                translation_count = sum(
                    [
                        bool(show.title_ta or show.description_ta),
                        bool(show.title_te or show.description_te),
                        bool(show.title_kn or show.description_kn),
                        bool(show.title_ml or show.description_ml),
                    ]
                )

                if translation_count > 0:
                    messages.success(
                        request,
                        f'Show "{show.title}" created with {translation_count + 1} language(s)!',
                    )
                else:
                    messages.success(
                        request, f'Show "{show.title}" created successfully!'
                    )
                    messages.info(request, "Tip: Add translations by editing the show.")

                return redirect("admin_dashboard:season_create", show_id=show.id)
        except ValueError:
            # Duplicate title error already shown via messages.error
            pass
        except IntegrityError as e:
            if "unique constraint" in str(e).lower() or "UNIQUE constraint" in str(e):
                error_msg = str(e)
                if "title_te" in error_msg:
                    field = "Telugu title"
                elif "title_ta" in error_msg:
                    field = "Tamil title"
                elif "title_kn" in error_msg:
                    field = "Kannada title"
                elif "title_ml" in error_msg:
                    field = "Malayalam title"
                else:
                    field = "title"
                messages.error(
                    request,
                    f"Duplicate {field} detected. Another show already has this value.",
                )
            else:
                messages.error(request, f"Error creating show: {str(e)}")
        except Exception as e:
            messages.error(request, f"Error creating show: {str(e)}")

    genres = Genre.objects.all()
    from django.conf import settings

    languages = settings.LANGUAGES

    context = {
        "genres": genres,
        "languages": languages,
        "user_role": get_user_role(request.user),
        "mode": "create",
    }
    return render(request, "admin_dashboard/show_form.html", context)


@login_required
@requires_content_admin
def show_edit(request, show_id):
    """
    Updates an existing show with multi-language content support.

    Validates title uniqueness and saves translated fields as NULL when empty
    to comply with UNIQUE constraints on optional translation fields.

    Requires Content Admin permission (Update operation).
    """
    show = get_object_or_404(Show, id=show_id)

    if request.method == "POST":
        try:
            with transaction.atomic():
                new_title = request.POST.get("title", "").strip()

                # Check for duplicate title (case-insensitive)
                duplicates = Show.objects.filter(title__iexact=new_title).exclude(
                    id=show.id
                )
                if duplicates.exists():
                    messages.error(
                        request,
                        f'A show with the title "{new_title}" already exists. Please choose a different title.',
                    )
                    raise ValueError("Duplicate title")

                show.title = new_title
                show.description = request.POST.get("description", "").strip() or None

                show.title_ta = request.POST.get("title_ta", "").strip() or None
                show.description_ta = (
                    request.POST.get("description_ta", "").strip() or None
                )

                show.title_te = request.POST.get("title_te", "").strip() or None
                show.description_te = (
                    request.POST.get("description_te", "").strip() or None
                )

                show.title_kn = request.POST.get("title_kn", "").strip() or None
                show.description_kn = (
                    request.POST.get("description_kn", "").strip() or None
                )

                show.title_ml = request.POST.get("title_ml", "").strip() or None
                show.description_ml = (
                    request.POST.get("description_ml", "").strip() or None
                )

                genre_id = request.POST.get("genre")
                show.genre_id = int(genre_id) if genre_id else None

                show.tags = request.POST.get("tags", "").strip() or ""
                show.is_coming_soon = request.POST.get("is_coming_soon") == "on"

                # Build list of fields to update
                update_fields = [
                    "title",
                    "description",
                    "title_ta",
                    "description_ta",
                    "title_te",
                    "description_te",
                    "title_kn",
                    "description_kn",
                    "title_ml",
                    "description_ml",
                    "genre_id",
                    "tags",
                    "is_coming_soon",
                ]

                thumbnail_url = request.POST.get("thumbnail_url", "").strip()
                if thumbnail_url:
                    show.thumbnail = thumbnail_url
                    update_fields.append("thumbnail")

                word_art_url = request.POST.get("word_art_url", "").strip()
                if word_art_url:
                    show.word_art = word_art_url
                    update_fields.append("word_art")

                show.save(update_fields=update_fields)

                messages.success(request, f'Show "{show.title}" updated successfully!')

                # Handle Save & Continue vs Save & Exit
                if "save_continue" in request.POST:
                    return redirect("admin_dashboard:show_edit", show_id=show.id)
                return redirect("admin_dashboard:show_detail", show_id=show.id)
        except ValueError:
            pass
        except IntegrityError as e:
            if "unique constraint" in str(e).lower() or "UNIQUE constraint" in str(e):
                error_msg = str(e)
                if "title_te" in error_msg:
                    field = "Telugu title"
                elif "title_ta" in error_msg:
                    field = "Tamil title"
                elif "title_kn" in error_msg:
                    field = "Kannada title"
                elif "title_ml" in error_msg:
                    field = "Malayalam title"
                else:
                    field = "title"
                messages.error(
                    request,
                    f"Duplicate {field} detected. Another show already has this value.",
                )
            else:
                messages.error(request, f"Error updating show: {str(e)}")
        except Exception as e:
            messages.error(request, f"Error updating show: {str(e)}")

    genres = Genre.objects.all()
    from django.conf import settings

    languages = settings.LANGUAGES

    context = {
        "show": show,
        "genres": genres,
        "languages": languages,
        "user_role": get_user_role(request.user),
        "mode": "edit",
    }
    return render(request, "admin_dashboard/show_form.html", context)


@login_required
@requires_content_manager
def toggle_show_active(request, show_id):
    """Toggle show active status - Content Manager+ access"""
    if request.method != "POST":
        return JsonResponse(
            {"success": False, "message": "Invalid request method"}, status=405
        )

    try:
        show = get_object_or_404(Show, id=show_id)

        # Toggle the is_active status
        show.is_active = not show.is_active
        show.save()

        status_text = "enabled" if show.is_active else "disabled"

        return JsonResponse(
            {
                "success": True,
                "is_active": show.is_active,
                "message": f'Show "{show.title}" has been {status_text} successfully.',
            }
        )
    except Show.DoesNotExist:
        return JsonResponse({"success": False, "message": "Show not found"}, status=404)
    except Exception as e:
        return JsonResponse({"success": False, "message": str(e)}, status=500)


@login_required
@requires_content_reader
def show_detail(request, show_id):
    """Show detail page with episodes - Content Reader+ access"""
    from contents.models import VideoStreamingSettings

    show = get_object_or_404(Show, id=show_id)

    seasons = show.seasons.all().order_by("number")
    selected_season_id = request.GET.get("season")
    episodes_qs = show.episodes.all()

    if selected_season_id:
        if selected_season_id == "no_season":
            episodes_qs = episodes_qs.filter(season__isnull=True)
        else:
            try:
                episodes_qs = episodes_qs.filter(season_id=int(selected_season_id))
            except (ValueError, TypeError):
                pass

    episodes_qs = episodes_qs.order_by("episode_number")

    # Get global default provider
    streaming_settings = VideoStreamingSettings.get_settings()
    global_default_provider = streaming_settings.default_provider

    # Debug: Log episode provider info
    for ep in episodes_qs[:5]:  # First 5 episodes
        logger.debug(
            f"Episode {ep.episode_number}: "
            f"cloudflare_video_id='{ep.cloudflare_video_id}' "
            f"(type: {type(ep.cloudflare_video_id)}), "
            f"bunny_video_id='{ep.bunny_video_id}' "
            f"(type: {type(ep.bunny_video_id)}), "
            f"cloudflare_status='{ep.cloudflare_processing_status}', "
            f"bunny_status='{ep.bunny_processing_status}', "
            f"is_active={ep.is_active}"
        )

    # Pagination for episodes
    paginator = Paginator(episodes_qs, 20)
    page_number = request.GET.get("page")
    episodes = paginator.get_page(page_number)

    context = {
        "show": show,
        "seasons": seasons,
        "selected_season_id": selected_season_id,
        "episodes": episodes,
        "user_role": get_user_role(request.user),
        "global_default_provider": global_default_provider,
    }
    return render(request, "admin_dashboard/show_detail.html", context)


@login_required
@requires_content_manager
def episode_create(request, show_id):
    """Create new episode for a show with multi-language support - Content Manager+ access"""
    show = get_object_or_404(Show, id=show_id)

    if request.method == "POST":
        try:
            with transaction.atomic():
                # Get season for episode number calculation
                season_id = request.POST.get("season")
                selected_season = None
                if season_id:
                    selected_season = Season.objects.filter(id=season_id).first()

                # Get next episode number based on season
                if selected_season:
                    last_episode = (
                        Episode.objects.filter(season=selected_season)
                        .order_by("episode_number")
                        .last()
                    )
                    next_number = (
                        (last_episode.episode_number + 1) if last_episode else 1
                    )
                else:
                    # Fallback to show-based if no season
                    last_episode = show.episodes.order_by("episode_number").last()
                    next_number = (
                        (last_episode.episode_number + 1) if last_episode else 1
                    )

                # Get and normalize inputs
                title = request.POST.get("title", "").strip()
                title_ta = request.POST.get("title_ta", "").strip() or None
                title_te = request.POST.get("title_te", "").strip() or None
                title_kn = request.POST.get("title_kn", "").strip() or None
                title_ml = request.POST.get("title_ml", "").strip() or None
                unlock_time = request.POST.get("unlock_time", "").strip() or None

                episode = Episode.objects.create(
                    show=show,
                    season_id=request.POST.get("season") or None,
                    # English (required)
                    title=title,
                    # Tamil translation
                    title_ta=title_ta,
                    # Telugu translation
                    title_te=title_te,
                    # Kannada translation
                    title_kn=title_kn,
                    # Malayalam translation
                    title_ml=title_ml,
                    # Other fields
                    episode_number=request.POST.get("episode_number", next_number),
                    coin_cost=int(request.POST.get("coin_cost", 0)),
                    unlock_time=unlock_time,
                    is_active=request.POST.get("is_active") == "on",
                )

                # Count translations
                translation_count = sum(
                    [
                        bool(episode.title_ta),
                        bool(episode.title_te),
                        bool(episode.title_kn),
                        bool(episode.title_ml),
                    ]
                )

                if translation_count > 0:
                    messages.success(
                        request,
                        f'Episode "{episode.title}" created with {translation_count + 1} language(s)!',
                    )
                else:
                    messages.success(
                        request, f'Episode "{episode.title}" created successfully!'
                    )

                # Track episode creation in PostHog
                capture_event(
                    "admin_episode_created",
                    request.user.id,
                    {
                        "episode_id": episode.id,
                        "episode_title": episode.title,
                        "show_id": show.id,
                        "show_name": show.title,
                        "episode_number": episode.episode_number,
                        "coin_cost": episode.coin_cost,
                        "translations_count": translation_count,
                        "has_translations": translation_count > 0,
                    },
                )

                return redirect("admin_dashboard:episode_detail", episode_id=episode.id)
        except IntegrityError as e:
            if "unique constraint" in str(e).lower() or "UNIQUE constraint" in str(e):
                episode_title = request.POST.get("title")
                episode_number = request.POST.get("episode_number")

                # Check which constraint was violated
                if "title" in str(e):
                    messages.error(
                        request,
                        f'An episode with the title "{episode_title}" already exists in "{show.title}". '
                        f"Episode titles must be unique within each show. Please choose a different title.",
                    )
                elif "episode_number" in str(e):
                    season_name = (
                        selected_season.title if selected_season else show.title
                    )
                    messages.error(
                        request,
                        f'Episode number {episode_number} already exists in "{season_name}". '
                        f"Please choose a different episode number for this season.",
                    )
                else:
                    messages.error(
                        request,
                        f'An episode with these details already exists in "{show.title}". '
                        f"Please check the title and episode number.",
                    )
            else:
                messages.error(request, f"Error creating episode: {str(e)}")
        except Exception as e:
            messages.error(request, f"Error creating episode: {str(e)}")

    # Get next episode number for default
    last_episode = show.episodes.order_by("episode_number").last()
    next_number = (last_episode.episode_number + 1) if last_episode else 1

    from django.conf import settings

    # Get all active seasons for this show
    seasons = show.seasons.filter(is_active=True).order_by("number")

    languages = settings.LANGUAGES

    context = {
        "show": show,
        "next_episode_number": next_number,
        "seasons": seasons,
        "languages": languages,
        "user_role": get_user_role(request.user),
        "mode": "create",
    }
    return render(request, "admin_dashboard/episode_form.html", context)


@login_required
@requires_content_admin
def episode_edit(request, episode_id):
    """Edit existing episode with multi-language support - Content Admin only (Update operation)"""
    episode = get_object_or_404(Episode, id=episode_id)
    show = episode.show

    if request.method == "POST":
        try:
            with transaction.atomic():
                # Get and normalize inputs
                new_title = request.POST.get("title", "").strip()
                new_episode_number = request.POST.get("episode_number")

                # Check for duplicate title within the same show
                title_duplicates = Episode.objects.filter(
                    show=show, title=new_title
                ).exclude(id=episode.id)

                if title_duplicates.exists():
                    messages.error(
                        request,
                        f'An episode with the title "{new_title}" already exists in "{show.title}". '
                        f"Episode titles must be unique within each show. Please choose a different title.",
                    )
                    raise ValueError("Duplicate title")

                # Check for duplicate episode number within the same season
                # (mirrors the unique_together constraint: season + episode_number)
                new_season_id = request.POST.get("season") or None
                number_duplicates = Episode.objects.filter(
                    season_id=new_season_id, episode_number=new_episode_number
                ).exclude(id=episode.id)

                if number_duplicates.exists():
                    if new_season_id:
                        from contents.models import Season as SeasonModel

                        season_obj = SeasonModel.objects.filter(
                            id=new_season_id
                        ).first()
                        location_name = season_obj.title if season_obj else show.title
                    else:
                        location_name = show.title
                    messages.error(
                        request,
                        f'Episode number {new_episode_number} already exists in "{location_name}". '
                        f"Please choose a different episode number.",
                    )
                    raise ValueError("Duplicate episode number")

                # English (required)
                episode.title = new_title

                # Tamil translation
                episode.title_ta = request.POST.get("title_ta", "").strip() or None

                # Telugu translation
                episode.title_te = request.POST.get("title_te", "").strip() or None

                # Kannada translation
                episode.title_kn = request.POST.get("title_kn", "").strip() or None

                # Malayalam translation
                episode.title_ml = request.POST.get("title_ml", "").strip() or None

                # Other fields
                episode.episode_number = new_episode_number
                episode.coin_cost = int(request.POST.get("coin_cost", 0))
                unlock_time = request.POST.get("unlock_time", "").strip() or None
                episode.unlock_time = unlock_time
                episode.season_id = request.POST.get("season") or None
                episode.is_active = request.POST.get("is_active") == "on"

                episode.save(
                    update_fields=[
                        "title",
                        "title_ta",
                        "title_te",
                        "title_kn",
                        "title_ml",
                        "episode_number",
                        "coin_cost",
                        "unlock_time",
                        "season_id",
                        "is_active",
                    ]
                )

                messages.success(
                    request, f'Episode "{episode.title}" updated successfully!'
                )

                # Handle Save & Continue vs Save & Exit
                if "save_continue" in request.POST:
                    return redirect(
                        "admin_dashboard:episode_edit", episode_id=episode.id
                    )
                return redirect("admin_dashboard:episode_detail", episode_id=episode.id)
        except ValueError:
            # Pre-save validation failed, error message already set
            pass
        except IntegrityError as e:
            if "unique constraint" in str(e).lower() or "UNIQUE constraint" in str(e):
                episode_title = request.POST.get("title")
                episode_number = request.POST.get("episode_number")

                # Check which constraint was violated
                if "title" in str(e):
                    messages.error(
                        request,
                        f'An episode with the title "{episode_title}" already exists in "{show.title}". '
                        f"Episode titles must be unique within each show. Please choose a different title.",
                    )
                elif "episode_number" in str(e):
                    messages.error(
                        request,
                        f'Episode number {episode_number} already exists in "{show.title}". '
                        f"Please choose a different episode number.",
                    )
                else:
                    messages.error(
                        request,
                        f'An episode with these details already exists in "{show.title}". '
                        f"Please check the title and episode number.",
                    )
            else:
                messages.error(request, f"Error updating episode: {str(e)}")
        except Exception as e:
            messages.error(request, f"Error updating episode: {str(e)}")

    # Get all active seasons for this show
    seasons = show.seasons.filter(is_active=True).order_by("number")

    from django.conf import settings

    languages = settings.LANGUAGES

    context = {
        "episode": episode,
        "show": show,
        "seasons": seasons,
        "languages": languages,
        "user_role": get_user_role(request.user),
        "mode": "edit",
    }
    return render(request, "admin_dashboard/episode_form.html", context)


@login_required
@requires_content_manager
def get_next_episode_number_ajax(request):
    """AJAX endpoint to get next episode number for a season - Content Manager+ access"""
    if request.method != "GET":
        return JsonResponse({"error": "Only GET requests allowed"}, status=405)

    season_id = request.GET.get("season_id")

    if not season_id:
        return JsonResponse({"error": "season_id is required"}, status=400)

    try:
        season = Season.objects.get(id=season_id)

        # Get the last episode number in this season
        last_episode = (
            Episode.objects.filter(season=season).order_by("-episode_number").first()
        )

        next_episode_number = last_episode.episode_number + 1 if last_episode else 1

        return JsonResponse(
            {
                "success": True,
                "next_episode_number": next_episode_number,
                "season_title": season.title,
                "season_number": season.number,
            }
        )

    except Season.DoesNotExist:
        return JsonResponse({"error": "Season not found"}, status=404)
    except Exception as e:
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_content_reader
def season_list(request, show_id):
    """List all seasons for a show - Content Reader+ access"""
    show = get_object_or_404(Show, id=show_id)
    seasons = show.seasons.all().order_by("number")

    context = {
        "show": show,
        "seasons": seasons,
        "user_role": get_user_role(request.user),
    }
    return render(request, "admin_dashboard/season_list.html", context)


@login_required
@requires_content_manager
def season_create(request, show_id):
    """Create new season for a show - Content Manager+ access"""
    show = get_object_or_404(Show, id=show_id)

    if request.method == "POST":
        try:
            with transaction.atomic():
                season_number = request.POST.get("season_number", "").strip()
                title = request.POST.get("title", "").strip()
                description = request.POST.get("description", "").strip()
                is_active = request.POST.get("is_active") == "on"

                if not season_number:
                    messages.error(request, "Season number is required.")
                    raise ValueError("Missing season number")

                season_number = int(season_number)

                if Season.objects.filter(show=show, number=season_number).exists():
                    messages.error(
                        request,
                        f'Season {season_number} already exists for "{show.title}". '
                        f"Please choose a different season number.",
                    )
                    raise ValueError("Duplicate season number")

                season = Season.objects.create(
                    show=show,
                    number=season_number,
                    title=title,
                    description=description,
                    is_active=is_active,
                )

                messages.success(
                    request,
                    f'Season {season.number} "{season.title}" created successfully!',
                )

                capture_event(
                    "admin_season_created",
                    request.user.id,
                    {
                        "season_id": season.id,
                        "season_number": season.number,
                        "season_title": season.title,
                        "show_id": show.id,
                        "show_name": show.title,
                        "is_active": season.is_active,
                    },
                )

                return redirect("admin_dashboard:show_detail", show_id=show.id)

        except ValueError:
            pass
        except IntegrityError as e:
            if "unique constraint" in str(e).lower():
                messages.error(
                    request,
                    f'Season {season_number} already exists in "{show.title}". '
                    f"Please choose a different season number.",
                )
            else:
                messages.error(request, f"Error creating season: {str(e)}")
        except Exception as e:
            messages.error(request, f"Error creating season: {str(e)}")

    last_season = show.seasons.order_by("number").last()
    next_season_number = (last_season.number + 1) if last_season else 1

    context = {
        "show": show,
        "next_season_number": next_season_number,
        "user_role": get_user_role(request.user),
        "mode": "create",
    }
    return render(request, "admin_dashboard/season_form.html", context)


@login_required
@requires_content_manager
def season_edit(request, show_id, season_id):
    show = get_object_or_404(Show, id=show_id)
    season = get_object_or_404(Season, id=season_id, show=show)

    if request.method == "POST":
        try:
            with transaction.atomic():
                new_number = int(request.POST.get("season_number", season.number))
                title = request.POST.get("title", "").strip()
                description = request.POST.get("description", "").strip()
                is_active = request.POST.get("is_active") == "on"

                if new_number != season.number:
                    if Season.objects.filter(show=show, number=new_number).exists():
                        messages.error(
                            request,
                            f'Season {new_number} already exists for "{show.title}". '
                            f"Please choose a different season number.",
                        )
                        raise ValueError("Duplicate season number")

                season.number = new_number
                season.title = title
                season.description = description
                season.is_active = is_active
                season.save()

                messages.success(
                    request,
                    f'Season {season.number} "{season.title}" updated successfully!',
                )

                capture_event(
                    "admin_season_updated",
                    request.user.id,
                    {
                        "season_id": season.id,
                        "season_number": season.number,
                        "season_title": season.title,
                        "show_id": show.id,
                        "show_name": show.title,
                        "is_active": season.is_active,
                    },
                )

                return redirect("admin_dashboard:show_detail", show_id=show.id)

        except ValueError:
            pass
        except IntegrityError as e:
            if "unique constraint" in str(e).lower():
                messages.error(
                    request,
                    f'Season {new_number} already exists in "{show.title}". '
                    f"Please choose a different season number.",
                )
            else:
                messages.error(request, f"Error updating season: {str(e)}")
        except Exception as e:
            messages.error(request, f"Error updating season: {str(e)}")

    context = {
        "show": show,
        "season": season,
        "user_role": get_user_role(request.user),
        "mode": "edit",
    }
    return render(request, "admin_dashboard/season_form.html", context)


@login_required
@requires_content_manager
def season_toggle_active(request, season_id):
    """Toggle season active status - Content Manager+ access"""
    if request.method != "POST":
        return JsonResponse(
            {"success": False, "message": "Invalid request method"}, status=405
        )

    try:
        season = get_object_or_404(Season, id=season_id)

        season.is_active = not season.is_active
        season.save()

        status_text = "activated" if season.is_active else "deactivated"

        capture_event(
            "admin_season_toggled",
            request.user.id,
            {
                "season_id": season.id,
                "season_number": season.number,
                "season_title": season.title,
                "show_id": season.show.id,
                "show_name": season.show.title,
                "is_active": season.is_active,
            },
        )

        return JsonResponse(
            {
                "success": True,
                "is_active": season.is_active,
                "message": f'Season {season.number} "{season.title}" has been {status_text} successfully.',
            }
        )
    except Season.DoesNotExist:
        return JsonResponse(
            {"success": False, "message": "Season not found"}, status=404
        )
    except Exception as e:
        return JsonResponse({"success": False, "message": str(e)}, status=500)


@login_required
@requires_content_reader
def episode_detail(request, episode_id):
    """
    Episode detail page with multi-provider video upload and audio tracks.
    Supports Cloudflare Stream and Bunny CDN with per-language videos.
    All languages from database are automatically shown - no manual add/remove.
    Content Reader+ access
    """
    from django.contrib import messages as django_messages

    # Clear any stale messages from previous actions
    storage = django_messages.get_messages(request)
    storage.used = True

    episode = get_object_or_404(Episode, id=episode_id)

    # Get languages with audio support and build track data for each
    all_languages = Language.objects.filter(is_audio_supported=True).order_by("name")
    audio_tracks = []

    for language in all_languages:
        lang_code = language.code

        # Get video IDs and statuses for this language
        cloudflare_video_id = episode.get_language_video_id(lang_code, "cloudflare")
        bunny_video_id = episode.get_language_video_id(lang_code, "bunny")
        cloudflare_status = episode.get_language_status(lang_code, "cloudflare")
        bunny_status = episode.get_language_status(lang_code, "bunny")
        is_default = episode.is_language_default(lang_code)

        # Determine current status based on primary provider
        if episode.primary_provider == "bunny":
            current_status = bunny_status if bunny_video_id else cloudflare_status
            current_video_id = bunny_video_id or cloudflare_video_id
        else:
            current_status = cloudflare_status if cloudflare_video_id else bunny_status
            current_video_id = cloudflare_video_id or bunny_video_id

        # Build track dict (mimics old structure for template compatibility)
        track = {
            "id": f"{episode.id}_{lang_code}",
            "language": language,
            "cloudflare_video_id": cloudflare_video_id,
            "bunny_video_id": bunny_video_id,
            "cloudflare_processing_status": cloudflare_status,
            "bunny_processing_status": bunny_status,
            "is_default": is_default,
            "processing_status": current_status,
            "current_video_id": current_video_id,
            "is_ready": current_status == "ready",
        }
        audio_tracks.append(track)

    # Subtitle language options per audio language
    subtitle_options_map = {
        "ta": [
            {"code": "ta", "label": "Tamil"},
            {"code": "tae", "label": "Tanglish"},
        ],
        "hi": [
            {"code": "hi", "label": "Hindi"},
            {"code": "hie", "label": "Hinglish"},
        ],
        "te": [
            {"code": "te", "label": "Telugu"},
            {"code": "tee", "label": "Tenglish"},
        ],
        "kn": [
            {"code": "kn", "label": "Kannada"},
            {"code": "kne", "label": "Kanglish"},
        ],
        "ml": [
            {"code": "ml", "label": "Malayalam"},
            {"code": "mle", "label": "Manglish"},
        ],
        "bn": [
            {"code": "bn", "label": "Bengali"},
            {"code": "bne", "label": "Banglish"},
        ],
    }

    # Load subtitles for this episode
    from contents.models import EpisodeSubtitle

    episode_subtitles = EpisodeSubtitle.objects.filter(
        episode=episode, is_active=True
    ).select_related("audio_language")

    episode_level_subs = []
    track_subs = {}  # keyed by audio language code
    for sub in episode_subtitles:
        sub_data = {
            "id": sub.id,
            "subtitle_language_code": sub.subtitle_language_code,
            "subtitle_label": sub.subtitle_label,
            "cloudflare_uploaded": sub.cloudflare_uploaded,
            "bunny_uploaded": sub.bunny_uploaded,
            "provider_sync_status": sub.provider_sync_status,
            "has_backup": bool(sub.vtt_backup),
        }
        if sub.is_episode_level:
            episode_level_subs.append(sub_data)
        else:
            lang_code = sub.audio_language.code
            track_subs.setdefault(lang_code, []).append(sub_data)

    # Build unified subtitle list per track: English (episode-level) + audio-specific
    # English appears in every track; check if it's uploaded via episode_level_subs
    en_sub = next(
        (s for s in episode_level_subs if s["subtitle_language_code"] == "en"), None
    )

    for track in audio_tracks:
        lang_code = track["language"].code
        track_specific_subs = track_subs.get(lang_code, [])
        uploaded_codes = {s["subtitle_language_code"] for s in track_specific_subs}

        # Build full subtitle slot list for this track
        # English (shared/episode-level) always first
        all_options = [{"code": "en", "label": "English", "is_episode_level": True}]
        # Then audio-specific options
        for opt in subtitle_options_map.get(lang_code, []):
            all_options.append({**opt, "is_episode_level": False})

        # Build final list with upload status
        subtitle_rows = []
        for opt in all_options:
            code = opt["code"]
            if opt["is_episode_level"] and en_sub:
                # English uploaded at episode level — show sync status for this track
                sync = en_sub.get("provider_sync_status", {}).get(lang_code, {})
                subtitle_rows.append(
                    {
                        **en_sub,
                        "is_episode_level": True,
                        "cf_synced_here": sync.get("cloudflare", False),
                        "bunny_synced_here": sync.get("bunny", False),
                        "uploaded": True,
                    }
                )
            elif code in uploaded_codes:
                existing = next(
                    s
                    for s in track_specific_subs
                    if s["subtitle_language_code"] == code
                )
                subtitle_rows.append(
                    {**existing, "is_episode_level": False, "uploaded": True}
                )
            else:
                subtitle_rows.append(
                    {
                        "subtitle_language_code": code,
                        "subtitle_label": opt["label"],
                        "is_episode_level": opt["is_episode_level"],
                        "uploaded": False,
                    }
                )

        track["subtitle_rows"] = subtitle_rows

    context = {
        "episode": episode,
        "audio_tracks": audio_tracks,
        "all_languages": all_languages,
        "user_role": get_user_role(request.user),
    }

    # Use new multi-provider template
    return render(request, "admin_dashboard/episode_video_management.html", context)


# Video Upload Views


@login_required
@requires_content_manager
@csrf_exempt
@require_http_methods(["POST"])
def generate_upload_url(request, episode_id):
    """Generate Cloudflare upload URL for episode video - Content Manager+ access"""
    episode = get_object_or_404(Episode, id=episode_id)

    try:
        result = episode.generate_upload_url()
        if result["success"]:
            return JsonResponse(
                {
                    "success": True,
                    "video_id": result["video_id"],
                    "upload_url": result["upload_url"],
                    "message": result["message"],
                }
            )
        else:
            return JsonResponse(
                {"success": False, "error": result["error"]}, status=400
            )
    except Exception as e:
        logger.error(f"Error generating upload URL for episode {episode_id}: {str(e)}")
        return JsonResponse(
            {"success": False, "error": "Failed to generate upload URL"}, status=500
        )


@login_required
@requires_content_manager
@csrf_exempt
@require_http_methods(["POST"])
def upload_from_url(request, episode_id):
    """
    Upload video from public URL (Google Drive, Dropbox, etc.) - Content Manager+ access.

    Cloudflare downloads the video from the provided URL. Ideal for large files
    stored in cloud services. The URL must be publicly accessible.
    """
    episode = get_object_or_404(Episode, id=episode_id)

    try:
        request_data = json.loads(request.body) if request.body else {}
        video_url = request_data.get("video_url", "").strip()

        if not video_url:
            return JsonResponse(
                {"success": False, "error": "Video URL is required"}, status=400
            )

        logger.info(f"Uploading from URL for episode {episode_id}: {video_url}")

        # Use CloudflareStreamClient to upload from URL
        from contents.cloudflare_utils import CloudflareStreamClient

        client = CloudflareStreamClient()

        # Prepare metadata for Cloudflare
        metadata = {
            "episode_id": str(episode.id),
            "episode_number": str(episode.episode_number),
            "source": "url_upload",
            "source_url": video_url,
        }

        if episode.show:
            metadata["show_id"] = str(episode.show.id)
            metadata["show_title"] = episode.show.title

        response = client.upload_from_url(
            video_url=video_url, meta=metadata, require_signed_urls=True
        )

        if response.success:
            # Update episode with new video ID
            episode.cloudflare_video_id = response.data["video_id"]
            episode.cloudflare_processing_status = "processing"
            episode.save(
                update_fields=["cloudflare_video_id", "cloudflare_processing_status"]
            )

            logger.info(
                f"URL upload initiated for episode {episode_id}, video_id: {response.data['video_id']}"
            )

            # Track video upload in PostHog
            capture_event(
                "admin_video_uploaded",
                request.user.id,
                {
                    "episode_id": episode.id,
                    "episode_title": episode.title,
                    "show_name": episode.show.title if episode.show else "Unknown",
                    "video_id": response.data["video_id"],
                    "upload_method": "url",
                    "source_url": video_url[:100],  # Truncate for privacy
                },
            )

            return JsonResponse(
                {
                    "success": True,
                    "video_id": response.data["video_id"],
                    "status": response.data.get("status", "queued"),
                    "message": "Video upload from URL initiated. Cloudflare is downloading the video.",
                    "recommended_for": "Large files from cloud storage (any size)",
                }
            )
        else:
            return JsonResponse(
                {
                    "success": False,
                    "error": response.error or "Failed to upload from URL",
                },
                status=400,
            )

    except json.JSONDecodeError:
        return JsonResponse(
            {"success": False, "error": "Invalid JSON in request body"}, status=400
        )
    except Exception as e:
        logger.error(f"Error uploading from URL for episode {episode_id}: {str(e)}")
        return JsonResponse(
            {"success": False, "error": f"Failed to upload from URL: {str(e)}"},
            status=500,
        )


# Bunny CDN Video Upload Views


@login_required
@requires_content_manager
@csrf_exempt
@require_http_methods(["POST"])
def generate_bunny_tus_upload(request, episode_id):
    """Generate Bunny CDN TUS resumable upload configuration - Content Manager+ access"""
    episode = get_object_or_404(Episode, id=episode_id)

    try:
        result = episode.generate_bunny_tus_upload()
        if result["success"]:
            return JsonResponse(
                {
                    "success": True,
                    "video_id": result["video_id"],
                    "upload_type": result["upload_type"],
                    "tus_endpoint": result["tus_endpoint"],
                    "upload_url": result["upload_url"],  # For compatibility
                    "headers": result["headers"],
                    "metadata": result["metadata"],
                    "expiration_time": result["expiration_time"],
                    "expires_in": result["expires_in"],
                    "message": result["message"],
                }
            )
        else:
            return JsonResponse(
                {"success": False, "error": result["error"]}, status=400
            )
    except Exception as e:
        logger.error(
            f"Error generating Bunny TUS upload for episode {episode_id}: {str(e)}"
        )
        return JsonResponse(
            {"success": False, "error": "Failed to generate TUS upload configuration"},
            status=500,
        )


@login_required
@requires_content_manager
@csrf_exempt
@require_http_methods(["POST"])
def bunny_upload_from_url(request, episode_id):
    """
    Upload video to Bunny CDN from public URL - Content Manager+ access.

    Bunny downloads the video from the provided URL. Ideal for large files
    stored in cloud services. The URL must be publicly accessible.
    """
    episode = get_object_or_404(Episode, id=episode_id)

    try:
        request_data = json.loads(request.body) if request.body else {}
        video_url = request_data.get("video_url", "").strip()

        if not video_url:
            return JsonResponse(
                {"success": False, "error": "Video URL is required"}, status=400
            )

        logger.info(
            f"Uploading to Bunny CDN from URL for episode {episode_id}: {video_url}"
        )

        # Use BunnyStreamClient to upload from URL
        client = BunnyStreamClient()

        # Prepare metadata for Bunny CDN
        metadata = {
            "episode_id": str(episode.id),
            "episode_number": str(episode.episode_number),
            "source": "url_upload",
            "source_url": video_url,
        }

        if episode.show:
            metadata["show_id"] = str(episode.show.id)
            metadata["show_title"] = episode.show.title

        response = client.upload_from_url(video_url=video_url, meta=metadata)

        if response.success:
            # Update episode with new video ID
            episode.bunny_video_id = response.data["video_id"]
            episode.bunny_processing_status = "processing"
            episode.save(update_fields=["bunny_video_id", "bunny_processing_status"])

            logger.info(
                f"Bunny CDN URL upload initiated for episode {episode_id}, video_id: {response.data['video_id']}"
            )

            # Track video upload in PostHog
            capture_event(
                "admin_video_uploaded",
                request.user.id,
                {
                    "episode_id": episode.id,
                    "episode_title": episode.title,
                    "show_name": episode.show.title if episode.show else "Unknown",
                    "video_id": response.data["video_id"],
                    "upload_method": "url",
                    "provider": "bunny",
                    "source_url": video_url[:100],  # Truncate for privacy
                },
            )

            return JsonResponse(
                {
                    "success": True,
                    "video_id": response.data["video_id"],
                    "status": response.data.get("status", "queued"),
                    "provider": "bunny",
                    "message": "Video upload from URL initiated. Bunny CDN is downloading the video.",
                    "recommended_for": "Large files from cloud storage (any size)",
                }
            )
        else:
            return JsonResponse(
                {
                    "success": False,
                    "error": response.error or "Failed to upload from URL",
                },
                status=400,
            )

    except json.JSONDecodeError:
        return JsonResponse(
            {"success": False, "error": "Invalid JSON in request body"}, status=400
        )
    except Exception as e:
        logger.error(
            f"Error uploading to Bunny CDN from URL for episode {episode_id}: {str(e)}"
        )
        return JsonResponse(
            {"success": False, "error": f"Failed to upload from URL: {str(e)}"},
            status=500,
        )


@login_required
@requires_content_reader
@csrf_exempt
@require_http_methods(["POST"])
def generate_bunny_preview_url(request, episode_id):
    """Generate Bunny CDN preview URL for admin video playback - Content Reader+ access"""
    episode = get_object_or_404(Episode, id=episode_id)

    # Admin preview check: video must be ready but doesn't need to be active
    if not episode.bunny_video_id or episode.bunny_processing_status != "ready":
        return JsonResponse(
            {
                "success": False,
                "error": "Video not ready for preview",
                "status": episode.bunny_processing_status,
            },
            status=400,
        )

    try:
        client = BunnyStreamClient()

        # Generate signed streaming URL for admin preview
        stream_url = client.create_signed_url(
            video_id=episode.bunny_video_id, expires_in=3600  # 1 hour for admin preview
        )

        if stream_url:
            # Track admin preview access
            capture_event(
                "admin_video_previewed",
                request.user.id,
                {
                    "episode_id": episode.id,
                    "episode_title": episode.title,
                    "show_name": episode.show.title if episode.show else "Unknown",
                    "video_id": episode.bunny_video_id,
                    "provider": "bunny",
                },
            )

            return JsonResponse(
                {
                    "success": True,
                    "stream_url": stream_url,
                    "provider": "bunny",
                    "message": "Preview URL generated successfully",
                }
            )
        else:
            return JsonResponse(
                {"success": False, "error": "Failed to generate preview URL"},
                status=500,
            )

    except Exception as e:
        logger.error(
            f"Error generating Bunny preview URL for episode {episode_id}: {str(e)}"
        )
        return JsonResponse(
            {"success": False, "error": f"Failed to generate preview URL: {str(e)}"},
            status=500,
        )


@login_required
@requires_content_reader
@csrf_exempt
@require_http_methods(["POST"])
def refresh_bunny_status(request, episode_id):
    """Refresh video processing status from Bunny CDN - Content Reader+ access"""
    episode = get_object_or_404(Episode, id=episode_id)

    if not episode.bunny_video_id:
        return JsonResponse(
            {"success": False, "error": "No Bunny video ID found"}, status=400
        )

    try:
        # Use the episode's refresh method
        status_updated = episode.refresh_bunny_status()

        if status_updated:
            return JsonResponse(
                {
                    "success": True,
                    "status": episode.bunny_processing_status,
                    "provider": "bunny",
                    "message": "Status updated successfully",
                }
            )
        else:
            return JsonResponse(
                {
                    "success": True,
                    "status": episode.bunny_processing_status,
                    "provider": "bunny",
                    "message": "Status already up to date",
                }
            )

    except Exception as e:
        logger.error(
            f"Error refreshing Bunny status for episode {episode_id}: {str(e)}"
        )
        return JsonResponse(
            {"success": False, "error": f"Failed to refresh status: {str(e)}"},
            status=500,
        )


@login_required
@requires_content_manager
@csrf_exempt
@require_http_methods(["POST"])
def update_bunny_status(request, episode_id):
    """Update Bunny CDN processing status manually - Content Manager+ access"""
    episode = get_object_or_404(Episode, id=episode_id)

    try:
        request_data = json.loads(request.body) if request.body else {}
        new_status = request_data.get("status", "").strip()
        video_id = request_data.get("video_id", "").strip()

        if not new_status:
            return JsonResponse(
                {"success": False, "error": "Status is required"}, status=400
            )

        # Validate status
        valid_statuses = ["pending", "uploading", "processing", "ready", "failed"]
        if new_status not in valid_statuses:
            return JsonResponse(
                {
                    "success": False,
                    "error": f'Invalid status. Must be one of: {", ".join(valid_statuses)}',
                },
                status=400,
            )

        # Update bunny video ID if provided
        if video_id and not episode.bunny_video_id:
            episode.bunny_video_id = video_id

        # Get current status before updating
        old_status = episode.bunny_processing_status

        # Always clear bunny_video_id when resetting to pending (retry scenario)
        clear_video_id = False
        if new_status == "pending" and episode.bunny_video_id:
            episode.bunny_video_id = None
            clear_video_id = True

        # Update status
        episode.bunny_processing_status = new_status

        # Update legacy field if Bunny is the primary provider
        if episode.primary_provider == "bunny":
            episode.processing_status = new_status

        # Save changes
        update_fields = ["bunny_processing_status"]
        if video_id and not episode.bunny_video_id:
            update_fields.append("bunny_video_id")
        if clear_video_id:
            update_fields.append("bunny_video_id")
        if episode.primary_provider == "bunny":
            update_fields.append("processing_status")

        episode.save(update_fields=update_fields)

        logger.info(
            f"Episode {episode_id} Bunny status updated: {old_status} -> {new_status}"
        )

        return JsonResponse(
            {
                "success": True,
                "status": new_status,
                "old_status": old_status,
                "provider": "bunny",
                "message": f"Status updated from {old_status} to {new_status}",
            }
        )

    except json.JSONDecodeError:
        return JsonResponse(
            {"success": False, "error": "Invalid JSON data"}, status=400
        )
    except Exception as e:
        logger.error(f"Error updating Bunny status for episode {episode_id}: {str(e)}")
        return JsonResponse(
            {"success": False, "error": f"Failed to update status: {str(e)}"},
            status=500,
        )


@login_required
@requires_content_manager
@csrf_exempt
@require_http_methods(["POST"])
def update_cloudflare_status(request, episode_id):
    """Update Cloudflare processing status manually - Content Manager+ access"""
    episode = get_object_or_404(Episode, id=episode_id)

    try:
        request_data = json.loads(request.body) if request.body else {}
        new_status = request_data.get("status", "").strip()
        video_id = request_data.get("video_id", "").strip()

        if not new_status:
            return JsonResponse(
                {"success": False, "error": "Status is required"}, status=400
            )

        # Validate status
        valid_statuses = ["pending", "uploading", "processing", "ready", "failed"]
        if new_status not in valid_statuses:
            return JsonResponse(
                {
                    "success": False,
                    "error": f'Invalid status. Must be one of: {", ".join(valid_statuses)}',
                },
                status=400,
            )

        # Update cloudflare video ID if provided
        if video_id and not episode.cloudflare_video_id:
            episode.cloudflare_video_id = video_id

        # Get current status before updating
        old_status = episode.cloudflare_processing_status

        # Clear video ID when resetting failed video to pending (retry scenario)
        clear_video_id = False
        if (
            old_status == "failed"
            and new_status == "pending"
            and episode.cloudflare_video_id
        ):
            episode.cloudflare_video_id = None
            clear_video_id = True

        # Update status
        episode.cloudflare_processing_status = new_status

        # Update legacy field if Cloudflare is the primary provider
        if episode.primary_provider == "cloudflare":
            episode.processing_status = new_status

        # Save changes
        update_fields = ["cloudflare_processing_status"]
        if video_id and not episode.cloudflare_video_id:
            update_fields.append("cloudflare_video_id")
        if clear_video_id:
            update_fields.append("cloudflare_video_id")
        if episode.primary_provider == "cloudflare":
            update_fields.append("processing_status")

        episode.save(update_fields=update_fields)

        logger.info(
            f"Episode {episode_id} Cloudflare status updated: {old_status} -> {new_status}"
        )

        return JsonResponse(
            {
                "success": True,
                "status": new_status,
                "old_status": old_status,
                "provider": "cloudflare",
                "message": f"Status updated from {old_status} to {new_status}",
            }
        )

    except json.JSONDecodeError:
        return JsonResponse(
            {"success": False, "error": "Invalid JSON data"}, status=400
        )
    except Exception as e:
        logger.error(
            f"Error updating Cloudflare status for episode {episode_id}: {str(e)}"
        )
        return JsonResponse(
            {"success": False, "error": f"Failed to update status: {str(e)}"},
            status=500,
        )


@login_required
@requires_content_reader
@csrf_exempt
@require_http_methods(["POST"])
def generate_preview_url(request, episode_id):
    """Generate preview URL for admin video playback with multi-provider support - Content Reader+ access"""
    episode = get_object_or_404(Episode, id=episode_id)

    # Check video readiness for any provider
    has_video = False
    video_provider = None

    if episode.primary_provider == "bunny" and episode.bunny_video_id:
        has_video = True
        video_provider = "bunny"
    elif episode.cloudflare_video_id:
        has_video = True
        video_provider = "cloudflare"

    if not has_video or episode.current_processing_status != "ready":
        return JsonResponse(
            {
                "success": False,
                "error": "Video not ready for preview",
                "status": episode.processing_status,
                "provider": video_provider,
            },
            status=400,
        )

    try:
        if video_provider == "bunny":
            # Use Bunny CDN for preview
            client = BunnyStreamClient()

            preview_url = client.create_signed_url(
                video_id=episode.bunny_video_id, expires_in=1800  # 30 minutes
            )

            if not preview_url:
                return JsonResponse(
                    {
                        "success": False,
                        "error": "Failed to generate Bunny CDN preview URL",
                    },
                    status=500,
                )

            # Bunny CDN thumbnail URL pattern
            thumbnail_url = (
                episode.get_thumbnail_url()
                if hasattr(episode, "get_thumbnail_url")
                else None
            )

            # Audio tracks not yet implemented for Bunny CDN
            audio_tracks = []

            response_data = {
                "success": True,
                "preview_url": preview_url,
                "thumbnail_url": thumbnail_url,
                "video_id": episode.bunny_video_id,
                "provider": "bunny",
                "duration": episode.video_duration or 0,
                "expires_in": 1800,
                "audio_tracks": audio_tracks,
            }

        else:  # Cloudflare
            from contents.cloudflare_utils import CloudflareStreamClient

            client = CloudflareStreamClient()
            url_response = client.create_signed_url(
                video_id=episode.cloudflare_video_id,
                expires_in=1800,  # 30 minutes
                quality="auto",
            )

            if url_response.success:
                preview_url = url_response.data["url"]
            else:
                return JsonResponse(
                    {
                        "success": False,
                        "error": f"Failed to generate Cloudflare preview URL: {url_response.error}",
                    },
                    status=500,
                )

            # Cloudflare thumbnail URL
            thumbnail_url = f"https://videodelivery.net/{episode.cloudflare_video_id}/thumbnails/thumbnail.jpg"

            # Get available audio tracks for Cloudflare
            audio_tracks = []
            episode_audio_tracks = episode.audio_tracks.all().order_by(
                "-is_default", "language__name"
            )

            logger.info(
                f"Found {episode_audio_tracks.count()} audio tracks for episode {episode_id}"
            )

            for track in episode_audio_tracks:
                track_data = {
                    "language_code": track.language.code,
                    "language_name": track.language.name,
                    "cloudflare_video_id": track.cloudflare_video_id,
                    "bunny_video_id": track.bunny_video_id,
                    "is_default": track.is_default,
                    "is_active": track.is_active,
                    "processing_status": track.processing_status,
                }
                audio_tracks.append(track_data)

            response_data = {
                "success": True,
                "preview_url": preview_url,
                "thumbnail_url": thumbnail_url,
                "video_id": episode.cloudflare_video_id,
                "provider": "cloudflare",
                "duration": episode.video_duration or 0,
                "expires_in": 1800,
                "audio_tracks": audio_tracks,
            }

        # Track admin preview access
        capture_event(
            "admin_video_previewed",
            request.user.id,
            {
                "episode_id": episode.id,
                "episode_title": episode.title,
                "show_name": episode.show.title if episode.show else "Unknown",
                "video_id": response_data["video_id"],
                "provider": video_provider,
            },
        )

        return JsonResponse(response_data)

    except Exception as e:
        logger.error(
            f"Error generating preview URL for episode {episode_id}: {str(e)}",
            exc_info=True,
        )
        return JsonResponse(
            {"success": False, "error": f"Failed to generate preview URL: {str(e)}"},
            status=500,
        )


@login_required
@requires_content_reader
@require_http_methods(["POST"])
def refresh_video_status(request, episode_id):
    """Refresh video processing status from CDN provider - Content Reader+ access"""
    episode = get_object_or_404(Episode, id=episode_id)

    try:
        # Determine which provider to refresh based on episode configuration
        if episode.primary_provider == "bunny" and episode.bunny_video_id:
            status_updated = episode.refresh_bunny_status()
            provider = "bunny"
            current_status = episode.bunny_processing_status
        elif episode.cloudflare_video_id:
            # Default to Cloudflare for backward compatibility
            status_updated = episode.refresh_cloudflare_status()
            provider = "cloudflare"
            current_status = episode.cloudflare_processing_status
        else:
            return JsonResponse(
                {"success": False, "error": "No video ID found for any provider"},
                status=400,
            )

        return JsonResponse(
            {
                "success": True,
                "status": current_status,
                "provider": provider,
                "updated": status_updated,
                "message": (
                    "Status updated successfully"
                    if status_updated
                    else "Status already up to date"
                ),
            }
        )

    except Exception as e:
        logger.error(f"Error refreshing status for episode {episode_id}: {str(e)}")
        return JsonResponse(
            {"success": False, "error": "Failed to refresh status"}, status=500
        )


def get_user_role(user):
    """
    Get user's CMS roles for template display.
    Uses the new RBAC system with CMSRole model.

    Returns a list of human-readable role names for UI display.
    If user has only one role, returns a string for backward compatibility.
    If user has multiple roles, returns a list.

    IMPORTANT: This is ONLY for display purposes (showing role badges in UI).
    Templates should use is_super_admin flag and user_permissions from context
    processor for actual access control, NOT this display value.

    Examples:
        Super Admin → 'Super Admin'
        Single role → 'Content Manager'
        Multiple roles → ['Content Manager', 'Revenue Reader', 'Coin Manager']
        No roles → 'No CMS Access'
    """
    from .models import CMSRole
    from .permissions import _get_cached_user_roles

    # Check if user is Super Admin (superuser or has SUPER_ADMIN role)
    if user.is_superuser:
        return "Super Admin"

    # Use cached roles to avoid redundant database queries
    user_roles = _get_cached_user_roles(user)

    if not user_roles:
        return "No CMS Access"

    # Map role keys to display names
    role_display_names = {
        CMSRole.SUPER_ADMIN: "Super Admin",
        CMSRole.CONTENT_ADMIN: "Content Admin",
        CMSRole.CONTENT_MANAGER: "Content Manager",
        CMSRole.CONTENT_READER: "Content Reader",
        CMSRole.USER_ADMIN: "User Admin",
        CMSRole.USER_MANAGER: "User Manager",
        CMSRole.USER_READER: "User Reader",
        CMSRole.REVENUE_ADMIN: "Revenue Admin",
        CMSRole.REVENUE_MANAGER: "Revenue Manager",
        CMSRole.REVENUE_READER: "Revenue Reader",
        CMSRole.COIN_ADMIN: "Coin Admin",
        CMSRole.COIN_MANAGER: "Coin Manager",
        CMSRole.COIN_READER: "Coin Reader",
    }

    # Get all roles for this user
    roles_list = []
    for user_role in user_roles:
        role_name = user_role.role.name  # Use 'name' field instead of 'role_key'
        if role_name in role_display_names:
            display_name = role_display_names[role_name]
            if display_name not in roles_list:  # Avoid duplicates
                roles_list.append(display_name)

    # Return based on number of roles
    if not roles_list:
        return "CMS User"  # Has roles but none in our mapping
    elif len(roles_list) == 1:
        return roles_list[0]  # Single role: return string for backward compatibility
    else:
        return roles_list  # Multiple roles: return list


# Webhook endpoints for Cloudflare notifications
@csrf_exempt
@require_http_methods(["POST"])
def video_upload_webhook(request, episode_id):
    """
    Webhook endpoint for Cloudflare Stream to notify when video processing is complete.
    This is optional - the UI polling is the primary status update mechanism.
    """
    try:
        episode = get_object_or_404(Episode, id=episode_id)

        # Parse webhook data from Cloudflare
        webhook_data = json.loads(request.body)

        # Log webhook for debugging
        logger.info(f"Received video webhook for episode {episode_id}: {webhook_data}")

        # Update episode status based on webhook
        if webhook_data.get("readyToStream"):
            episode.processing_status = "ready"
            episode.save(update_fields=["processing_status"])

            logger.info(f"Episode {episode_id} marked as ready via webhook")

        return JsonResponse({"success": True, "message": "Webhook processed"})

    except Exception as e:
        logger.error(
            f"Error processing video webhook for episode {episode_id}: {str(e)}"
        )
        return JsonResponse({"success": False, "error": str(e)}, status=500)


# ============================================================================
# TRAILER MANAGEMENT VIEWS
# ============================================================================


@login_required
@requires_content_manager
def trailer_create(request, show_id):
    """Create new trailer for a show - Content Manager+ access"""
    from contents.models import Trailer

    show = get_object_or_404(Show, id=show_id)

    if request.method == "POST":
        try:
            with transaction.atomic():
                # Get display order - default to next sequential number
                if request.POST.get("order"):
                    order = int(request.POST.get("order"))
                else:
                    # Auto-calculate next order number
                    max_order = show.trailers.aggregate(models.Max("order"))[
                        "order__max"
                    ]
                    order = (max_order + 1) if max_order is not None else 0

                # Get is_active - default to True if not provided
                is_active = request.POST.get("is_active", "on") == "on"

                trailer = Trailer.objects.create(
                    show=show,
                    order=order,
                    is_active=is_active,
                )

                messages.success(
                    request, f'Trailer for "{show.title}" created successfully!'
                )

                # Track trailer creation in PostHog
                from core.posthog_client import capture_event

                capture_event(
                    "admin_trailer_created",
                    request.user.id,
                    {
                        "trailer_id": trailer.id,
                        "show_id": show.id,
                        "show_name": show.title,
                        "order": trailer.order,
                    },
                )

                return redirect("admin_dashboard:trailer_detail", trailer_id=trailer.id)
        except IntegrityError as e:
            messages.error(request, f"Database error: {str(e)}")
        except Exception as e:
            messages.error(request, f"Failed to create trailer: {str(e)}")

    # Calculate next order number for display
    max_order = show.trailers.aggregate(models.Max("order"))["order__max"]
    next_order = (max_order + 1) if max_order is not None else 0

    context = {
        "show": show,
        "user_role": get_user_role(request.user),
        "next_order": next_order,
    }
    return render(request, "admin_dashboard/trailer_create.html", context)


@login_required
@requires_content_manager
def trailer_edit(request, trailer_id):
    """Edit trailer details - Content Manager+ access"""
    from contents.models import Trailer

    trailer = get_object_or_404(Trailer, id=trailer_id)

    if request.method == "POST":
        try:
            # Update fields
            trailer.order = int(request.POST.get("order", 0))
            trailer.is_active = request.POST.get("is_active") == "on"
            trailer.save(
                update_fields=[
                    "order",
                    "is_active",
                ]
            )

            messages.success(
                request, f'Trailer for "{trailer.show.title}" updated successfully!'
            )

            # Track trailer update in PostHog
            from core.posthog_client import capture_event

            capture_event(
                "admin_trailer_updated",
                request.user.id,
                {
                    "trailer_id": trailer.id,
                    "show_id": trailer.show.id,
                    "show_name": trailer.show.title,
                },
            )

            # Handle Save & Continue vs Save & Exit
            if "save_continue" in request.POST:
                return redirect("admin_dashboard:trailer_edit", trailer_id=trailer.id)
            return redirect("admin_dashboard:trailer_detail", trailer_id=trailer.id)
        except Exception as e:
            messages.error(request, f"Failed to update trailer: {str(e)}")

    context = {
        "trailer": trailer,
        "user_role": get_user_role(request.user),
    }
    return render(request, "admin_dashboard/trailer_edit.html", context)


@login_required
@requires_content_reader
def trailer_detail(request, trailer_id):
    """
    Trailer detail page with multi-provider video upload.
    Supports Cloudflare Stream and Bunny CDN with per-language videos.
    Content Reader+ access
    """
    from django.contrib import messages as django_messages

    from contents.models import Trailer
    from language.models import Language

    # Clear any stale messages from previous actions
    storage = django_messages.get_messages(request)
    storage.used = True

    trailer = get_object_or_404(Trailer, id=trailer_id)

    # Get languages with audio support and build track data for each
    all_languages = Language.objects.filter(is_audio_supported=True).order_by("name")
    audio_tracks = []

    for language in all_languages:
        lang_code = language.code

        # Get video IDs and statuses for this language
        cloudflare_video_id = trailer.get_language_video_id(lang_code, "cloudflare")
        bunny_video_id = trailer.get_language_video_id(lang_code, "bunny")
        cloudflare_status = trailer.get_language_status(lang_code, "cloudflare")
        bunny_status = trailer.get_language_status(lang_code, "bunny")

        # Determine current status based on primary provider
        if trailer.primary_provider == "bunny":
            current_status = bunny_status if bunny_video_id else cloudflare_status
            current_video_id = bunny_video_id or cloudflare_video_id
        else:
            current_status = cloudflare_status if cloudflare_video_id else bunny_status
            current_video_id = cloudflare_video_id or bunny_video_id

        # Build track dict matching template expectations
        track = {
            "track_id": f"{trailer.id}_{lang_code}",  # Used for JS track identification
            "language_code": lang_code,
            "language_name": language.name,
            "language": language,
            "cloudflare_video_id": cloudflare_video_id,
            "bunny_video_id": bunny_video_id,
            "cloudflare_status": cloudflare_status,  # Simplified field name
            "bunny_status": bunny_status,  # Simplified field name
            "cloudflare_processing_status": cloudflare_status,  # Legacy compatibility
            "bunny_processing_status": bunny_status,  # Legacy compatibility
            "processing_status": current_status,
            "current_video_id": current_video_id,
            "is_ready": current_status == "ready",
            "has_cloudflare": bool(cloudflare_video_id),
            "has_bunny": bool(bunny_video_id),
        }
        audio_tracks.append(track)

    context = {
        "trailer": trailer,
        "audio_tracks": audio_tracks,
        "all_languages": all_languages,
        "user_role": get_user_role(request.user),
    }

    # Use trailer-specific template
    return render(request, "admin_dashboard/trailer_video_management.html", context)


@login_required
@requires_content_reader
def trailer_list(request, show_id):
    """List all trailers for a show - Content Reader+ access"""
    from contents.models import Trailer

    show = get_object_or_404(Show, id=show_id)
    trailers = Trailer.objects.filter(show=show).order_by("order")

    context = {
        "show": show,
        "trailers": trailers,
        "user_role": get_user_role(request.user),
    }
    return render(request, "admin_dashboard/trailer_list.html", context)


# Analytics Dashboard


@login_required
@requires_revenue_reader
def analytics_dashboard(request):
    """
    Comprehensive analytics dashboard with detailed metrics - Revenue Reader+ access
    """
    from datetime import timedelta

    from django.db.models import Count, Q, Sum
    from django.utils import timezone

    from analytics.models import AnalyticsEvent
    from analytics.services import AnalyticsService
    from coin_management.models import CoinTransaction
    from contents.models import Episode
    from user_progress.models import UserEpisodeUnlock, VideoWatchHistory

    # Get time period from request (configurable)
    days = int(request.GET.get("days", 7))  # Default to 7 days for better performance
    # Separate config for views trend
    view_days = int(request.GET.get("view_days", days))
    end_date = timezone.now()
    start_date = end_date - timedelta(days=days)

    # Get consistent analytics data using the same service as main dashboard
    analytics_metrics = AnalyticsService.get_dashboard_metrics(days=days)

    # Real-time Statistics - Enhanced with service data for consistency
    stats = {
        "active_users_now": AnalyticsEvent.objects.filter(
            timestamp__gte=timezone.now() - timedelta(minutes=30), user__isnull=False
        )
        .values("user")
        .distinct()
        .count(),
        "total_episodes": Episode.objects.filter(is_active=True).count(),
        "total_users": CustomUser.objects.filter(is_active=True).count(),
        "today_views": AnalyticsEvent.objects.filter(
            event_type="episode_view", timestamp__date=timezone.now().date()
        ).count(),
        "week_views": AnalyticsEvent.objects.filter(
            event_type="episode_view", timestamp__gte=timezone.now() - timedelta(days=7)
        ).count(),
        "total_revenue": CoinTransaction.objects.filter(
            transaction_type="earned", created_at__gte=start_date
        ).aggregate(Sum("amount"))["amount__sum"]
        or 0,
        # Add consistent metrics from analytics service
        "period_total_views": analytics_metrics["content"]["total_views"],
        "period_unique_views": analytics_metrics["content"]["unique_views"],
        "period_completion_rate": analytics_metrics["content"]["completion_rate"],
        "period_active_users": analytics_metrics["users"]["active"],
        "period_new_users": analytics_metrics["users"]["new"],
    }

    # Views Trend (configurable days)
    views_trend_data = []
    total_period_views = 0

    for i in range(view_days):
        date = timezone.now().date() - timedelta(days=i)
        daily_views = AnalyticsEvent.objects.filter(
            event_type="episode_view", timestamp__date=date
        ).count()
        total_period_views += daily_views
        views_trend_data.append(
            {
                "date": date,  # Keep as date object for template filters
                "date_str": date.strftime("%Y-%m-%d"),  # String version for debugging
                "views": daily_views,
            }
        )

    # Calculate bar heights (max 150px)
    max_views = (
        max([day["views"] for day in views_trend_data]) if views_trend_data else 1
    )

    for day in views_trend_data:
        if max_views > 0:
            day["bar_height"] = max(5, (day["views"] / max_views) * 150)
        else:
            day["bar_height"] = 5

    views_trend_data.reverse()  # Show chronological order

    views_trend = {
        "total_views": total_period_views,
        "daily_data": views_trend_data,
        "period_days": view_days,
    }  # User Engagement Metrics
    total_watch_time = (
        VideoWatchHistory.objects.filter(session_start__gte=start_date).aggregate(
            Sum("watch_duration_seconds")
        )["watch_duration_seconds__sum"]
        or 0
    )

    active_users_count = (
        VideoWatchHistory.objects.filter(session_start__gte=start_date)
        .values("user")
        .distinct()
        .count()
    )

    avg_session_minutes = (total_watch_time / 60) / max(active_users_count, 1)

    # Calculate total watch time in hours for short drama tracking
    total_watch_hours = total_watch_time / 3600

    # avg_watch_time_per_user calculated above in avg_session_minutes

    engagement = {
        "avg_session_duration": f"{avg_session_minutes:.1f} min",
        "avg_episodes_per_user": UserEpisodeUnlock.objects.filter(
            unlocked_at__gte=start_date
        ).count()
        / max(active_users_count, 1),
        "daily_active_users": VideoWatchHistory.objects.filter(
            session_start__date=timezone.now().date()
        )
        .values("user")
        .distinct()
        .count(),
        "total_watch_hours": total_watch_hours,  # Total watch time in hours for short drama content
    }

    # Top Episodes (this week)
    top_episodes = []
    episode_views = (
        AnalyticsEvent.objects.filter(
            event_type="episode_view",
            timestamp__gte=timezone.now() - timedelta(days=7),
            episode__isnull=False,
        )
        .values("episode")
        .annotate(view_count=Count("id"))
        .order_by("-view_count")[:7]
    )

    for item in episode_views:
        try:
            episode = Episode.objects.get(id=item["episode"])
            unlock_count = UserEpisodeUnlock.objects.filter(
                episode=episode, unlocked_at__gte=timezone.now() - timedelta(days=7)
            ).count()

            top_episodes.append(
                {
                    "title": episode.title,
                    "view_count": item["view_count"],
                    "unlock_count": unlock_count,
                }
            )
        except Episode.DoesNotExist:
            continue

    # Content Performance - Calculate real completion rates
    content_performance = []
    shows_data = (
        Episode.objects.filter(is_active=True)
        .values("show__title", "show__id")
        .annotate(
            total_views=Count(
                "analytics_events",
                filter=Q(
                    analytics_events__event_type="episode_view",
                    analytics_events__timestamp__gte=start_date,
                ),
            ),
            completed_views=Count(
                "analytics_events",
                filter=Q(
                    analytics_events__event_type="episode_complete",
                    analytics_events__timestamp__gte=start_date,
                ),
            ),
        )
        .order_by("-total_views")[:5]
    )

    for show_data in shows_data:
        # Calculate real completion rate
        completion_rate = 0
        if show_data["total_views"] > 0:
            completion_rate = (
                show_data["completed_views"] / show_data["total_views"]
            ) * 100

        content_performance.append(
            {
                "category": show_data["show__title"] or "Untitled Show",
                "show_id": show_data["show__id"],
                "total_views": show_data["total_views"],
                "completion_rate": completion_rate,
            }
        )

    # Recent Events - Enhanced with clickable links
    recent_events = []
    events = (
        AnalyticsEvent.objects.filter(
            timestamp__gte=timezone.now() - timedelta(hours=24)
        )
        .select_related("user", "episode", "episode__show")
        .order_by("-timestamp")[:10]
    )

    for event in events:
        event_data = {
            "timestamp": event.timestamp,
            "user_id": event.user.id if event.user else None,
            "user_name": event.user.username if event.user else "Anonymous",
            "episode_id": event.episode.id if event.episode else None,
            "episode_title": event.episode.title if event.episode else None,
            "show_id": (
                event.episode.show.id if event.episode and event.episode.show else None
            ),
            "show_title": (
                event.episode.show.title
                if event.episode and event.episode.show
                else None
            ),
            "event_type": event.event_type,
            "event_display": event.get_event_type_display(),
        }

        # Create description with action
        if event.event_type == "episode_view":
            event_data["action"] = "started watching"
        elif event.event_type == "episode_complete":
            event_data["action"] = "completed"
        elif event.event_type == "episode_unlock":
            event_data["action"] = "unlocked"
        else:
            event_data["action"] = event.get_event_type_display()

        recent_events.append(event_data)

    context = {
        "stats": stats,
        "views_trend": views_trend,
        "engagement": engagement,
        "top_episodes": top_episodes,
        "content_performance": content_performance,
        "recent_events": recent_events,
        "user_role": get_user_role(request.user),
        "current_days": days,
        "current_view_days": view_days,
        "analytics_metrics": analytics_metrics,  # Add consistent analytics data
        "overview_stats": {
            "total_views": analytics_metrics["content"]["total_views"],
            "unique_views": analytics_metrics["content"]["unique_views"],
            "completion_rate": analytics_metrics["content"]["completion_rate"],
            "active_users": analytics_metrics["users"]["active"],
            "new_users": analytics_metrics["users"]["new"],
            "period_days": days,
        },
    }

    return render(request, "admin_dashboard/analytics_dashboard.html", context)


# Analytics AJAX Endpoints


@login_required
@requires_revenue_reader
def get_realtime_analytics(request):
    """AJAX endpoint for real-time analytics data - Revenue Reader+ access"""
    try:
        from datetime import timedelta

        from django.utils import timezone

        # Get today's events count
        today = timezone.now().date()
        views_today = AnalyticsEvent.objects.filter(
            event_type="episode_view", timestamp__date=today
        ).count()

        # Get active users (last 30 minutes)
        thirty_mins_ago = timezone.now() - timedelta(minutes=30)
        online_users = (
            AnalyticsEvent.objects.filter(timestamp__gte=thirty_mins_ago)
            .values("user")
            .distinct()
            .count()
        )

        # Get completion rate for today
        completion_events = AnalyticsEvent.objects.filter(
            event_type="episode_complete", timestamp__date=today
        ).count()

        completion_rate = (
            (completion_events / views_today * 100) if views_today > 0 else 0
        )

        # Get active users for the week
        week_ago = timezone.now() - timedelta(days=7)
        active_users = (
            AnalyticsEvent.objects.filter(timestamp__gte=week_ago)
            .values("user")
            .distinct()
            .count()
        )

        return JsonResponse(
            {
                "success": True,
                "data": {
                    "views_today": views_today,
                    "active_users": active_users,
                    "completion_rate": f"{completion_rate:.1f}%",
                    "online_users": online_users,
                },
            }
        )

    except Exception as e:
        logger.error(f"Error fetching real-time analytics: {e}")
        return JsonResponse({"success": False, "error": str(e)})


@login_required
@requires_revenue_reader
def get_analytics_chart_data(request):
    """AJAX endpoint for analytics chart data - Revenue Reader+ access"""
    try:
        from datetime import timedelta

        from django.db.models import Count
        from django.db.models.functions import TruncDate
        from django.utils import timezone

        # Get daily views for the last 7 days - optimized with single query
        seven_days_ago = timezone.now().date() - timedelta(days=6)

        # Fetch all counts in a single query grouped by date
        daily_counts = (
            AnalyticsEvent.objects.filter(
                event_type="episode_view", timestamp__date__gte=seven_days_ago
            )
            .annotate(date=TruncDate("timestamp"))
            .values("date")
            .annotate(views=Count("id"))
            .order_by("date")
        )

        # Create a dictionary for quick lookup
        counts_dict = {item["date"]: item["views"] for item in daily_counts}

        # Build the response with all 7 days (including days with 0 views)
        daily_views = []
        for i in range(6, -1, -1):  # Last 7 days including today
            date = timezone.now().date() - timedelta(days=i)
            views = counts_dict.get(date, 0)

            daily_views.append(
                {
                    "date": date.strftime("%Y-%m-%d"),
                    "day": date.strftime("%a"),
                    "views": views,
                }
            )

        # Get top episodes by views (last 30 days)
        thirty_days_ago = timezone.now() - timedelta(days=30)
        top_episodes = (
            AnalyticsEvent.objects.filter(
                event_type="episode_view",
                timestamp__gte=thirty_days_ago,
                episode__isnull=False,
            )
            .values("episode__title", "episode__id")
            .annotate(view_count=Count("id"))
            .order_by("-view_count")[:5]
        )

        return JsonResponse(
            {
                "success": True,
                "data": {
                    "daily_views": daily_views,
                    "top_episodes": list(top_episodes),
                },
            }
        )

    except Exception as e:
        logger.error(f"Error fetching analytics chart data: {e}")
        return JsonResponse({"success": False, "error": str(e)})


# User Management Views


@login_required
@requires_user_reader
def user_list(request):
    """User management dashboard with search and filtering - User Reader+ access
    Shows only app users (user_type='app_user'). CMS users are managed in Access Management.
    """
    # Get filter parameters
    search_query = request.GET.get("search", "")
    status_filter = request.GET.get("status", "all")
    language_filter = request.GET.get("language", "all")
    coin_filter = request.GET.get("coins", "all")

    # New date filter parameters
    date_range_type = request.GET.get("date_range_type", "all")
    days = request.GET.get("days", "all")
    date_from_str = request.GET.get("date_from", "")
    date_to_str = request.GET.get("date_to", "")

    # Base queryset - only app users (not CMS users)
    users = (
        CustomUser.objects.filter(user_type="app_user")
        .select_related("preference", "preference__audio_language")
        .prefetch_related("coin_account", "userepisodeunlock_set", "coin_transactions")
    )

    # Apply filters
    if search_query:
        from django.db.models import Q

        users = users.filter(
            Q(username__icontains=search_query)
            | Q(email__icontains=search_query)
            | Q(phone_number__icontains=search_query)
            | Q(full_name__icontains=search_query)
        )

    if status_filter == "active":
        users = users.filter(is_active=True, is_deleted=False)
    elif status_filter == "inactive":
        users = users.filter(is_active=False)
    elif status_filter == "deleted":
        # Only show deleted app users (not CMS users)
        users = CustomUser.all_objects.filter(is_deleted=True, user_type="app_user")

    if language_filter != "all":
        users = users.filter(preference__audio_language_id=language_filter)

    # Coin balance filters
    if coin_filter == "high":
        users = users.filter(coin_account__balance__gte=100)
    elif coin_filter == "medium":
        users = users.filter(coin_account__balance__range=(10, 99))
    elif coin_filter == "low":
        users = users.filter(coin_account__balance__lt=10)
    elif coin_filter == "zero":
        users = users.filter(coin_account__balance=0)

    # Date range filters - New pattern with validation
    if date_range_type == "quick" and days != "all":
        try:
            days_int = int(days)
            date_from = timezone.now() - timedelta(days=days_int)
            users = users.filter(date_joined__gte=date_from)
        except (ValueError, TypeError):
            messages.warning(request, "Invalid date range specified.")
    elif date_range_type == "custom" and date_from_str and date_to_str:
        try:
            date_from = timezone.datetime.strptime(date_from_str, "%Y-%m-%d").date()
            date_to = timezone.datetime.strptime(date_to_str, "%Y-%m-%d").date()

            # Validate date range doesn't exceed 90 days
            date_diff = (date_to - date_from).days
            if date_diff > 90:
                # Auto-adjust from date to maintain 90-day limit
                date_from = date_to - timedelta(days=90)
                messages.info(request, "Date range adjusted to 90-day maximum limit.")

            # Validate dates are not older than 6 months
            six_months_ago = (timezone.now() - timedelta(days=180)).date()
            if date_from < six_months_ago:
                date_from = six_months_ago
                messages.info(request, "Start date adjusted to 6-month history limit.")

            # Apply timezone awareness
            date_from_aware = timezone.make_aware(
                timezone.datetime.combine(date_from, timezone.datetime.min.time())
            )
            date_to_aware = timezone.make_aware(
                timezone.datetime.combine(date_to, timezone.datetime.max.time())
            )

            users = users.filter(date_joined__range=[date_from_aware, date_to_aware])
        except ValueError:
            messages.error(request, "Invalid date format. Please use the date picker.")

    # Pagination
    paginator = Paginator(users, 25)
    page_number = request.GET.get("page")
    page_obj = paginator.get_page(page_number)

    # Get statistics
    total_users = CustomUser.objects.count()
    active_users = CustomUser.objects.filter(is_active=True, is_deleted=False).count()
    new_users_today = CustomUser.objects.filter(
        date_joined__date=timezone.now().date()
    ).count()

    # Calculate conversion rate (paying customers percentage)

    paying_users = (
        CustomUser.objects.filter(purchase_orders__status="completed")
        .distinct()
        .count()
    )
    conversion_rate = (paying_users * 100 / total_users) if total_users > 0 else 0

    # Get languages for filter dropdown (only audio-supported)
    from language.models import Language

    languages = Language.objects.filter(is_audio_supported=True)

    context = {
        "page_obj": page_obj,
        "users": page_obj,
        "search_query": search_query,
        "status_filter": status_filter,
        "language_filter": language_filter,
        "coin_filter": coin_filter,
        "date_range_type": date_range_type,
        "days": days,
        "date_from": date_from_str,
        "date_to": date_to_str,
        "languages": languages,
        "total_users": total_users,
        "active_users": active_users,
        "new_users_today": new_users_today,
        "conversion_rate": conversion_rate,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/user_list.html", context)


@login_required
@requires_user_reader
def user_detail(request, user_id):
    """Detailed user profile view with analytics and management options - User Reader+ access"""
    from .permissions import user_permissions as get_user_permissions

    user = get_object_or_404(
        CustomUser.all_objects.select_related(
            "preference", "preference__audio_language", "preference__app_language"
        ),
        id=user_id,
    )

    # Get permissions context for access control in template
    permissions_context = get_user_permissions(request)

    # Get user's coin account
    from coin_management.models import CoinTransaction, UserCoin

    try:
        coin_account = UserCoin.objects.get(user=user)
    except UserCoin.DoesNotExist:
        coin_account = None

    # Get filter parameters
    transaction_days = request.GET.get("transaction_days", "all")
    transaction_limit = request.GET.get("transaction_limit", "15")
    purchase_days = request.GET.get("purchase_days", "all")
    purchase_limit = request.GET.get("purchase_limit", "15")
    purchase_package = request.GET.get("purchase_package", "all")
    watch_days = request.GET.get("watch_days", "all")
    watch_limit = request.GET.get("watch_limit", "15")

    # Get user's recent transactions with filters
    transactions_query = CoinTransaction.objects.filter(user=user).order_by(
        "-created_at"
    )

    if transaction_days != "all":
        try:
            days = int(transaction_days)
            date_from = timezone.now() - timedelta(days=days)
            transactions_query = transactions_query.filter(created_at__gte=date_from)
        except ValueError:
            pass

    if transaction_limit != "all":
        try:
            limit = int(transaction_limit)
            recent_transactions = transactions_query[:limit]
        except ValueError:
            recent_transactions = transactions_query[:15]
    else:
        recent_transactions = transactions_query

    transactions_count = transactions_query.count()

    # Get user's unlocked episodes
    from user_progress.models import UserEpisodeUnlock, VideoWatchHistory

    unlocked_episodes = (
        UserEpisodeUnlock.objects.filter(user=user)
        .select_related("episode__show")
        .order_by("-unlocked_at")[:10]
    )

    # Get user's watch history with filters
    watch_query = (
        VideoWatchHistory.objects.filter(user=user)
        .select_related("episode__show")
        .order_by("-session_start")
    )

    if watch_days != "all":
        try:
            days = int(watch_days)
            date_from = timezone.now() - timedelta(days=days)
            watch_query = watch_query.filter(session_start__gte=date_from)
        except ValueError:
            pass

    if watch_limit != "all":
        try:
            limit = int(watch_limit)
            watch_history = watch_query[:limit]
        except ValueError:
            watch_history = watch_query[:15]
    else:
        watch_history = watch_query

    watch_count = watch_query.count()

    # Get user's purchase history with filters
    from payment_integration.models import PurchaseOrder

    purchases_query = (
        PurchaseOrder.objects.filter(user=user)
        .select_related("product")
        .order_by("-created_at")
    )

    # Apply date filter
    if purchase_days != "all":
        try:
            days = int(purchase_days)
            date_from = timezone.now() - timedelta(days=days)
            purchases_query = purchases_query.filter(created_at__gte=date_from)
        except ValueError:
            pass

    # Apply package filter
    if purchase_package != "all":
        try:
            package_id = int(purchase_package)
            purchases_query = purchases_query.filter(package_id=package_id)
        except ValueError:
            pass

    # Apply limit
    if purchase_limit != "all":
        try:
            limit = int(purchase_limit)
            purchase_history = purchases_query[:limit]
        except ValueError:
            purchase_history = purchases_query[:15]
    else:
        purchase_history = purchases_query

    purchases_count = purchases_query.count()

    # Get all coin packages for filter dropdown
    from payment_integration.models import StoreProduct

    coin_packages = StoreProduct.objects.filter(
        is_active=True, product_type=StoreProduct.ProductType.COIN_PACKAGE
    ).order_by("price")

    # Calculate user statistics
    total_watch_time = (
        VideoWatchHistory.objects.filter(user=user).aggregate(
            total_time=models.Sum("watch_duration_seconds")
        )["total_time"]
        or 0
    )

    # Convert to minutes and hours
    total_watch_time_minutes = total_watch_time / 60
    total_watch_time_hours = total_watch_time / 3600

    total_episodes_watched = VideoWatchHistory.objects.filter(user=user).count()
    total_coins_spent = (
        CoinTransaction.objects.filter(user=user, transaction_type="spent").aggregate(
            total=models.Sum("amount")
        )["total"]
        or 0
    )

    context = {
        "user_profile": user,
        "coin_account": coin_account,
        "recent_transactions": recent_transactions,
        "transactions_count": transactions_count,
        "transaction_days": transaction_days,
        "transaction_limit": transaction_limit,
        "unlocked_episodes": unlocked_episodes,
        "watch_history": watch_history,
        "watch_count": watch_count,
        "watch_days": watch_days,
        "watch_limit": watch_limit,
        "purchase_history": purchase_history,
        "purchases_count": purchases_count,
        "purchase_days": purchase_days,
        "purchase_limit": purchase_limit,
        "purchase_package": purchase_package,
        "coin_packages": coin_packages,
        "total_watch_time": total_watch_time_minutes,
        "total_watch_time_hours": total_watch_time_hours,
        "total_episodes_watched": total_episodes_watched,
        "total_coins_spent": abs(total_coins_spent),
        "user_role": get_user_role(request.user),
        "user_permissions": permissions_context.get("user_permissions", {}),
        "is_super_admin": permissions_context.get("is_super_admin", False),
    }

    return render(request, "admin_dashboard/user_detail.html", context)


@login_required
@requires_user_manager
def user_edit(request, user_id):
    """Edit user profile and account settings - User Manager+ access"""
    user = get_object_or_404(
        CustomUser.all_objects.select_related(
            "preference", "preference__audio_language"
        ),
        id=user_id,
    )

    if request.method == "POST":
        # Handle form submission
        action = request.POST.get("action")

        if action == "update_profile":
            user.full_name = request.POST.get("full_name", user.full_name)
            user.email = request.POST.get("email", user.email)
            user.phone_number = request.POST.get("phone_number", user.phone_number)
            user.save(update_fields=["full_name", "email", "phone_number"])

            # Update preferences on UserPreference model
            pref = user.pref
            language_id = request.POST.get("audio_language")
            if language_id:
                from language.models import Language

                try:
                    pref.audio_language = Language.objects.get(id=language_id)
                except Language.DoesNotExist:
                    pass

            pref.notifications_enabled = (
                request.POST.get("notifications_enabled") == "on"
            )
            pref.save(update_fields=["audio_language", "notifications_enabled"])
            messages.success(request, "User profile updated successfully.")

        elif action == "toggle_status":
            user.is_active = not user.is_active
            user.save(update_fields=["is_active"])
            status = "activated" if user.is_active else "deactivated"
            messages.success(request, f"User account {status} successfully.")

        elif action == "soft_delete":
            if not user.is_deleted:
                user.soft_delete()
                messages.success(request, "User account soft deleted successfully.")

        elif action == "restore":
            if user.is_deleted:
                user.restore()
                messages.success(request, "User account restored successfully.")

        return redirect("admin_dashboard:user_detail", user_id=user.id)

    # Get languages for dropdown (only audio-supported)
    from language.models import Language

    languages = Language.objects.filter(is_audio_supported=True)

    # Calculate completed purchases count
    from payment_integration.models import PurchaseOrder

    completed_purchases_count = PurchaseOrder.objects.filter(
        user=user, status="completed"
    ).count()

    context = {
        "user_profile": user,
        "languages": languages,
        "completed_purchases_count": completed_purchases_count,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/user_edit.html", context)


@login_required
@requires_user_reader
def user_search(request):
    """AJAX endpoint for user search autocomplete - User Reader+ access"""
    query = request.GET.get("q", "")

    if len(query) < 2:
        return JsonResponse({"users": []})

    from django.db.models import Q

    users = CustomUser.objects.filter(
        Q(username__icontains=query)
        | Q(email__icontains=query)
        | Q(phone_number__icontains=query)
        | Q(full_name__icontains=query)
    )[:10]

    user_data = []
    for user in users:
        user_data.append(
            {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "full_name": user.full_name,
                "is_active": user.is_active,
                "date_joined": user.date_joined.strftime("%Y-%m-%d"),
            }
        )

    return JsonResponse({"users": user_data})


@login_required
@requires_user_manager
def user_bulk_actions(request):
    """Handle bulk actions on users - User Manager+ access"""
    if request.method != "POST":
        return JsonResponse({"success": False, "error": "POST method required"})

    try:
        user_ids = request.POST.getlist("user_ids[]")
        action = request.POST.get("action")

        if not user_ids or not action:
            return JsonResponse(
                {"success": False, "error": "Missing user IDs or action"}
            )

        users = CustomUser.objects.filter(id__in=user_ids)
        count = users.count()

        if action == "activate":
            users.update(is_active=True)
            message = f"Activated {count} users"

        elif action == "deactivate":
            users.update(is_active=False)
            message = f"Deactivated {count} users"

        elif action == "grant_coins":
            amount = int(request.POST.get("coin_amount", 0))
            if amount <= 0:
                return JsonResponse({"success": False, "error": "Invalid coin amount"})

            from coin_management.services import CoinAccountService

            coin_service = CoinAccountService()

            for user in users:
                coin_service.add_coins(
                    user=user,
                    amount=amount,
                    transaction_type="earned",
                    description=f"Admin bulk grant - {request.user.username}",
                )

            message = f"Granted {amount} coins to {count} users"

        elif action == "send_notification":
            # This would integrate with your notification system
            message = f"Sent notification to {count} users"

        else:
            return JsonResponse({"success": False, "error": "Invalid action"})

        return JsonResponse({"success": True, "message": message})

    except Exception as e:
        logger.error(f"Bulk user action error: {e}")
        return JsonResponse({"success": False, "error": str(e)})


# Purchase & Revenue Management Views


@login_required
@requires_revenue_reader
def purchase_list(request):
    """Purchase orders management dashboard - Revenue Reader+ access"""
    # Get filter parameters
    status_filter = request.GET.get("status", "all")
    platform_filter = request.GET.get("platform", "all")
    date_range_type = request.GET.get("date_range_type", "all")
    days = request.GET.get("days", "all")
    date_from_str = request.GET.get("date_from", "")
    date_to_str = request.GET.get("date_to", "")
    package_filter = request.GET.get("package", "all")

    from payment_integration.models import PurchaseOrder, StoreProduct

    orders = (
        PurchaseOrder.objects.all()
        .select_related("user", "product")
        .order_by("-created_at")
    )

    # Apply filters
    if status_filter != "all":
        orders = orders.filter(status=status_filter)

    if platform_filter != "all":
        orders = orders.filter(platform=platform_filter)

    if package_filter != "all":
        orders = orders.filter(package_id=package_filter)

    # Apply date filter
    date_from = None
    date_to = None

    if date_range_type == "quick" and days != "all":
        try:
            days_int = int(days)
            date_from = timezone.now() - timedelta(days=days_int)
            orders = orders.filter(created_at__gte=date_from)
        except ValueError:
            pass
    elif date_range_type == "custom" and date_from_str and date_to_str:
        try:
            date_from = timezone.datetime.strptime(date_from_str, "%Y-%m-%d")
            date_to = timezone.datetime.strptime(date_to_str, "%Y-%m-%d")

            # Make timezone aware
            date_from = timezone.make_aware(
                date_from.replace(hour=0, minute=0, second=0)
            )
            date_to = timezone.make_aware(
                date_to.replace(hour=23, minute=59, second=59)
            )

            # Validate 90-day range
            if (date_to - date_from).days > 90:
                messages.warning(
                    request, "Date range cannot exceed 90 days. Showing last 90 days."
                )
                date_from = date_to - timedelta(days=90)

            # Validate 6-month history limit
            six_months_ago = timezone.now() - timedelta(days=180)
            if date_from < six_months_ago:
                messages.warning(request, "Cannot view data older than 6 months.")
                date_from = six_months_ago

            orders = orders.filter(created_at__gte=date_from, created_at__lte=date_to)
        except ValueError:
            messages.error(request, "Invalid date format. Please try again.")

    # Pagination
    paginator = Paginator(orders, 25)
    page_number = request.GET.get("page")
    page_obj = paginator.get_page(page_number)

    # Get statistics
    from django.db.models import Sum

    total_orders = PurchaseOrder.objects.count()
    completed_orders = PurchaseOrder.objects.filter(status="completed").count()
    total_revenue = (
        PurchaseOrder.objects.filter(status="completed").aggregate(total=Sum("amount"))[
            "total"
        ]
        or 0
    )

    # Calculate success rate
    success_rate = (completed_orders * 100 / total_orders) if total_orders > 0 else 0

    # Get all coin packages for filter dropdown
    coin_packages = StoreProduct.objects.filter(
        is_active=True, product_type=StoreProduct.ProductType.COIN_PACKAGE
    ).order_by("name")

    context = {
        "page_obj": page_obj,
        "orders": page_obj,
        "status_filter": status_filter,
        "platform_filter": platform_filter,
        "date_range_type": date_range_type,
        "days": days,
        "date_from": date_from_str,
        "date_to": date_to_str,
        "package_filter": package_filter,
        "coin_packages": coin_packages,
        "total_orders": total_orders,
        "completed_orders": completed_orders,
        "total_revenue": total_revenue,
        "success_rate": success_rate,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/purchase_list.html", context)


@login_required
@requires_revenue_reader
def export_purchase_orders(request):
    """Export purchase orders to CSV - Revenue Reader+ access"""
    try:
        import csv
        from datetime import timedelta

        from django.http import HttpResponse
        from django.utils import timezone

        from payment_integration.models import PurchaseOrder

        # Get filter parameters (same as purchase_list)
        status_filter = request.GET.get("status", "all")
        platform_filter = request.GET.get("platform", "all")
        package_filter = request.GET.get("package", "all")
        date_range_type = request.GET.get("date_range_type", "all")
        days = request.GET.get("days", "all")
        date_from_str = request.GET.get("date_from", "")
        date_to_str = request.GET.get("date_to", "")

        orders = (
            PurchaseOrder.objects.all()
            .select_related("user", "product")
            .order_by("-created_at")
        )

        # Apply same filters as purchase_list
        if status_filter != "all":
            orders = orders.filter(status=status_filter)

        if platform_filter != "all":
            orders = orders.filter(platform=platform_filter)

        if package_filter != "all":
            orders = orders.filter(package_id=package_filter)

        # Apply date filter (same logic as purchase_list)
        if date_range_type == "quick" and days != "all":
            try:
                days_int = int(days)
                date_from = timezone.now() - timedelta(days=days_int)
                orders = orders.filter(created_at__gte=date_from)
            except ValueError:
                pass
        elif date_range_type == "custom" and date_from_str and date_to_str:
            try:
                date_from = timezone.datetime.strptime(date_from_str, "%Y-%m-%d")
                date_to = timezone.datetime.strptime(date_to_str, "%Y-%m-%d")

                # Make timezone aware
                date_from = timezone.make_aware(
                    date_from.replace(hour=0, minute=0, second=0)
                )
                date_to = timezone.make_aware(
                    date_to.replace(hour=23, minute=59, second=59)
                )

                # Validate 90-day range
                if (date_to - date_from).days > 90:
                    date_from = date_to - timedelta(days=90)

                # Validate 6-month history limit
                six_months_ago = timezone.now() - timedelta(days=180)
                if date_from < six_months_ago:
                    date_from = six_months_ago

                orders = orders.filter(
                    created_at__gte=date_from, created_at__lte=date_to
                )
            except ValueError:
                pass

        # Create CSV response
        response = HttpResponse(content_type="text/csv")
        response["Content-Disposition"] = (
            f'attachment; filename="purchase_orders_{timezone.now().strftime("%Y%m%d_%H%M%S")}.csv"'
        )

        writer = csv.writer(response)

        # Write header
        writer.writerow(
            [
                "Order ID",
                "User Phone",
                "Package Name",
                "Coins",
                "Amount",
                "Currency",
                "Status",
                "Platform",
                "Transaction ID",
                "Store Transaction ID",
                "Order Date",
                "Completed Date",
            ]
        )

        # Write data
        for order in orders:
            # Format phone number as text to prevent scientific notation
            phone_number = ""
            if order.user and order.user.phone_number:
                # Prefix with ' to force text format in Excel
                phone_number = f"'{order.user.phone_number}"
            else:
                phone_number = "N/A"

            writer.writerow(
                [
                    str(order.id),
                    phone_number,
                    order.product.name if order.product else "N/A",
                    order.coins_to_grant if order.coins_to_grant else 0,
                    f"{order.amount:.2f}" if order.amount else "0.00",
                    order.currency if order.currency else "USD",
                    order.status.upper(),
                    order.platform.upper() if order.platform else "N/A",
                    (
                        order.revenuecat_transaction_id
                        if order.revenuecat_transaction_id
                        else "N/A"
                    ),
                    order.store_transaction_id if order.store_transaction_id else "N/A",
                    (
                        order.created_at.strftime("%Y-%m-%d %H:%M:%S")
                        if order.created_at
                        else "N/A"
                    ),
                    (
                        order.completed_at.strftime("%Y-%m-%d %H:%M:%S")
                        if order.completed_at
                        else "N/A"
                    ),
                ]
            )

        return response

    except Exception as e:
        logger.error(f"Error exporting purchase orders: {str(e)}")
        import traceback

        logger.error(traceback.format_exc())
        return JsonResponse({"error": str(e)}, status=500)


@login_required
@requires_revenue_reader
def purchase_detail(request, order_id):
    """Detailed view of a purchase order - Revenue Reader+ access"""
    from datetime import timedelta

    from payment_integration.models import PurchaseOrder

    order = get_object_or_404(PurchaseOrder, id=order_id)

    # Get related transactions
    from coin_management.models import CoinTransaction

    related_transactions = CoinTransaction.objects.filter(
        user=order.user,
        created_at__gte=order.created_at,
        created_at__lte=order.created_at + timedelta(hours=1),
    ).order_by("created_at")

    context = {
        "order": order,
        "related_transactions": related_transactions,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/purchase_detail.html", context)


@login_required
@requires_revenue_admin
def purchase_refund(request, order_id):
    """Process refund for a purchase order - Revenue Admin access required"""
    from payment_integration.models import PurchaseOrder
    from payment_integration.services import UnifiedPurchaseService

    order = get_object_or_404(PurchaseOrder, id=order_id)
    is_ajax = request.headers.get("X-Requested-With") == "XMLHttpRequest"

    if request.method == "POST":
        reason = request.POST.get("reason", "Admin refund")

        try:
            service = UnifiedPurchaseService()
            result = service.process_refund(order_id=order.id, reason=reason)

            if is_ajax:
                return JsonResponse(result)

            if result["success"]:
                messages.success(
                    request,
                    f"Refund processed: {result['coins_deducted']} coins deducted. "
                    f"New balance: {result['new_balance']}",
                )
            else:
                messages.error(request, f"Refund failed: {result['error']}")

        except Exception as e:
            logger.error(f"Refund processing error for order {order_id}: {e}")
            if is_ajax:
                return JsonResponse({"success": False, "error": str(e)})
            messages.error(request, f"Refund processing failed: {str(e)}")

    return redirect("admin_dashboard:purchase_detail", order_id=order_id)


@login_required
@requires_revenue_reader
def revenue_dashboard(request):
    """Revenue analytics and insights dashboard - Revenue Reader+ access"""
    from datetime import timedelta

    from django.db.models import Avg, Count, Sum
    from django.utils import timezone

    from coin_management.models import CoinTransaction, UserCoin
    from payment_integration.models import PurchaseOrder, StoreProduct

    # Date ranges
    today = timezone.now().date()
    week_ago = timezone.now() - timedelta(days=7)
    month_ago = timezone.now() - timedelta(days=30)

    # Revenue metrics
    revenue_stats = {
        "total_revenue": float(
            PurchaseOrder.objects.filter(status="completed").aggregate(
                total=Sum("amount")
            )["total"]
            or 0
        ),
        "monthly_revenue": float(
            PurchaseOrder.objects.filter(
                status="completed", created_at__gte=month_ago
            ).aggregate(total=Sum("amount"))["total"]
            or 0
        ),
        "weekly_revenue": float(
            PurchaseOrder.objects.filter(
                status="completed", created_at__gte=week_ago
            ).aggregate(total=Sum("amount"))["total"]
            or 0
        ),
        "daily_revenue": float(
            PurchaseOrder.objects.filter(
                status="completed", created_at__date=today
            ).aggregate(total=Sum("amount"))["total"]
            or 0
        ),
    }

    # Coin economy stats - properly connected to actual models
    coin_stats = {
        # Total coins currently held by all users (sum of all user balances)
        "total_coins_in_circulation": UserCoin.objects.aggregate(total=Sum("balance"))[
            "total"
        ]
        or 0,
        # Coins spent today (absolute value of negative amounts)
        "coins_spent_today": abs(
            CoinTransaction.objects.filter(
                transaction_type="spent", created_at__date=today
            ).aggregate(total=Sum("amount"))["total"]
            or 0
        ),
        # Average coin balance per user (not per transaction)
        "average_coins_per_user": UserCoin.objects.aggregate(avg=Avg("balance"))["avg"]
        or 0,
    }

    # Calculate derived metrics (INR currency)
    revenue_per_coin = (
        (revenue_stats["total_revenue"] / coin_stats["total_coins_in_circulation"])
        if coin_stats["total_coins_in_circulation"] > 0
        else 0
    )
    daily_average_revenue = (
        revenue_stats["monthly_revenue"] / 30
        if revenue_stats["monthly_revenue"] > 0
        else 0
    )
    coin_velocity_percentage = (
        (
            coin_stats["coins_spent_today"]
            / coin_stats["total_coins_in_circulation"]
            * 100
        )
        if coin_stats["total_coins_in_circulation"] > 0
        else 0
    )

    # Platform distribution for charts (actual data from purchase orders)
    platform_revenues = (
        PurchaseOrder.objects.filter(status="completed", created_at__gte=month_ago)
        .values("platform")
        .annotate(revenue=Sum("amount"))
    )

    platform_distribution = {
        "ios_revenue": float(
            next((p["revenue"] for p in platform_revenues if p["platform"] == "ios"), 0)
            or 0
        ),
        "android_revenue": float(
            next(
                (p["revenue"] for p in platform_revenues if p["platform"] == "android"),
                0,
            )
            or 0
        ),
        "web_revenue": float(
            next((p["revenue"] for p in platform_revenues if p["platform"] == "web"), 0)
            or 0
        ),
    }

    # Top performing packages
    top_packages = (
        StoreProduct.objects.filter(product_type=StoreProduct.ProductType.COIN_PACKAGE)
        .annotate(
            order_count=Count("coin_orders"),
            total_revenue=Sum(
                "coin_orders__amount",
                filter=models.Q(coin_orders__status="completed"),
            ),
        )
        .order_by("-order_count")[:5]
    )

    # Daily revenue trend (last 30 days)
    daily_revenue = []
    for i in range(29, -1, -1):
        target_date = today - timedelta(days=i)
        revenue = (
            PurchaseOrder.objects.filter(
                status="completed", created_at__date=target_date
            ).aggregate(total=Sum("amount"))["total"]
            or 0
        )

        daily_revenue.append(
            {"date": target_date.strftime("%Y-%m-%d"), "revenue": float(revenue)}
        )

    context = {
        "revenue_stats": revenue_stats,
        "coin_stats": coin_stats,
        "top_packages": top_packages,
        "daily_revenue": daily_revenue,
        "revenue_per_coin": revenue_per_coin,
        "daily_average_revenue": daily_average_revenue,
        "coin_velocity_percentage": coin_velocity_percentage,
        "platform_distribution": platform_distribution,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/revenue_dashboard.html", context)


# Enhanced Analytics AJAX Endpoints


@login_required
@requires_any_cms_role
def get_user_analytics(request):
    """AJAX endpoint for user analytics data - Any CMS role can view"""
    try:
        from datetime import timedelta

        from django.utils import timezone

        # User registration trends (last 30 days)
        registration_data = []
        for i in range(29, -1, -1):
            date = timezone.now().date() - timedelta(days=i)
            count = CustomUser.objects.filter(date_joined__date=date).count()
            registration_data.append(
                {"date": date.strftime("%Y-%m-%d"), "registrations": count}
            )

        # User activity stats
        thirty_days_ago = timezone.now() - timedelta(days=30)
        active_users = CustomUser.objects.filter(
            last_login__gte=thirty_days_ago
        ).count()

        # Language distribution
        from language.models import Language
        from user_management.models import UserPreference as UP

        language_stats = []
        for lang in Language.objects.all():
            user_count = UP.objects.filter(audio_language=lang).count()
            if user_count > 0:
                language_stats.append({"language": lang.name, "users": user_count})

        return JsonResponse(
            {
                "success": True,
                "data": {
                    "registration_trends": registration_data,
                    "active_users": active_users,
                    "language_distribution": language_stats,
                },
            }
        )

    except Exception as e:
        logger.error(f"Error fetching user analytics: {e}")
        return JsonResponse({"success": False, "error": str(e)})


@login_required
@requires_revenue_reader
def get_revenue_analytics(request):
    """AJAX endpoint for revenue analytics data - Revenue Reader+ access"""
    try:
        from datetime import timedelta

        from django.db.models import Count, Sum
        from django.utils import timezone

        from payment_integration.models import PurchaseOrder

        # Revenue trends (last 30 days)
        revenue_data = []
        for i in range(29, -1, -1):
            date = timezone.now().date() - timedelta(days=i)
            revenue = (
                PurchaseOrder.objects.filter(
                    status="completed", created_at__date=date
                ).aggregate(total=Sum("amount"))["total"]
                or 0
            )

            revenue_data.append(
                {"date": date.strftime("%Y-%m-%d"), "revenue": float(revenue)}
            )

        # Platform distribution
        platform_stats = (
            PurchaseOrder.objects.filter(status="completed")
            .values("platform")
            .annotate(count=Count("id"), revenue=Sum("amount"))
        )

        return JsonResponse(
            {
                "success": True,
                "data": {
                    "revenue_trends": revenue_data,
                    "platform_distribution": list(platform_stats),
                },
            }
        )

    except Exception as e:
        logger.error(f"Error fetching revenue analytics: {e}")
        return JsonResponse({"success": False, "error": str(e)})


@login_required
@requires_any_cms_role
def handle_user_actions(request):
    """AJAX endpoint for user management actions - Any CMS role (note: should be restricted by business logic)"""
    if request.method != "POST":
        return JsonResponse({"success": False, "error": "POST method required"})

    try:
        action = request.POST.get("action")
        user_id = request.POST.get("user_id")

        if not action or not user_id:
            return JsonResponse(
                {"success": False, "error": "Missing action or user ID"}
            )

        user = get_object_or_404(CustomUser.all_objects, id=user_id)

        if action == "grant_coins":
            amount = int(request.POST.get("amount", 0))
            description = request.POST.get("description", "Admin grant")

            if amount <= 0:
                return JsonResponse(
                    {"success": False, "error": "Amount must be greater than 0"}
                )

            from coin_management.services import CoinAccountService

            coin_service = CoinAccountService()
            coin_service.add_coins(
                user=user,
                amount=amount,
                transaction_type="earned",
                description=description,
            )

            return JsonResponse(
                {
                    "success": True,
                    "message": f"Granted {amount} coins to {user.username}",
                }
            )

        elif action == "unlock_episode":
            episode_id = request.POST.get("episode_id")
            from contents.models import Episode
            from user_progress.services import EpisodeUnlockService

            episode = get_object_or_404(Episode, id=episode_id)
            unlock_service = EpisodeUnlockService()

            unlock_service.unlock_episode(
                user=user,
                episode=episode,
                unlock_method="admin",
                admin_user=request.user,
            )

            return JsonResponse(
                {
                    "success": True,
                    "message": f'Unlocked episode "{episode.title}" for {user.username}',
                }
            )

        else:
            return JsonResponse({"success": False, "error": "Invalid action"})

    except Exception as e:
        logger.error(f"User action error: {e}")
        return JsonResponse({"success": False, "error": str(e)})


@login_required
@requires_coin_permission("read")  # At least read permission required to view packages
def coin_package_management(request):
    """Coin package management view - Requires coin read permission minimum"""
    from django.db.models import Sum

    from payment_integration.models import (
        CoinProductConfig,
        CoinSystemConfig,
        StoreProduct,
    )

    # Handle POST requests for package operations
    if request.method == "POST":
        action = request.POST.get("action")

        if action == "create_package":
            if not (
                request.user.is_superuser
                or check_role_permission(request.user, "coin", "create")
            ):
                messages.error(
                    request, "You do not have permission to create coin packages."
                )
                return redirect("admin_dashboard:coin_package_management")

            try:

                product_id = (
                    request.POST.get("platform_store_id", "")
                    or f"coin_{StoreProduct.objects.count() + 1}"
                )
                sp = StoreProduct.objects.create(
                    product_id=product_id,
                    product_type="coin_package",
                    name=request.POST.get("name"),
                    price=request.POST.get("price"),
                    currency=request.POST.get("currency", "INR"),
                    display_order=int(request.POST.get("display_order", 0)),
                    revenuecat_product_id=request.POST.get("revenuecat_product_id")
                    or None,
                    platform_store_id=request.POST.get("platform_store_id", ""),
                    is_active=bool(request.POST.get("is_active")),
                )
                CoinProductConfig.objects.create(
                    store_product=sp,
                    coins=int(request.POST.get("coins")),
                    bonus_coins=int(request.POST.get("bonus_coins", 0)),
                    for_new_users_only=bool(request.POST.get("for_new_users_only")),
                )
                messages.success(
                    request, f'Coin package "{sp.name}" created successfully!'
                )
            except Exception as e:
                messages.error(request, f"Error creating package: {str(e)}")

        elif action == "update_package":
            if not (
                request.user.is_superuser
                or check_role_permission(request.user, "coin", "update")
            ):
                messages.error(
                    request, "You do not have permission to update coin packages."
                )
                return redirect("admin_dashboard:coin_package_management")

            try:
                sp = StoreProduct.objects.get(id=request.POST.get("package_id"))
                sp.name = request.POST.get("name")
                sp.price = request.POST.get("price")
                sp.currency = request.POST.get("currency", "INR")
                sp.display_order = int(request.POST.get("display_order", 0))
                sp.revenuecat_product_id = (
                    request.POST.get("revenuecat_product_id") or None
                )
                sp.platform_store_id = request.POST.get("platform_store_id", "")
                sp.is_active = bool(request.POST.get("is_active"))
                sp.save()

                config, _ = CoinProductConfig.objects.get_or_create(store_product=sp)
                config.coins = int(request.POST.get("coins"))
                config.bonus_coins = int(request.POST.get("bonus_coins", 0))
                config.for_new_users_only = bool(request.POST.get("for_new_users_only"))
                config.save()

                messages.success(
                    request, f'Coin package "{sp.name}" updated successfully!'
                )
            except StoreProduct.DoesNotExist:
                messages.error(request, "Package not found.")
            except Exception as e:
                messages.error(request, f"Error updating package: {str(e)}")

        elif action == "update_coin_system_config":
            if not (
                request.user.is_superuser
                or check_role_permission(request.user, "coin", "update")
            ):
                messages.error(
                    request,
                    "You do not have permission to update coin system settings.",
                )
                return redirect("admin_dashboard:coin_package_management")

            try:
                validity_days = int(request.POST.get("new_user_validity_days", 7))
                if validity_days < 0:
                    raise ValueError("Validity days must be non-negative.")
                config = CoinSystemConfig.get_solo()
                config.new_user_validity_days = validity_days
                config.save()
                messages.success(
                    request,
                    f"New user validity updated to {validity_days} day(s).",
                )
            except (ValueError, TypeError) as e:
                messages.error(request, f"Invalid value: {str(e)}")

        return redirect("admin_dashboard:coin_package_management")

    # Get coin packages from StoreProduct
    from payment_integration.models import StoreProduct

    store_products = (
        StoreProduct.objects.filter(product_type="coin_package")
        .prefetch_related("coin_configs")
        .order_by("-created_at")
    )

    # Build template-compatible package objects
    packages = []
    for sp in store_products:
        config = sp.coin_configs.first()
        sp.coins = config.coins if config else 0
        sp.bonus_coins = config.bonus_coins if config else 0
        sp.total_coins = (config.total_coins) if config else 0
        sp.for_new_users_only = config.for_new_users_only if config else False
        sp.platform_store_id = sp.platform_store_id or ""
        # Purchase stats from StoreProduct orders
        completed = sp.coin_orders.filter(status="completed")
        sp.total_orders = sp.coin_orders.count()
        sp.completed_orders = completed.count()
        sp.total_revenue = completed.aggregate(total=Sum("amount"))["total"] or 0
        sp.price_per_coin = float(sp.price) / sp.coins if sp.coins > 0 else 0
        packages.append(sp)

    coin_system_config = CoinSystemConfig.get_solo()

    if packages:
        avg_package_price = sum(float(p.price) for p in packages) / len(packages)
        total_coin_value = sum(p.coins for p in packages)
        active_packages_count = sum(1 for p in packages if p.is_active)
    else:
        avg_package_price = 0
        total_coin_value = 0
        active_packages_count = 0

    context = {
        "packages": packages,
        "avg_package_price": avg_package_price,
        "total_coin_value": total_coin_value,
        "active_packages_count": active_packages_count,
        "coin_system_config": coin_system_config,
    }

    return render(request, "admin_dashboard/coin_package_management.html", context)


@login_required
@requires_coin_manager
def coin_package_toggle_active(request, package_id):
    """Toggle coin package active status - Coin Manager+ access"""
    if request.method == "POST":
        from payment_integration.models import StoreProduct

        package = get_object_or_404(
            StoreProduct, id=package_id, product_type="coin_package"
        )
        package.is_active = not package.is_active
        package.save(update_fields=["is_active"])

        status = "enabled" if package.is_active else "disabled"
        messages.success(request, f"Package {status}")

        try:
            from core.analytics_middleware import capture_event

            capture_event(
                request.user.id,
                "coin_package_toggled",
                {
                    "package_id": package.id,
                    "package_name": package.name,
                    "new_status": "active" if package.is_active else "inactive",
                },
            )
        except Exception:
            pass

    return redirect("admin_dashboard:coin_package_management")


# ============================================================
# SUBSCRIPTION MANAGEMENT VIEWS
# ============================================================


@login_required
@requires_revenue_reader
def subscription_plan_management(request):
    """Subscription plan management view - Revenue Reader+ access"""
    from decimal import Decimal

    from django.db.models import Count, Sum

    from payment_integration.models import (
        StoreProduct,
        SubscriptionProductConfig,
        UserSubscription,
    )

    # Handle POST requests for plan operations
    if request.method == "POST":
        action = request.POST.get("action")

        if action == "create_plan":
            if not (
                request.user.is_superuser
                or check_role_permission(request.user, "revenue", "create")
            ):
                messages.error(
                    request, "You do not have permission to create subscription plans."
                )
                return redirect("admin_dashboard:subscription_plan_management")

            try:

                product_id = (
                    request.POST.get("revenuecat_product_id", "")
                    or f"sub_{StoreProduct.objects.count() + 1}"
                )
                sp = StoreProduct.objects.create(
                    product_id=product_id,
                    product_type="subscription",
                    name=request.POST.get("name"),
                    description=request.POST.get("description", ""),
                    price=Decimal(request.POST.get("price")),
                    currency=request.POST.get("currency", "INR"),
                    revenuecat_product_id=request.POST.get("revenuecat_product_id")
                    or None,
                    display_order=int(request.POST.get("display_order", 0)),
                    is_active=bool(request.POST.get("is_active")),
                )
                SubscriptionProductConfig.objects.create(
                    store_product=sp,
                    billing_period=request.POST.get("billing_period"),
                    monthly_coin_grant=int(request.POST.get("monthly_coin_grant", 0)),
                    ad_free=bool(request.POST.get("ad_free")),
                    early_access=bool(request.POST.get("early_access")),
                    exclusive_content=bool(request.POST.get("exclusive_content")),
                    revenuecat_entitlement_id=request.POST.get(
                        "revenuecat_entitlement_id", "premium_access"
                    ),
                )
                messages.success(
                    request, f'Subscription plan "{sp.name}" created successfully!'
                )
            except Exception as e:
                messages.error(request, f"Error creating plan: {str(e)}")

        elif action == "update_plan":
            if not (
                request.user.is_superuser
                or check_role_permission(request.user, "revenue", "update")
            ):
                messages.error(
                    request, "You do not have permission to update subscription plans."
                )
                return redirect("admin_dashboard:subscription_plan_management")

            try:
                sp = StoreProduct.objects.get(id=request.POST.get("plan_id"))
                sp.name = request.POST.get("name")
                sp.description = request.POST.get("description", "")
                sp.price = Decimal(request.POST.get("price"))
                sp.currency = request.POST.get("currency", "INR")
                sp.revenuecat_product_id = (
                    request.POST.get("revenuecat_product_id") or None
                )
                sp.display_order = int(request.POST.get("display_order", 0))
                sp.is_active = bool(request.POST.get("is_active"))
                sp.save()

                config, _ = SubscriptionProductConfig.objects.get_or_create(
                    store_product=sp
                )
                config.billing_period = request.POST.get("billing_period")
                config.monthly_coin_grant = int(
                    request.POST.get("monthly_coin_grant", 0)
                )
                config.ad_free = bool(request.POST.get("ad_free"))
                config.early_access = bool(request.POST.get("early_access"))
                config.exclusive_content = bool(request.POST.get("exclusive_content"))
                config.revenuecat_entitlement_id = request.POST.get(
                    "revenuecat_entitlement_id", "premium_access"
                )
                config.save()

                messages.success(
                    request, f'Subscription plan "{sp.name}" updated successfully!'
                )
            except StoreProduct.DoesNotExist:
                messages.error(request, "Plan not found.")
            except Exception as e:
                messages.error(request, f"Error updating plan: {str(e)}")

        return redirect("admin_dashboard:subscription_plan_management")

    # Get subscription plans from StoreProduct
    from payment_integration.models import StoreProduct

    store_products = (
        StoreProduct.objects.filter(product_type="subscription")
        .prefetch_related("subscription_configs")
        .order_by("display_order", "-created_at")
    )

    plans = []
    for sp in store_products:
        config = sp.subscription_configs.first()
        sp.billing_period = config.billing_period if config else "monthly"
        sp.monthly_coin_grant = config.monthly_coin_grant if config else 0
        sp.ad_free = config.ad_free if config else False
        sp.early_access = config.early_access if config else False
        sp.exclusive_content = config.exclusive_content if config else False
        sp.revenuecat_entitlement_id = (
            config.revenuecat_entitlement_id if config else ""
        )
        # Subscriber stats from StoreProduct subscriptions
        sp.subscriber_count = UserSubscription.objects.filter(
            product=sp, status="active", expires_at__gt=timezone.now()
        ).count()
        sp.total_subscribers = UserSubscription.objects.filter(product=sp).count()
        plans.append(sp)

    total_plans = len(plans)
    active_plans_count = sum(1 for p in plans if p.is_active)

    active_subscribers = UserSubscription.objects.filter(
        status="active", expires_at__gt=timezone.now()
    ).count()

    total_subscription_revenue = (
        UserSubscription.objects.filter(status__in=["active", "cancelled", "expired"])
        .select_related("product")
        .aggregate(total=Sum("product__price"))["total"]
        or 0
    )

    from .permissions import user_permissions as get_user_permissions

    permissions_context = get_user_permissions(request)

    context = {
        "plans": plans,
        "total_plans": total_plans,
        "active_plans_count": active_plans_count,
        "active_subscribers": active_subscribers,
        "total_subscription_revenue": total_subscription_revenue,
        "is_super_admin": request.user.is_superuser,
        **permissions_context,
    }

    return render(
        request,
        "admin_dashboard/subscription_plan_management.html",
        context,
    )


@login_required
@requires_revenue_reader
def subscription_plan_toggle_active(request, plan_id):
    """Toggle subscription plan active status - Revenue Reader+ access"""
    if request.method == "POST":
        from payment_integration.models import StoreProduct

        if not (
            request.user.is_superuser
            or check_role_permission(request.user, "revenue", "update")
        ):
            messages.error(
                request, "You do not have permission to modify subscription plans."
            )
            return redirect("admin_dashboard:subscription_plan_management")

        plan = get_object_or_404(StoreProduct, id=plan_id, product_type="subscription")
        plan.is_active = not plan.is_active
        plan.save(update_fields=["is_active"])

        status = "enabled" if plan.is_active else "disabled"
        messages.success(request, f'Plan "{plan.name}" {status}')

    return redirect("admin_dashboard:subscription_plan_management")


@login_required
@requires_super_admin
def subscription_plan_delete(request, plan_id):
    """Delete a subscription plan (StoreProduct) - Super Admin only"""
    if request.method == "POST":
        from payment_integration.models import StoreProduct, UserSubscription

        plan = get_object_or_404(
            StoreProduct, id=plan_id, product_type=StoreProduct.ProductType.SUBSCRIPTION
        )

        # Check if there are active subscribers
        active_subscribers = UserSubscription.objects.filter(
            product=plan, status="active", expires_at__gt=timezone.now()
        ).count()

        if active_subscribers > 0:
            messages.error(
                request,
                f'Cannot delete "{plan.name}" - there are {active_subscribers} active subscribers. '
                f"Deactivate the plan instead or wait for subscriptions to expire.",
            )
            return redirect("admin_dashboard:subscription_plan_management")

        plan_name = plan.name
        plan.delete()

        messages.success(request, f'Subscription plan "{plan_name}" has been deleted.')

        logger.info(
            f"Subscription plan {plan_id} ({plan_name}) deleted by {request.user.email}"
        )

    return redirect("admin_dashboard:subscription_plan_management")


@login_required
@requires_revenue_reader
def user_subscription_list(request):
    """List all user subscriptions - Revenue Reader+ access"""
    from payment_integration.models import StoreProduct, UserSubscription

    # Get filter parameters
    status_filter = request.GET.get("status", "all")
    plan_filter = request.GET.get("plan", "all")
    search_query = request.GET.get("search", "").strip()

    # Base queryset
    subscriptions = (
        UserSubscription.objects.all()
        .select_related("user", "product")
        .order_by("-created_at")
    )

    # Apply filters
    if status_filter != "all":
        if status_filter == "active":
            subscriptions = subscriptions.filter(
                status="active", expires_at__gt=timezone.now()
            )
        elif status_filter == "expiring_soon":
            week_from_now = timezone.now() + timedelta(days=7)
            subscriptions = subscriptions.filter(
                status="active",
                expires_at__gt=timezone.now(),
                expires_at__lte=week_from_now,
            )
        else:
            subscriptions = subscriptions.filter(status=status_filter)

    if plan_filter != "all":
        subscriptions = subscriptions.filter(product_id=plan_filter)

    if search_query:
        subscriptions = subscriptions.filter(
            models.Q(user__email__icontains=search_query)
            | models.Q(user__username__icontains=search_query)
            | models.Q(user__full_name__icontains=search_query)
        )

    # Pagination
    paginator = Paginator(subscriptions, 25)
    page_number = request.GET.get("page")
    page_obj = paginator.get_page(page_number)

    # Get statistics
    total_subscriptions = UserSubscription.objects.count()
    active_subscriptions = UserSubscription.objects.filter(
        status="active", expires_at__gt=timezone.now()
    ).count()
    expiring_soon = UserSubscription.objects.filter(
        status="active",
        expires_at__gt=timezone.now(),
        expires_at__lte=timezone.now() + timedelta(days=7),
    ).count()

    # Get plans for filter dropdown
    plans = StoreProduct.objects.filter(
        is_active=True, product_type=StoreProduct.ProductType.SUBSCRIPTION
    ).order_by("display_order")

    context = {
        "page_obj": page_obj,
        "subscriptions": page_obj,
        "status_filter": status_filter,
        "plan_filter": plan_filter,
        "search_query": search_query,
        "plans": plans,
        "total_subscriptions": total_subscriptions,
        "active_subscriptions": active_subscriptions,
        "expiring_soon": expiring_soon,
    }

    return render(request, "admin_dashboard/user_subscription_list.html", context)


@login_required
@requires_revenue_reader
def user_subscription_detail(request, subscription_id):
    """View subscription details - Revenue Reader+ access"""
    from payment_integration.models import UserSubscription

    subscription = get_object_or_404(
        UserSubscription.objects.select_related("user", "product"), id=subscription_id
    )

    # Calculate days remaining
    if subscription.expires_at > timezone.now():
        days_remaining = (subscription.expires_at - timezone.now()).days
    else:
        days_remaining = 0

    # Get subscription history for this user
    user_subscriptions = (
        UserSubscription.objects.filter(user=subscription.user)
        .select_related("product")
        .order_by("-created_at")[:10]
    )

    # Get user permissions for template
    from .permissions import user_permissions as get_user_permissions

    permissions_context = get_user_permissions(request)

    context = {
        "subscription": subscription,
        "days_remaining": days_remaining,
        "user_subscriptions": user_subscriptions,
        "is_super_admin": request.user.is_superuser,
        **permissions_context,
    }

    return render(request, "admin_dashboard/user_subscription_detail.html", context)


@login_required
@requires_revenue_reader
def user_subscription_extend(request, subscription_id):
    """Extend a user's subscription - Revenue Manager+ access"""
    if request.method == "POST":
        from payment_integration.models import UserSubscription
        from payment_integration.services import BILLING_PERIOD_DAYS

        # Check update permission
        if not (
            request.user.is_superuser
            or check_role_permission(request.user, "revenue", "update")
        ):
            messages.error(
                request, "You do not have permission to extend subscriptions."
            )
            return redirect(
                "admin_dashboard:user_subscription_detail",
                subscription_id=subscription_id,
            )

        subscription = get_object_or_404(UserSubscription, id=subscription_id)
        days_to_extend = int(request.POST.get("days", 0))

        if days_to_extend > 0:
            # Extend from current expiry or now, whichever is later
            base_date = max(subscription.expires_at, timezone.now())
            subscription.expires_at = base_date + timedelta(days=days_to_extend)
            subscription.status = "active"
            subscription.save()

            messages.success(
                request,
                f"Subscription extended by {days_to_extend} days until {subscription.expires_at.strftime('%Y-%m-%d')}",
            )

            # Log the action
            logger.info(
                f"Subscription {subscription_id} extended by {days_to_extend} days "
                f"by admin {request.user.email}"
            )
        else:
            messages.error(request, "Please enter a valid number of days to extend.")

    return redirect(
        "admin_dashboard:user_subscription_detail", subscription_id=subscription_id
    )


@login_required
@requires_revenue_reader
def user_subscription_cancel(request, subscription_id):
    """Cancel a user's subscription - Revenue Manager+ access"""
    if request.method == "POST":
        from payment_integration.models import UserSubscription

        # Check update permission
        if not (
            request.user.is_superuser
            or check_role_permission(request.user, "revenue", "update")
        ):
            messages.error(
                request, "You do not have permission to cancel subscriptions."
            )
            return redirect(
                "admin_dashboard:user_subscription_detail",
                subscription_id=subscription_id,
            )

        subscription = get_object_or_404(UserSubscription, id=subscription_id)
        immediate = request.POST.get("immediate") == "true"

        subscription.cancelled_at = timezone.now()
        subscription.auto_renew = False

        if immediate:
            subscription.status = "cancelled"
            subscription.expires_at = timezone.now()
            messages.success(request, "Subscription cancelled immediately.")
        else:
            subscription.status = "cancelled"
            messages.success(
                request,
                f"Subscription cancelled. Access continues until {subscription.expires_at.strftime('%Y-%m-%d')}",
            )

        subscription.save()

        # Log the action
        logger.info(
            f"Subscription {subscription_id} cancelled (immediate={immediate}) "
            f"by admin {request.user.email}"
        )

    return redirect(
        "admin_dashboard:user_subscription_detail", subscription_id=subscription_id
    )


@login_required
@requires_revenue_reader
def user_subscription_delete(request, subscription_id):
    """Delete a user's subscription record - Super Admin only"""
    if request.method == "POST":
        from payment_integration.models import UserSubscription

        # Only super admin can delete subscription records
        if not request.user.is_superuser:
            messages.error(
                request, "Only super admins can delete subscription records."
            )
            return redirect(
                "admin_dashboard:user_subscription_detail",
                subscription_id=subscription_id,
            )

        subscription = get_object_or_404(UserSubscription, id=subscription_id)
        user_email = subscription.user.email
        plan_name = subscription.product.name

        subscription.delete()

        messages.success(
            request,
            f"Subscription for {user_email} ({plan_name}) has been deleted.",
        )

        # Log the action
        logger.info(
            f"Subscription {subscription_id} deleted by admin {request.user.email}"
        )

        return redirect("admin_dashboard:user_subscription_list")

    return redirect(
        "admin_dashboard:user_subscription_detail", subscription_id=subscription_id
    )


@login_required
@requires_revenue_reader
def subscription_management_guidelines(request):
    """
    Subscription package setup guidelines page.
    Displays comprehensive instructions for configuring subscription plans across
    Google Play Console, RevenueCat, and CMS.
    """
    context = {
        "page_title": "Subscription Package Setup Guidelines",
    }
    return render(
        request, "admin_dashboard/subscription_management_guidelines.html", context
    )


@login_required
@requires_revenue_reader
def episode_views_api(request):
    """API endpoint for episode view analytics - Revenue Reader+ access"""
    from datetime import timedelta

    from django.db.models import Count
    from django.http import JsonResponse

    # Get date range from request
    days = int(request.GET.get("days", 30))
    end_date = timezone.now()
    start_date = end_date - timedelta(days=days)

    # Get episode view data
    episode_views = (
        Episode.objects.filter(videowatchhistory__timestamp__gte=start_date)
        .annotate(view_count=Count("videowatchhistory"))
        .order_by("-view_count")[:10]
    )

    data = {
        "episodes": [
            {"title": episode.title, "views": episode.view_count, "id": episode.id}
            for episode in episode_views
        ]
    }

    return JsonResponse(data)


# ============================================================
# GENRE MANAGEMENT VIEWS
# ============================================================


@login_required
@requires_content_reader
def genre_list(request):
    """Display list of all genres - Content Reader+ access"""
    genres = Genre.objects.all().order_by("display_order", "name")

    # Count shows per genre
    for genre in genres:
        genre.shows_count = genre.shows.count()

    context = {
        "genres": genres,
        "total_genres": genres.count(),
        "active_genres": genres.filter(is_active=True).count(),
        "inactive_genres": genres.filter(is_active=False).count(),
    }

    return render(request, "admin_dashboard/genre_list.html", context)


@login_required
@requires_content_manager
def genre_create(request):
    """Create new genre with multi-language support - Content Manager+ access"""
    if request.method == "POST":
        from admin_dashboard.validators import FormValidator

        # Validate using serializer-style validator
        validator = FormValidator(request.POST)
        validator.required("name", "Genre name")
        validator.max_length("name", 50, "Genre name")
        validator.unique("name", Genre, label="Genre name")
        validator.integer("display_order", "Display order")
        validator.min_value("display_order", 0, "Display order")
        validator.boolean("is_active")

        # Optional translation fields
        validator.optional("name_ta")
        validator.optional("name_te")
        validator.optional("name_kn")
        validator.optional("name_ml")

        if not validator.is_valid():
            from django.conf import settings

            # Re-render form with errors
            validator.render_errors(request)
            return render(
                request,
                "admin_dashboard/genre_form.html",
                {"form_data": request.POST, "languages": settings.LANGUAGES},
            )

        # Get validated data
        name = validator.cleaned_data["name"]
        display_order = validator.cleaned_data.get("display_order", 0) or 0
        is_active = validator.cleaned_data.get("is_active", True)
        tag_image = request.FILES.get("tag_image")

        try:
            genre = Genre.objects.create(
                # English (required)
                name=name,
                # Tamil translation (store NULL if empty)
                name_ta=validator.cleaned_data.get("name_ta") or None,
                # Telugu translation (store NULL if empty)
                name_te=validator.cleaned_data.get("name_te") or None,
                # Kannada translation (store NULL if empty)
                name_kn=validator.cleaned_data.get("name_kn") or None,
                # Malayalam translation (store NULL if empty)
                name_ml=validator.cleaned_data.get("name_ml") or None,
                # Other fields
                display_order=display_order,
                is_active=is_active,
                tag_image=tag_image,
            )

            # Count how many languages have translations
            translation_count = sum(
                [
                    bool(genre.name_ta),
                    bool(genre.name_te),
                    bool(genre.name_kn),
                    bool(genre.name_ml),
                ]
            )

            if translation_count > 0:
                messages.success(
                    request,
                    f'Genre "{genre.name}" created with {translation_count + 1} language(s)!',
                )
            else:
                messages.success(request, f'Genre "{genre.name}" created successfully!')
                messages.info(request, "Tip: Add translations by editing the genre.")

            # Track event
            capture_event(
                request.user.id,
                "genre_created",
                {
                    "genre_id": genre.id,
                    "genre_name": genre.name,
                    "user_id": request.user.id,
                    "translation_count": translation_count,
                },
            )

            return redirect("admin_dashboard:genre_list")

        except Exception as e:
            logger.error(f"Error creating genre: {str(e)}")
            messages.error(request, f"Error creating genre: {str(e)}")

    from django.conf import settings

    context = {
        "is_edit": False,
        "languages": settings.LANGUAGES,
    }

    return render(request, "admin_dashboard/genre_form.html", context)


@login_required
@requires_content_reader
def genre_edit(request, genre_id):
    """Edit existing genre with multi-language support - Content Manager+ access"""
    genre = get_object_or_404(Genre, id=genre_id)

    # Check if this is a read-only view
    is_readonly = request.GET.get("view") == "readonly"

    if request.method == "POST" and not is_readonly:
        name = request.POST.get("name", "").strip()
        display_order = request.POST.get("display_order", 0)
        is_active = request.POST.get("is_active") == "on"
        tag_image = request.FILES.get("tag_image")

        if not name:
            messages.error(request, "Genre name is required.")
            from django.conf import settings

            return render(
                request,
                "admin_dashboard/genre_form.html",
                {
                    "genre": genre,
                    "is_edit": True,
                    "form_data": request.POST,
                    "languages": settings.LANGUAGES,
                },
            )

        # Check if genre name already exists (excluding current genre)
        if Genre.objects.filter(name__iexact=name).exclude(id=genre_id).exists():
            messages.error(request, f'Genre "{name}" already exists.')
            from django.conf import settings

            return render(
                request,
                "admin_dashboard/genre_form.html",
                {
                    "genre": genre,
                    "is_edit": True,
                    "form_data": request.POST,
                    "languages": settings.LANGUAGES,
                },
            )

        try:
            # English (required)
            genre.name = name

            # Tamil translation (store NULL if empty)
            genre.name_ta = request.POST.get("name_ta", "").strip() or None

            # Telugu translation (store NULL if empty)
            genre.name_te = request.POST.get("name_te", "").strip() or None

            # Kannada translation (store NULL if empty)
            genre.name_kn = request.POST.get("name_kn", "").strip() or None

            # Malayalam translation (store NULL if empty)
            genre.name_ml = request.POST.get("name_ml", "").strip() or None

            # Other fields
            genre.display_order = int(display_order) if display_order else 0
            genre.is_active = is_active

            # Build list of fields to update
            update_fields = [
                "name",
                "name_ta",
                "name_te",
                "name_kn",
                "name_ml",
                "display_order",
                "is_active",
            ]
            if tag_image:
                genre.tag_image = tag_image
                update_fields.append("tag_image")

            genre.save(update_fields=update_fields)

            messages.success(request, f'Genre "{genre.name}" updated successfully.')

            # Track event
            capture_event(
                request.user.id,
                "genre_updated",
                {
                    "genre_id": genre.id,
                    "genre_name": genre.name,
                    "user_id": request.user.id,
                },
            )

            # Handle Save & Continue vs Save & Exit
            if "save_continue" in request.POST:
                return redirect("admin_dashboard:genre_edit", genre_id=genre.id)
            return redirect("admin_dashboard:genre_list")

        except Exception as e:
            logger.error(f"Error updating genre: {str(e)}")
            messages.error(request, f"Error updating genre: {str(e)}")

    from django.conf import settings

    context = {
        "genre": genre,
        "is_edit": True,
        "is_readonly": is_readonly,
        "languages": settings.LANGUAGES,
    }

    return render(request, "admin_dashboard/genre_form.html", context)


@login_required
@requires_content_admin
def genre_delete(request, genre_id):
    """Delete genre - Content Admin only"""
    if request.method == "POST":
        genre = get_object_or_404(Genre, id=genre_id)

        # Check if genre has associated shows
        shows_count = genre.shows.count()
        if shows_count > 0:
            messages.error(
                request,
                f'Cannot delete genre "{genre.name}". It has {shows_count} show(s) associated with it. '
                "Please reassign or delete those shows first.",
            )
            return redirect("admin_dashboard:genre_list")

        genre_name = genre.name

        try:
            genre.delete()
            messages.success(request, f'Genre "{genre_name}" deleted successfully.')

            # Track event
            capture_event(
                request.user.id,
                "genre_deleted",
                {"genre_name": genre_name, "user_id": request.user.id},
            )

        except Exception as e:
            logger.error(f"Error deleting genre: {str(e)}")
            messages.error(request, f"Error deleting genre: {str(e)}")

    return redirect("admin_dashboard:genre_list")


@login_required
@requires_content_manager
def genre_toggle_active(request, genre_id):
    """Toggle genre active status - Content Manager+ access"""
    if request.method == "POST":
        genre = get_object_or_404(Genre, id=genre_id)
        genre.is_active = not genre.is_active
        genre.save()

        status = "activated" if genre.is_active else "deactivated"
        messages.success(request, f'Genre "{genre.name}" {status} successfully.')

        # Track event
        capture_event(
            request.user.id,
            "genre_toggled",
            {
                "genre_id": genre.id,
                "genre_name": genre.name,
                "is_active": genre.is_active,
                "user_id": request.user.id,
            },
        )

    return redirect("admin_dashboard:genre_list")


# ============================================================
# LANGUAGE MANAGEMENT VIEWS
# ============================================================


@login_required
@requires_content_reader
def language_list(request):
    """Display list of all languages - Content Reader+ access"""
    languages = Language.objects.all().order_by("name")

    # Count episodes using translation fields for each language

    for language in languages:
        # Count episodes that have video for this language
        lang_code = language.code
        count = 0
        for episode in Episode.objects.all():
            cf_video = episode.get_language_video_id(lang_code, "cloudflare")
            bunny_video = episode.get_language_video_id(lang_code, "bunny")
            if cf_video or bunny_video:
                count += 1
        language.tracks_count = count

    context = {
        "languages": languages,
        "total_languages": languages.count(),
    }

    return render(request, "admin_dashboard/language_list.html", context)


@login_required
@requires_content_manager
def language_create(request):
    """Create new language - Content Manager+ access"""
    if request.method == "POST":
        code = request.POST.get("code", "").strip().lower()
        name = request.POST.get("name", "").strip()
        native_name = request.POST.get("native_name", "").strip()
        image = request.FILES.get("image")

        if not code or not name:
            messages.error(request, "Language code and name are required.")
            return render(
                request,
                "admin_dashboard/language_form.html",
                {"form_data": request.POST},
            )

        # Validate code format (ISO 639-1 or similar)
        if not re.match(r"^[a-z]{2,5}$", code):
            messages.error(
                request,
                'Language code must be 2-5 lowercase letters (e.g., "en", "hi", "ta").',
            )
            return render(
                request,
                "admin_dashboard/language_form.html",
                {"form_data": request.POST},
            )

        # Check if language already exists
        if Language.objects.filter(code=code).exists():
            messages.error(request, f'Language code "{code}" already exists.')
            return render(
                request,
                "admin_dashboard/language_form.html",
                {"form_data": request.POST},
            )

        try:
            language = Language.objects.create(
                code=code, name=name, native_name=native_name or name, image=image
            )

            messages.success(
                request,
                f'Language "{language.name}" ({language.code}) created successfully.',
            )

            # Track event
            capture_event(
                request.user.id,
                "language_created",
                {
                    "language_id": language.id,
                    "language_code": language.code,
                    "language_name": language.name,
                    "user_id": request.user.id,
                },
            )

            return redirect("admin_dashboard:language_list")

        except Exception as e:
            logger.error(f"Error creating language: {str(e)}")
            messages.error(request, f"Error creating language: {str(e)}")

    context = {
        "is_edit": False,
    }

    return render(request, "admin_dashboard/language_form.html", context)


@login_required
@requires_content_reader
def language_edit(request, language_id):
    """Edit existing language - Content Manager+ access"""
    language = get_object_or_404(Language, id=language_id)

    # Check if this is a read-only view
    is_readonly = request.GET.get("view") == "readonly"

    if request.method == "POST" and not is_readonly:
        code = request.POST.get("code", "").strip().lower()
        name = request.POST.get("name", "").strip()
        native_name = request.POST.get("native_name", "").strip()
        image = request.FILES.get("image")

        if not code or not name:
            messages.error(request, "Language code and name are required.")
            return render(
                request,
                "admin_dashboard/language_form.html",
                {"language": language, "is_edit": True, "form_data": request.POST},
            )

        # Validate code format
        if not re.match(r"^[a-z]{2,5}$", code):
            messages.error(
                request,
                'Language code must be 2-5 lowercase letters (e.g., "en", "hi", "ta").',
            )
            return render(
                request,
                "admin_dashboard/language_form.html",
                {"language": language, "is_edit": True, "form_data": request.POST},
            )

        # Check if language code already exists (excluding current language)
        if Language.objects.filter(code=code).exclude(id=language_id).exists():
            messages.error(request, f'Language code "{code}" already exists.')
            return render(
                request,
                "admin_dashboard/language_form.html",
                {"language": language, "is_edit": True, "form_data": request.POST},
            )

        try:
            language.code = code
            language.name = name
            language.native_name = native_name or name

            update_fields = ["code", "name", "native_name"]
            if image:
                language.image = image
                update_fields.append("image")

            language.save(update_fields=update_fields)

            messages.success(
                request, f'Language "{language.name}" updated successfully.'
            )

            # Track event
            capture_event(
                request.user.id,
                "language_updated",
                {
                    "language_id": language.id,
                    "language_code": language.code,
                    "language_name": language.name,
                    "user_id": request.user.id,
                },
            )

            # Handle Save & Continue vs Save & Exit
            if "save_continue" in request.POST:
                return redirect(
                    "admin_dashboard:language_edit", language_id=language.id
                )
            return redirect("admin_dashboard:language_list")

        except Exception as e:
            logger.error(f"Error updating language: {str(e)}")
            messages.error(request, f"Error updating language: {str(e)}")

    context = {
        "language": language,
        "is_edit": True,
        "is_readonly": is_readonly,
    }

    return render(request, "admin_dashboard/language_form.html", context)


@login_required
@requires_content_admin
def language_delete(request, language_id):
    """Delete language - Content Admin only"""
    if request.method == "POST":
        language = get_object_or_404(Language, id=language_id)

        # Check if language has videos in any episodes using translation fields
        lang_code = language.code
        tracks_count = 0
        for episode in Episode.objects.all():
            cf_video = episode.get_language_video_id(lang_code, "cloudflare")
            bunny_video = episode.get_language_video_id(lang_code, "bunny")
            if cf_video or bunny_video:
                tracks_count += 1

        if tracks_count > 0:
            messages.error(
                request,
                f'Cannot delete language "{language.name}". It has {tracks_count} episode(s) with videos. '
                "Please remove those videos first.",
            )
            return redirect("admin_dashboard:language_list")

        language_name = language.name

        try:
            language.delete()
            messages.success(
                request, f'Language "{language_name}" deleted successfully.'
            )

            # Track event
            capture_event(
                request.user.id,
                "language_deleted",
                {"language_name": language_name, "user_id": request.user.id},
            )

        except Exception as e:
            logger.error(f"Error deleting language: {str(e)}")
            messages.error(request, f"Error deleting language: {str(e)}")

    return redirect("admin_dashboard:language_list")


# ============================================================
# USER LOGIN HISTORY VIEW
# ============================================================


@login_required
@requires_user_reader
def user_login_history(request, user_id):
    """View user's login history - User Reader+ access"""
    user = get_object_or_404(CustomUser.all_objects, id=user_id)

    # Get filter parameters
    days = request.GET.get("days", "30")
    limit = request.GET.get("limit", "15")  # Changed default to 15
    page = request.GET.get("page", 1)

    # Get login history
    from user_management.models import LoginHistory

    login_query = LoginHistory.objects.filter(user=user).order_by("-login_time")

    # Apply date filter
    if days != "all":
        try:
            days_int = int(days)
            date_from = timezone.now() - timedelta(days=days_int)
            login_query = login_query.filter(login_time__gte=date_from)
        except ValueError:
            pass

    total_count = login_query.count()

    # Apply pagination
    if limit == "all":
        login_history = login_query
        paginated_history = None
    else:
        try:
            limit_int = int(limit)
        except ValueError:
            limit_int = 15

        paginator = Paginator(login_query, limit_int)
        try:
            paginated_history = paginator.page(page)
        except Exception:
            paginated_history = paginator.page(1)

        login_history = paginated_history.object_list

    # Get statistics
    unique_ips = login_query.values("ip_address").distinct().count()
    unique_devices = login_query.values("device_type").distinct().count()

    context = {
        "user_profile": user,
        "login_history": login_history,
        "paginated_history": paginated_history,
        "total_count": total_count,
        "unique_ips": unique_ips,
        "unique_devices": unique_devices,
        "days": days,
        "limit": limit,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/user_login_history.html", context)


@login_required
@requires_user_reader
def user_transactions(request, user_id):
    """View user's coin transactions - User Reader+ access"""
    user = get_object_or_404(CustomUser.all_objects, id=user_id)

    # Get filter parameters
    date_range_type = request.GET.get("date_range_type", "all")
    days = request.GET.get("days", "all")
    date_from_str = request.GET.get("date_from", "")
    date_to_str = request.GET.get("date_to", "")
    transaction_type = request.GET.get("type", "all")
    page_number = request.GET.get("page", 1)

    # Get transactions
    from coin_management.models import CoinTransaction

    transactions_query = CoinTransaction.objects.filter(user=user).order_by(
        "-created_at"
    )

    # Apply date filter
    date_from = None
    date_to = None

    if date_range_type == "quick" and days != "all":
        try:
            days_int = int(days)
            date_from = timezone.now() - timedelta(days=days_int)
            transactions_query = transactions_query.filter(created_at__gte=date_from)
        except ValueError:
            pass
    elif date_range_type == "custom" and date_from_str and date_to_str:
        try:
            date_from = timezone.datetime.strptime(date_from_str, "%Y-%m-%d")
            date_to = timezone.datetime.strptime(date_to_str, "%Y-%m-%d")

            # Make timezone aware
            date_from = timezone.make_aware(
                date_from.replace(hour=0, minute=0, second=0)
            )
            date_to = timezone.make_aware(
                date_to.replace(hour=23, minute=59, second=59)
            )

            # Validate 90-day range
            if (date_to - date_from).days > 90:
                messages.warning(
                    request, "Date range cannot exceed 90 days. Showing last 90 days."
                )
                date_from = date_to - timedelta(days=90)

            # Validate 6-month history limit
            six_months_ago = timezone.now() - timedelta(days=180)
            if date_from < six_months_ago:
                messages.warning(request, "Cannot view data older than 6 months.")
                date_from = six_months_ago

            transactions_query = transactions_query.filter(
                created_at__gte=date_from, created_at__lte=date_to
            )
        except ValueError:
            messages.error(request, "Invalid date format. Please try again.")

    # Apply type filter
    if transaction_type == "credit":
        transactions_query = transactions_query.filter(amount__gt=0)
    elif transaction_type == "debit":
        transactions_query = transactions_query.filter(amount__lt=0)

    total_count = transactions_query.count()

    # Pagination - 15 items per page
    paginator = Paginator(transactions_query, 15)
    transactions = paginator.get_page(page_number)

    context = {
        "user_profile": user,
        "transactions": transactions,
        "total_count": total_count,
        "date_range_type": date_range_type,
        "days": days,
        "date_from": date_from_str,
        "date_to": date_to_str,
        "transaction_type": transaction_type,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/user_transactions.html", context)


@login_required
@requires_user_reader
def user_purchases(request, user_id):
    """View user's purchase history - User Reader+ access"""
    user = get_object_or_404(CustomUser.all_objects, id=user_id)

    # Get filter parameters
    date_range_type = request.GET.get("date_range_type", "all")
    days = request.GET.get("days", "all")
    date_from_str = request.GET.get("date_from", "")
    date_to_str = request.GET.get("date_to", "")
    package_id = request.GET.get("package", "all")
    status = request.GET.get("status", "all")
    page_number = request.GET.get("page", 1)

    # Get purchases
    from payment_integration.models import PurchaseOrder, StoreProduct

    purchases_query = (
        PurchaseOrder.objects.filter(user=user)
        .select_related("product")
        .order_by("-created_at")
    )

    # Apply date filter
    date_from = None
    date_to = None

    if date_range_type == "quick" and days != "all":
        try:
            days_int = int(days)
            date_from = timezone.now() - timedelta(days=days_int)
            purchases_query = purchases_query.filter(created_at__gte=date_from)
        except ValueError:
            pass
    elif date_range_type == "custom" and date_from_str and date_to_str:
        try:
            date_from = timezone.datetime.strptime(date_from_str, "%Y-%m-%d")
            date_to = timezone.datetime.strptime(date_to_str, "%Y-%m-%d")

            # Make timezone aware
            date_from = timezone.make_aware(
                date_from.replace(hour=0, minute=0, second=0)
            )
            date_to = timezone.make_aware(
                date_to.replace(hour=23, minute=59, second=59)
            )

            # Validate 90-day range
            if (date_to - date_from).days > 90:
                messages.warning(
                    request, "Date range cannot exceed 90 days. Showing last 90 days."
                )
                date_from = date_to - timedelta(days=90)

            # Validate 6-month history limit
            six_months_ago = timezone.now() - timedelta(days=180)
            if date_from < six_months_ago:
                messages.warning(request, "Cannot view data older than 6 months.")
                date_from = six_months_ago

            purchases_query = purchases_query.filter(
                created_at__gte=date_from, created_at__lte=date_to
            )
        except ValueError:
            messages.error(request, "Invalid date format. Please try again.")

    # Apply package filter
    if package_id != "all":
        try:
            purchases_query = purchases_query.filter(product_id=int(package_id))
        except ValueError:
            pass

    # Apply status filter
    if status != "all":
        purchases_query = purchases_query.filter(status=status)

    total_count = purchases_query.count()

    # Pagination - 15 items per page
    paginator = Paginator(purchases_query, 15)
    purchases = paginator.get_page(page_number)

    # Get all coin packages for filter dropdown
    coin_packages = StoreProduct.objects.filter(
        is_active=True, product_type=StoreProduct.ProductType.COIN_PACKAGE
    ).order_by("price")

    context = {
        "user_profile": user,
        "purchases": purchases,
        "total_count": total_count,
        "date_range_type": date_range_type,
        "days": days,
        "date_from": date_from_str,
        "date_to": date_to_str,
        "package_id": package_id,
        "status": status,
        "coin_packages": coin_packages,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/user_purchases.html", context)


@login_required
@requires_user_reader
def user_watch_history(request, user_id):
    """View user's watch history - User Reader+ access"""
    user = get_object_or_404(CustomUser.all_objects, id=user_id)

    # Get filter parameters
    date_range_type = request.GET.get("date_range_type", "all")
    days = request.GET.get("days", "all")
    date_from_str = request.GET.get("date_from", "")
    date_to_str = request.GET.get("date_to", "")
    completion = request.GET.get("completion", "all")
    page_number = request.GET.get("page", 1)

    # Get watch history
    from user_progress.models import VideoWatchHistory

    watch_query = (
        VideoWatchHistory.objects.filter(user=user)
        .select_related("episode__show")
        .order_by("-session_start")
    )

    # Apply date filter
    date_from = None
    date_to = None

    if date_range_type == "quick" and days != "all":
        try:
            days_int = int(days)
            date_from = timezone.now() - timedelta(days=days_int)
            watch_query = watch_query.filter(session_start__gte=date_from)
        except ValueError:
            pass
    elif date_range_type == "custom" and date_from_str and date_to_str:
        try:
            date_from = timezone.datetime.strptime(date_from_str, "%Y-%m-%d")
            date_to = timezone.datetime.strptime(date_to_str, "%Y-%m-%d")

            # Make timezone aware
            date_from = timezone.make_aware(
                date_from.replace(hour=0, minute=0, second=0)
            )
            date_to = timezone.make_aware(
                date_to.replace(hour=23, minute=59, second=59)
            )

            # Validate 90-day range
            if (date_to - date_from).days > 90:
                messages.warning(
                    request, "Date range cannot exceed 90 days. Showing last 90 days."
                )
                date_from = date_to - timedelta(days=90)

            # Validate 6-month history limit
            six_months_ago = timezone.now() - timedelta(days=180)
            if date_from < six_months_ago:
                messages.warning(request, "Cannot view data older than 6 months.")
                date_from = six_months_ago

            watch_query = watch_query.filter(
                session_start__gte=date_from, session_start__lte=date_to
            )
        except ValueError:
            messages.error(request, "Invalid date format. Please try again.")

    # Apply completion filter
    if completion == "completed":
        watch_query = watch_query.filter(completion_percentage__gte=90)
    elif completion == "incomplete":
        watch_query = watch_query.filter(completion_percentage__lt=90)

    total_count = watch_query.count()

    # Pagination - 15 items per page
    paginator = Paginator(watch_query, 15)
    watch_history = paginator.get_page(page_number)

    # Calculate statistics
    total_watch_time = (
        watch_query.aggregate(total_time=models.Sum("watch_duration_seconds"))[
            "total_time"
        ]
        or 0
    )

    completed_count = watch_query.filter(completion_percentage__gte=90).count()

    context = {
        "user_profile": user,
        "watch_history": watch_history,
        "total_count": total_count,
        "date_range_type": date_range_type,
        "days": days,
        "date_from": date_from_str,
        "date_to": date_to_str,
        "completion": completion,
        "total_watch_time": total_watch_time / 60,  # Convert to minutes
        "completed_count": completed_count,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/user_watch_history.html", context)


# ============================================================
# COIN GRANT REPORT VIEW
# ============================================================


@login_required
@requires_coin_reader
def coin_grant_report(request):
    """Generate report of all coin grants - Coin Reader+ access"""
    from coin_management.models import CoinTransaction

    # Get filter parameters
    days = request.GET.get("days", "30")
    admin_id = request.GET.get("admin", "all")
    min_amount = request.GET.get("min_amount", "")
    max_amount = request.GET.get("max_amount", "")

    # Base query for all earned/purchased transactions
    # This includes admin grants, purchases, and any other coin additions
    grants_query = (
        CoinTransaction.objects.filter(transaction_type__in=["earned", "purchased"])
        .select_related("user")
        .order_by("-created_at")
    )

    # Apply date filter
    if days != "all":
        try:
            days_int = int(days)
            date_from = timezone.now() - timedelta(days=days_int)
            grants_query = grants_query.filter(created_at__gte=date_from)
        except ValueError:
            pass

    # Apply amount filters
    if min_amount:
        try:
            grants_query = grants_query.filter(amount__gte=int(min_amount))
        except ValueError:
            pass

    if max_amount:
        try:
            grants_query = grants_query.filter(amount__lte=int(max_amount))
        except ValueError:
            pass

    # Get all grants
    grants = grants_query[:1000]  # Limit to 1000 for performance

    # Calculate statistics
    total_grants = grants_query.count()
    total_coins_granted = (
        grants_query.aggregate(total=models.Sum("amount"))["total"] or 0
    )
    unique_users = grants_query.values("user").distinct().count()

    # Get admin list for filter (extract from descriptions)
    admins = set()
    for grant in CoinTransaction.objects.filter(
        transaction_type__in=["earned", "purchased"]
    ).values_list("description", flat=True)[:100]:
        # Extract admin name from descriptions like "Admin bulk grant - username" or "Admin grant"
        if grant and ("-" in grant or "Admin" in grant or "admin" in grant):
            if "-" in grant:
                admin_name = grant.split("-")[-1].strip()
                if admin_name:
                    admins.add(admin_name)
            else:
                admins.add("Admin")

    context = {
        "grants": grants,
        "total_grants": total_grants,
        "total_coins_granted": total_coins_granted,
        "unique_users": unique_users,
        "days": days,
        "admin_id": admin_id,
        "min_amount": min_amount,
        "max_amount": max_amount,
        "admins": sorted(list(admins)),
    }

    return render(request, "admin_dashboard/coin_grant_report.html", context)


# COINS UNLOCK DASHBOARD VIEW
# ============================================================


@login_required
@requires_coin_reader
def coins_unlock_dashboard(request):
    """Dashboard for episodes unlocked using coins - Coin Reader+ access"""
    from datetime import datetime

    from user_progress.models import UserEpisodeUnlock

    # Get filter parameters
    date_range_type = request.GET.get("date_range_type", "quick")
    days = request.GET.get("days", "30")
    date_from_str = request.GET.get("date_from", "")
    date_to_str = request.GET.get("date_to", "")
    show_id = request.GET.get("show", "all")
    episode_id = request.GET.get("episode", "all")
    user_search = request.GET.get("user", "")

    # Base query for coin unlocks only
    unlocks_query = (
        UserEpisodeUnlock.objects.filter(unlock_method="coins")
        .select_related("user", "episode", "episode__show")
        .order_by("-unlocked_at")
    )

    # Apply date filter - custom range or quick range
    if date_range_type == "custom" and date_from_str and date_to_str:
        try:
            date_from = datetime.strptime(date_from_str, "%Y-%m-%d")
            date_to = datetime.strptime(date_to_str, "%Y-%m-%d")

            # Validate: max 90 days range
            if (date_to - date_from).days > 90:
                messages.warning(
                    request, "Date range limited to 90 days. Using last 90 days."
                )
                date_from = date_to - timedelta(days=90)

            # Validate: max 6 months old
            six_months_ago = timezone.now() - timedelta(days=180)
            if timezone.make_aware(date_from) < six_months_ago:
                messages.warning(request, "Cannot query data older than 6 months.")
                date_from = six_months_ago.replace(
                    hour=0, minute=0, second=0, microsecond=0
                )

            # Apply filter
            unlocks_query = unlocks_query.filter(
                unlocked_at__gte=timezone.make_aware(date_from),
                unlocked_at__lte=timezone.make_aware(
                    date_to.replace(hour=23, minute=59, second=59)
                ),
            )
        except ValueError:
            messages.error(request, "Invalid date format")
    else:
        # Quick range
        if days != "all":
            try:
                days_int = int(days)
                # Limit to 6 months max
                if days_int > 180:
                    days_int = 180
                date_from = timezone.now() - timedelta(days=days_int)
                unlocks_query = unlocks_query.filter(unlocked_at__gte=date_from)
            except ValueError:
                pass

    # Apply show filter
    if show_id != "all":
        try:
            unlocks_query = unlocks_query.filter(episode__show_id=int(show_id))
        except ValueError:
            pass

    # Apply episode filter
    if episode_id != "all":
        try:
            unlocks_query = unlocks_query.filter(episode_id=int(episode_id))
        except ValueError:
            pass

    # Apply user search
    if user_search:
        unlocks_query = unlocks_query.filter(
            models.Q(user__username__icontains=user_search)
            | models.Q(user__email__icontains=user_search)
            | models.Q(user__phone_number__icontains=user_search)
        )

    # Pagination
    paginator = Paginator(unlocks_query, 25)  # 25 items per page
    page_number = request.GET.get("page", 1)
    unlocks = paginator.get_page(page_number)

    # Calculate statistics
    total_unlocks = unlocks_query.count()
    total_coins_spent = (
        unlocks_query.aggregate(total=models.Sum("coins_spent"))["total"] or 0
    )
    unique_users = unlocks_query.values("user").distinct().count()
    unique_episodes = unlocks_query.values("episode").distinct().count()

    # Top episodes by unlock count
    top_episodes = (
        unlocks_query.values("episode__id", "episode__title", "episode__show__title")
        .annotate(
            unlock_count=models.Count("id"), total_coins=models.Sum("coins_spent")
        )
        .order_by("-unlock_count")[:10]
    )

    # Top users by coins spent
    top_users = (
        unlocks_query.values("user__id", "user__username")
        .annotate(
            unlock_count=models.Count("id"), total_coins=models.Sum("coins_spent")
        )
        .order_by("-total_coins")[:10]
    )

    # Revenue trend (last 30 days)
    date_30_days_ago = timezone.now() - timedelta(days=30)
    daily_stats = (
        unlocks_query.filter(unlocked_at__gte=date_30_days_ago)
        .extra(select={"day": "DATE(unlocked_at)"})
        .values("day")
        .annotate(unlocks=models.Count("id"), coins=models.Sum("coins_spent"))
        .order_by("day")
    )

    # Get all shows for filter dropdown
    shows = Show.objects.filter(is_active=True).order_by("title")

    # Get ALL episodes for client-side filtering (with show_id for filtering)
    episodes = (
        Episode.objects.filter(is_active=True)
        .select_related("show")
        .order_by("show__title", "episode_number")
    )

    context = {
        "unlocks": unlocks,
        "total_unlocks": total_unlocks,
        "total_coins_spent": total_coins_spent,
        "unique_users": unique_users,
        "unique_episodes": unique_episodes,
        "top_episodes": top_episodes,
        "top_users": top_users,
        "daily_stats": list(daily_stats),
        "shows": shows,
        "episodes": episodes,
        "days": days,
        "show_id": show_id,
        "episode_id": episode_id,
        "user_search": user_search,
        "date_range_type": date_range_type,
        "date_from": date_from_str,
        "date_to": date_to_str,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/coins_unlock_dashboard.html", context)


@login_required
@requires_coin_reader
def top_episodes_by_unlocks(request):
    """Full list of episodes by unlock count - Coin Reader+ access"""
    from user_progress.models import UserEpisodeUnlock

    # Get filter parameters
    date_range_type = request.GET.get("date_range_type", "quick")
    days = request.GET.get("days", "30")
    date_from_str = request.GET.get("date_from", "")
    date_to_str = request.GET.get("date_to", "")
    show_id = request.GET.get("show", "all")

    # Base query for coin unlocks only
    unlocks_query = UserEpisodeUnlock.objects.filter(
        unlock_method="coins"
    ).select_related("user", "episode", "episode__show")

    # Apply date filter
    date_from = None
    date_to = None

    if date_range_type == "quick" and days != "all":
        try:
            days_int = int(days)
            date_from = timezone.now() - timedelta(days=days_int)
            unlocks_query = unlocks_query.filter(unlocked_at__gte=date_from)
        except ValueError:
            pass
    elif date_range_type == "custom" and date_from_str and date_to_str:
        try:
            date_from = timezone.datetime.strptime(date_from_str, "%Y-%m-%d")
            date_to = timezone.datetime.strptime(date_to_str, "%Y-%m-%d")

            # Make timezone aware
            date_from = timezone.make_aware(
                date_from.replace(hour=0, minute=0, second=0)
            )
            date_to = timezone.make_aware(
                date_to.replace(hour=23, minute=59, second=59)
            )

            # Validate 90-day range
            if (date_to - date_from).days > 90:
                messages.warning(
                    request, "Date range cannot exceed 90 days. Showing last 90 days."
                )
                date_from = date_to - timedelta(days=90)

            # Validate 6-month history limit
            six_months_ago = timezone.now() - timedelta(days=180)
            if date_from < six_months_ago:
                messages.warning(request, "Cannot view data older than 6 months.")
                date_from = six_months_ago

            unlocks_query = unlocks_query.filter(
                unlocked_at__gte=date_from, unlocked_at__lte=date_to
            )
        except ValueError:
            messages.error(request, "Invalid date format. Please try again.")

    # Apply show filter
    if show_id != "all":
        try:
            unlocks_query = unlocks_query.filter(episode__show_id=int(show_id))
        except ValueError:
            pass

    # Get all episodes with unlock statistics
    episodes_data = (
        unlocks_query.values(
            "episode__id",
            "episode__title",
            "episode__episode_number",
            "episode__show__title",
            "episode__show__id",
        )
        .annotate(
            unlock_count=models.Count("id"),
            total_coins=models.Sum("coins_spent"),
            unique_users=models.Count("user", distinct=True),
        )
        .order_by("-unlock_count")
    )

    # Pagination
    paginator = Paginator(episodes_data, 25)  # 25 items per page
    page_number = request.GET.get("page", 1)
    episodes = paginator.get_page(page_number)

    # Get all shows for filter dropdown
    shows = Show.objects.filter(is_active=True).order_by("title")

    context = {
        "episodes": episodes,
        "total_count": episodes_data.count(),
        "shows": shows,
        "date_range_type": date_range_type,
        "days": days,
        "date_from": date_from_str,
        "date_to": date_to_str,
        "show_id": show_id,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/top_episodes_by_unlocks.html", context)


@login_required
@requires_coin_reader
def top_users_by_coins(request):
    """Full list of users by coins spent - Coin Reader+ access"""
    from user_progress.models import UserEpisodeUnlock

    # Get filter parameters
    date_range_type = request.GET.get("date_range_type", "quick")
    days = request.GET.get("days", "30")
    date_from_str = request.GET.get("date_from", "")
    date_to_str = request.GET.get("date_to", "")
    show_id = request.GET.get("show", "all")
    user_search = request.GET.get("user", "")

    # Base query for coin unlocks only
    unlocks_query = UserEpisodeUnlock.objects.filter(
        unlock_method="coins"
    ).select_related("user", "episode", "episode__show")

    # Apply date filter
    date_from = None
    date_to = None

    if date_range_type == "quick" and days != "all":
        try:
            days_int = int(days)
            date_from = timezone.now() - timedelta(days=days_int)
            unlocks_query = unlocks_query.filter(unlocked_at__gte=date_from)
        except ValueError:
            pass
    elif date_range_type == "custom" and date_from_str and date_to_str:
        try:
            date_from = timezone.datetime.strptime(date_from_str, "%Y-%m-%d")
            date_to = timezone.datetime.strptime(date_to_str, "%Y-%m-%d")

            # Make timezone aware
            date_from = timezone.make_aware(
                date_from.replace(hour=0, minute=0, second=0)
            )
            date_to = timezone.make_aware(
                date_to.replace(hour=23, minute=59, second=59)
            )

            # Validate 90-day range
            if (date_to - date_from).days > 90:
                messages.warning(
                    request, "Date range cannot exceed 90 days. Showing last 90 days."
                )
                date_from = date_to - timedelta(days=90)

            # Validate 6-month history limit
            six_months_ago = timezone.now() - timedelta(days=180)
            if date_from < six_months_ago:
                messages.warning(request, "Cannot view data older than 6 months.")
                date_from = six_months_ago

            unlocks_query = unlocks_query.filter(
                unlocked_at__gte=date_from, unlocked_at__lte=date_to
            )
        except ValueError:
            messages.error(request, "Invalid date format. Please try again.")

    # Apply show filter
    if show_id != "all":
        try:
            unlocks_query = unlocks_query.filter(episode__show_id=int(show_id))
        except ValueError:
            pass

    # Apply user search
    if user_search:
        unlocks_query = unlocks_query.filter(
            models.Q(user__username__icontains=user_search)
            | models.Q(user__email__icontains=user_search)
            | models.Q(user__phone_number__icontains=user_search)
        )

    # Get all users with unlock statistics
    users_data = (
        unlocks_query.values("user__id", "user__username", "user__email")
        .annotate(
            unlock_count=models.Count("id"),
            total_coins=models.Sum("coins_spent"),
            unique_episodes=models.Count("episode", distinct=True),
        )
        .order_by("-total_coins")
    )

    # Pagination
    paginator = Paginator(users_data, 25)  # 25 items per page
    page_number = request.GET.get("page", 1)
    users = paginator.get_page(page_number)

    # Get all shows for filter dropdown
    shows = Show.objects.filter(is_active=True).order_by("title")

    context = {
        "users": users,
        "total_count": users_data.count(),
        "shows": shows,
        "date_range_type": date_range_type,
        "days": days,
        "date_from": date_from_str,
        "date_to": date_to_str,
        "show_id": show_id,
        "user_search": user_search,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/top_users_by_coins.html", context)


# ============================================================
# ORDER SUMMARY REPORT
# ============================================================


@login_required
@requires_revenue_reader
def order_summary_report(request):
    """
    Comprehensive order summary report with aggregated statistics.
    Provides insights into purchase orders, revenue, and conversion metrics.
    Revenue Reader+ access required.
    """
    from django.db.models import Avg, Count, Q, Sum
    from django.db.models.functions import TruncDate

    from payment_integration.models import PurchaseOrder, StoreProduct

    # Get filter parameters - PRESERVE exact user input
    date_range_type = request.GET.get("date_range_type", "quick")
    days = request.GET.get(
        "days", ""
    )  # Keep as submitted by user - no automatic default
    date_from_str = request.GET.get("date_from", "")
    date_to_str = request.GET.get("date_to", "")
    status_filter = request.GET.get("status", "all")
    platform_filter = request.GET.get("platform", "all")
    package_filter = request.GET.get("package", "all")
    group_by = request.GET.get("group_by", "date")  # date, package, platform, status

    # Base query
    orders_query = PurchaseOrder.objects.select_related("user", "product")

    # Apply date filters - PRESERVE USER SELECTION
    date_from = None
    date_to = None

    # Track if this is initial page load (no filter params submitted)
    is_initial_load = not any(
        request.GET.get(param)
        for param in ["date_range_type", "days", "date_from", "date_to"]
    )

    if date_range_type == "custom" and date_from_str and date_to_str:
        # Custom date range
        try:
            date_from = timezone.datetime.strptime(date_from_str, "%Y-%m-%d")
            date_to = timezone.datetime.strptime(date_to_str, "%Y-%m-%d")

            # Make timezone aware
            date_from = timezone.make_aware(
                date_from.replace(hour=0, minute=0, second=0)
            )
            date_to = timezone.make_aware(
                date_to.replace(hour=23, minute=59, second=59)
            )

            # Validate 90-day range
            if (date_to - date_from).days > 90:
                messages.warning(request, "Date range limited to 90 days.")
                date_from = date_to - timedelta(days=90)

            orders_query = orders_query.filter(
                created_at__gte=date_from, created_at__lte=date_to
            )
        except ValueError:
            messages.error(request, "Invalid date format.")
            # Don't reset to defaults - preserve original state
    elif days and days != "all":
        # Quick select (1, 7, or custom days from component)
        try:
            days_int = int(days)
            date_from = timezone.now() - timedelta(days=days_int)
            orders_query = orders_query.filter(created_at__gte=date_from)
        except ValueError:
            messages.warning(request, "Invalid date range.")
            # Don't reset to defaults - preserve original state
    else:
        # ONLY default to 7 days if this is the initial page load (no filter params)
        if is_initial_load:
            # First-time page load - set reasonable default
            days = "7"
            date_from = timezone.now() - timedelta(days=7)
            orders_query = orders_query.filter(created_at__gte=date_from)
        # If user has set filters but they resulted in empty params, DON'T override
        # Let them see whatever their current selection returns (even if empty)

    # Apply other filters
    if status_filter != "all":
        orders_query = orders_query.filter(status=status_filter)

    if platform_filter != "all":
        orders_query = orders_query.filter(platform=platform_filter)

    if package_filter != "all":
        try:
            orders_query = orders_query.filter(package_id=int(package_filter))
        except ValueError:
            pass

    # Calculate summary statistics
    total_stats = orders_query.aggregate(
        total_orders=Count("id"),
        total_revenue=Sum("amount", filter=Q(status="completed")),
        total_coins_granted=Sum("coins_to_grant", filter=Q(status="completed")),
        avg_order_value=Avg("amount", filter=Q(status="completed")),
        completed_orders=Count("id", filter=Q(status="completed")),
        pending_orders=Count("id", filter=Q(status="pending")),
        failed_orders=Count("id", filter=Q(status="failed")),
        refunded_orders=Count("id", filter=Q(status="refunded")),
    )

    # Handle None values for revenue/coins aggregations
    total_stats["total_revenue"] = total_stats["total_revenue"] or 0
    total_stats["total_coins_granted"] = total_stats["total_coins_granted"] or 0
    total_stats["avg_order_value"] = total_stats["avg_order_value"] or 0

    # Ensure counts are never None (they should be 0 by default, but being defensive)
    total_stats["total_orders"] = total_stats["total_orders"] or 0
    total_stats["completed_orders"] = total_stats["completed_orders"] or 0
    total_stats["pending_orders"] = total_stats["pending_orders"] or 0
    total_stats["failed_orders"] = total_stats["failed_orders"] or 0
    total_stats["refunded_orders"] = total_stats["refunded_orders"] or 0

    # Calculate conversion and success rates
    total_orders = total_stats["total_orders"]
    completed_orders = total_stats["completed_orders"]

    conversion_rate = (completed_orders / total_orders * 100) if total_orders > 0 else 0
    failure_rate = (
        (total_stats["failed_orders"] / total_orders * 100) if total_orders > 0 else 0
    )
    refund_rate = (
        (total_stats["refunded_orders"] / completed_orders * 100)
        if completed_orders > 0
        else 0
    )

    # Revenue per coin metric
    revenue_per_coin = (
        (total_stats["total_revenue"] / total_stats["total_coins_granted"])
        if total_stats["total_coins_granted"] > 0
        else 0
    )

    # Group by analysis
    grouped_data = []

    if group_by == "date":
        # Group by date
        grouped_data = (
            orders_query.annotate(group_date=TruncDate("created_at"))
            .values("group_date")
            .annotate(
                order_count=Count("id"),
                revenue=Sum("amount", filter=Q(status="completed")),
                coins_granted=Sum("coins_to_grant", filter=Q(status="completed")),
                completed=Count("id", filter=Q(status="completed")),
                failed=Count("id", filter=Q(status="failed")),
            )
            .order_by("-group_date")
        )

    elif group_by == "package":
        # Group by product
        grouped_data = (
            orders_query.values("product__name", "product__id", "product__price")
            .annotate(
                order_count=Count("id"),
                revenue=Sum("amount", filter=Q(status="completed")),
                coins_granted=Sum("coins_to_grant", filter=Q(status="completed")),
                completed=Count("id", filter=Q(status="completed")),
                failed=Count("id", filter=Q(status="failed")),
            )
            .order_by("-revenue")
        )

    elif group_by == "platform":
        # Group by platform
        grouped_data = (
            orders_query.values("platform")
            .annotate(
                order_count=Count("id"),
                revenue=Sum("amount", filter=Q(status="completed")),
                coins_granted=Sum("coins_to_grant", filter=Q(status="completed")),
                completed=Count("id", filter=Q(status="completed")),
                failed=Count("id", filter=Q(status="failed")),
            )
            .order_by("-revenue")
        )

    elif group_by == "status":
        # Group by status
        grouped_data = (
            orders_query.values("status")
            .annotate(
                order_count=Count("id"),
                revenue=Sum("amount"),
                coins_granted=Sum("coins_to_grant"),
                avg_amount=Avg("amount"),
            )
            .order_by("-order_count")
        )

    # Convert grouped data to list and add calculated fields
    grouped_data = list(grouped_data)
    for item in grouped_data:
        item["revenue"] = item.get("revenue") or 0
        item["coins_granted"] = item.get("coins_granted") or 0
        if group_by != "status":
            item["conversion_rate"] = (
                (item["completed"] / item["order_count"] * 100)
                if item["order_count"] > 0
                else 0
            )

    # Get top performing packages
    top_packages = (
        orders_query.filter(status="completed")
        .values("product__name", "product__id")
        .annotate(
            revenue=Sum("amount"),
            order_count=Count("id"),
        )
        .order_by("-revenue")[:5]
    )

    # Get top customers
    top_customers = (
        orders_query.filter(status="completed")
        .values("user__id", "user__username", "user__email", "user__full_name")
        .annotate(
            total_spent=Sum("amount"),
            order_count=Count("id"),
            coins_purchased=Sum("coins_to_grant"),
        )
        .order_by("-total_spent")[:10]
    )

    # Get unique customer count for the filtered period
    unique_customers = (
        orders_query.filter(status="completed").values("user").distinct().count()
    )

    # Calculate ARPU (Average Revenue Per User) for the filtered period
    # Note: This is period-specific ARPU, not lifetime ARPU
    arpu = (
        (total_stats["total_revenue"] / unique_customers) if unique_customers > 0 else 0
    )

    # Get all coin packages for filter
    coin_packages = StoreProduct.objects.filter(
        is_active=True, product_type=StoreProduct.ProductType.COIN_PACKAGE
    ).order_by("price")

    # Pagination for grouped data
    paginator = Paginator(grouped_data, 15)
    page_number = request.GET.get("page", 1)
    page_obj = paginator.get_page(page_number)

    context = {
        "total_stats": total_stats,
        "conversion_rate": conversion_rate,
        "failure_rate": failure_rate,
        "refund_rate": refund_rate,
        "revenue_per_coin": revenue_per_coin,
        "arpu": arpu,
        "unique_customers": unique_customers,
        "grouped_data": page_obj,
        "top_packages": top_packages,
        "top_customers": top_customers,
        "coin_packages": coin_packages,
        "date_range_type": date_range_type,
        "days": days,
        "date_from": date_from_str,
        "date_to": date_to_str,
        "status_filter": status_filter,
        "platform_filter": platform_filter,
        "package_filter": package_filter,
        "group_by": group_by,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/order_summary_report.html", context)


@login_required
@requires_revenue_reader
def export_order_summary(request):
    """
    Export order summary report to CSV format.
    Revenue Reader+ access required.
    """
    import csv

    from django.db.models import Avg, Count, Q, Sum
    from django.http import HttpResponse

    from payment_integration.models import PurchaseOrder, StoreProduct

    # Get filter parameters (same as report view)
    date_range_type = request.GET.get("date_range_type", "quick")
    days = request.GET.get("days", "7")
    date_from_str = request.GET.get("date_from", "")
    date_to_str = request.GET.get("date_to", "")
    status_filter = request.GET.get("status", "all")
    platform_filter = request.GET.get("platform", "all")
    package_filter = request.GET.get("package", "all")
    group_by = request.GET.get("group_by", "date")

    # Apply same filters as report view
    orders_query = PurchaseOrder.objects.select_related("user", "product")

    # Date filtering logic (matching date_filter component)
    if date_range_type == "custom" and date_from_str and date_to_str:
        try:
            date_from = timezone.datetime.strptime(date_from_str, "%Y-%m-%d")
            date_to = timezone.datetime.strptime(date_to_str, "%Y-%m-%d")

            date_from = timezone.make_aware(
                date_from.replace(hour=0, minute=0, second=0)
            )
            date_to = timezone.make_aware(
                date_to.replace(hour=23, minute=59, second=59)
            )

            if (date_to - date_from).days > 90:
                date_from = date_to - timedelta(days=90)

            orders_query = orders_query.filter(
                created_at__gte=date_from, created_at__lte=date_to
            )
        except ValueError:
            date_from = timezone.now() - timedelta(days=7)
            orders_query = orders_query.filter(created_at__gte=date_from)
    elif days and days != "all":
        try:
            days_int = int(days)
            date_from = timezone.now() - timedelta(days=days_int)
            orders_query = orders_query.filter(created_at__gte=date_from)
        except ValueError:
            date_from = timezone.now() - timedelta(days=7)
            orders_query = orders_query.filter(created_at__gte=date_from)
    else:
        date_from = timezone.now() - timedelta(days=7)
        orders_query = orders_query.filter(created_at__gte=date_from)

    # Apply other filters
    if status_filter != "all":
        orders_query = orders_query.filter(status=status_filter)

    if platform_filter != "all":
        orders_query = orders_query.filter(platform=platform_filter)

    if package_filter != "all":
        try:
            orders_query = orders_query.filter(package_id=int(package_filter))
        except ValueError:
            pass

    # Create CSV response with UTF-8 BOM for Excel compatibility
    response = HttpResponse(content_type="text/csv; charset=utf-8-sig")
    filename = f'order_summary_{timezone.now().strftime("%Y%m%d_%H%M%S")}.csv'
    response["Content-Disposition"] = f'attachment; filename="{filename}"'

    writer = csv.writer(response)

    # Write summary header
    writer.writerow(["Order Summary Report"])
    writer.writerow(["Generated:", timezone.now().strftime("%d-%m-%Y %H:%M")])

    # Display date range based on filter type
    if date_range_type == "custom" and date_from_str and date_to_str:
        writer.writerow(["Date Range:", f"{date_from_str} to {date_to_str}"])
    elif days and days != "all":
        if days == "1":
            writer.writerow(["Date Range:", "Last 24 Hours"])
        elif days == "7":
            writer.writerow(["Date Range:", "Last 7 Days"])
        else:
            writer.writerow(["Date Range:", f"Last {days} Days"])
    else:
        writer.writerow(["Date Range:", "All Time"])

    writer.writerow(["Group By:", group_by.title()])

    # Add filter information
    if status_filter != "all":
        writer.writerow(["Status Filter:", status_filter.upper()])
    if platform_filter != "all":
        writer.writerow(["Platform Filter:", platform_filter.upper()])
    if package_filter != "all":
        try:
            package = StoreProduct.objects.get(id=int(package_filter))
            writer.writerow(["Package Filter:", package.name])
        except (ValueError, StoreProduct.DoesNotExist):
            pass

    writer.writerow([])

    # Calculate summary statistics
    total_stats = orders_query.aggregate(
        total_orders=Count("id"),
        total_revenue=Sum("amount", filter=Q(status="completed")),
        total_coins_granted=Sum("coins_to_grant", filter=Q(status="completed")),
        avg_order_value=Avg("amount", filter=Q(status="completed")),
        completed_orders=Count("id", filter=Q(status="completed")),
        pending_orders=Count("id", filter=Q(status="pending")),
        failed_orders=Count("id", filter=Q(status="failed")),
        refunded_orders=Count("id", filter=Q(status="refunded")),
    )

    # Write summary stats
    writer.writerow(["Summary Statistics"])
    writer.writerow(["Total Orders", total_stats["total_orders"]])
    writer.writerow(["Total Revenue (₹)", f"{total_stats['total_revenue'] or 0:.2f}"])
    writer.writerow(["Total Coins Granted", total_stats["total_coins_granted"] or 0])
    writer.writerow(
        ["Average Order Value (₹)", f"{total_stats['avg_order_value'] or 0:.2f}"]
    )
    writer.writerow(["Completed Orders", total_stats["completed_orders"]])
    writer.writerow(["Pending Orders", total_stats["pending_orders"]])
    writer.writerow(["Failed Orders", total_stats["failed_orders"]])
    writer.writerow(["Refunded Orders", total_stats["refunded_orders"]])

    # Calculate rates
    total_orders = total_stats["total_orders"]
    completed_orders = total_stats["completed_orders"]
    conversion_rate = (completed_orders / total_orders * 100) if total_orders > 0 else 0

    writer.writerow(["Conversion Rate (%)", f"{conversion_rate:.2f}"])
    writer.writerow([])

    # Write grouped data based on group_by parameter
    if group_by == "date":
        from django.db.models.functions import TruncDate

        writer.writerow(
            [
                "Date",
                "Orders",
                "Revenue (₹)",
                "Coins Granted",
                "Completed",
                "Failed",
                "Conversion (%)",
            ]
        )

        grouped_data = (
            orders_query.annotate(group_date=TruncDate("created_at"))
            .values("group_date")
            .annotate(
                order_count=Count("id"),
                revenue=Sum("amount", filter=Q(status="completed")),
                coins_granted=Sum("coins_to_grant", filter=Q(status="completed")),
                completed=Count("id", filter=Q(status="completed")),
                failed=Count("id", filter=Q(status="failed")),
            )
            .order_by("-group_date")
        )

        for item in grouped_data:
            conversion = (
                (item["completed"] / item["order_count"] * 100)
                if item["order_count"] > 0
                else 0
            )
            writer.writerow(
                [
                    item["group_date"].strftime("%Y-%m-%d"),
                    item["order_count"],
                    f"{item['revenue'] or 0:.2f}",
                    item["coins_granted"] or 0,
                    item["completed"],
                    item["failed"],
                    f"{conversion:.2f}",
                ]
            )

    elif group_by == "package":
        writer.writerow(
            [
                "Package",
                "Orders",
                "Revenue (₹)",
                "Coins Granted",
                "Completed",
                "Failed",
                "Conversion (%)",
            ]
        )

        grouped_data = (
            orders_query.values("product__name", "product__price")
            .annotate(
                order_count=Count("id"),
                revenue=Sum("amount", filter=Q(status="completed")),
                coins_granted=Sum("coins_to_grant", filter=Q(status="completed")),
                completed=Count("id", filter=Q(status="completed")),
                failed=Count("id", filter=Q(status="failed")),
            )
            .order_by("-revenue")
        )

        for item in grouped_data:
            conversion = (
                (item["completed"] / item["order_count"] * 100)
                if item["order_count"] > 0
                else 0
            )
            writer.writerow(
                [
                    item["product__name"],
                    item["order_count"],
                    f"{item['revenue'] or 0:.2f}",
                    item["coins_granted"] or 0,
                    item["completed"],
                    item["failed"],
                    f"{conversion:.2f}",
                ]
            )

    elif group_by == "platform":
        writer.writerow(
            [
                "Platform",
                "Orders",
                "Revenue (₹)",
                "Coins Granted",
                "Completed",
                "Failed",
                "Conversion (%)",
            ]
        )

        grouped_data = (
            orders_query.values("platform")
            .annotate(
                order_count=Count("id"),
                revenue=Sum("amount", filter=Q(status="completed")),
                coins_granted=Sum("coins_to_grant", filter=Q(status="completed")),
                completed=Count("id", filter=Q(status="completed")),
                failed=Count("id", filter=Q(status="failed")),
            )
            .order_by("-revenue")
        )

        for item in grouped_data:
            conversion = (
                (item["completed"] / item["order_count"] * 100)
                if item["order_count"] > 0
                else 0
            )
            writer.writerow(
                [
                    item["platform"].upper(),
                    item["order_count"],
                    f"{item['revenue'] or 0:.2f}",
                    item["coins_granted"] or 0,
                    item["completed"],
                    item["failed"],
                    f"{conversion:.2f}",
                ]
            )

    return response


@login_required
@requires_super_admin
def otp_settings(request):
    """
    OTP provider settings management page.
    Allows configuring separate SMS providers for initial send and resend operations.
    Super Admin access required.
    """
    from otp.models import OTPSettings

    otp_settings_obj, _ = OTPSettings.objects.get_or_create(pk=1)

    if request.method == "POST":
        send_provider = request.POST.get("send_provider")
        resend_provider = request.POST.get("resend_provider")
        valid_providers = [choice[0] for choice in OTPSettings.PROVIDER_CHOICES]

        errors = []
        if send_provider not in valid_providers:
            errors.append("Invalid SMS provider selected.")
        if resend_provider not in valid_providers:
            errors.append("Invalid SMS resend provider selected.")

        if errors:
            for error in errors:
                messages.error(request, error)
        else:
            otp_settings_obj.provider = send_provider
            otp_settings_obj.resend_provider = resend_provider
            otp_settings_obj.save()
            messages.success(request, "OTP provider settings updated successfully.")
            return redirect("admin_dashboard:otp_settings")

    context = {
        "otp_settings": otp_settings_obj,
        "provider_choices": OTPSettings.PROVIDER_CHOICES,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/otp_settings.html", context)


@login_required
@requires_content_admin
def cdn_settings(request):
    """
    Global CDN settings management page.
    Content Admin+ access required.
    """
    from contents.models import VideoStreamingSettings

    settings = VideoStreamingSettings.get_settings()

    if request.method == "POST":
        default_provider = request.POST.get("default_provider")

        if default_provider in ["cloudflare", "bunny"]:
            settings.default_provider = default_provider
            settings.updated_by = request.user
            settings.save()

            messages.success(
                request, f"CDN default provider updated to {default_provider.title()}"
            )
            return redirect("admin_dashboard:cdn_settings")
        else:
            messages.error(request, "Invalid provider selected")

    # Count episodes using each provider setting
    from contents.models import Episode

    episodes_using_default = Episode.objects.filter(
        preferred_provider="default"
    ).count()
    episodes_using_cloudflare = Episode.objects.filter(
        preferred_provider="cloudflare"
    ).count()
    episodes_using_bunny = Episode.objects.filter(preferred_provider="bunny").count()

    context = {
        "settings": settings,
        "episodes_using_default": episodes_using_default,
        "episodes_using_cloudflare": episodes_using_cloudflare,
        "episodes_using_bunny": episodes_using_bunny,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/cdn_settings.html", context)


@login_required
@requires_user_reader
def notification_center(request):
    """
    Push notification management interface.
    Provides UI for sending bulk, targeted, and episode-specific notifications.
    """
    from user_management.models import UserPreference

    users_with_notifications = UserPreference.objects.filter(
        notifications_enabled=True
    ).count()

    context = {
        "users_with_notifications": users_with_notifications,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/notification_center.html", context)


@login_required
@requires_user_reader
def notification_queue_list(request):
    """Active scheduled notifications waiting in the Azure Queue."""
    from notification.models import NotificationQueue

    queued = NotificationQueue.objects.select_related("created_by").order_by(
        "scheduled_at"
    )
    return render(
        request,
        "admin_dashboard/notification_queue.html",
        {
            "queued": queued,
            "user_role": get_user_role(request.user),
        },
    )


@login_required
@requires_content_admin
def notification_cancel(request, queue_id):
    """Cancel a queued notification: delete from Azure Queue, move to log as cancelled."""
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=405)

    from azure.storage.queue import QueueClient

    from django.conf import settings as django_settings

    from notification.models import NotificationLog, NotificationQueue

    try:
        queued = NotificationQueue.objects.get(id=queue_id)
    except NotificationQueue.DoesNotExist:
        return JsonResponse({"error": "Queued notification not found"}, status=404)

    deleted = 0
    failed = 0

    if queued.queue_handles:
        connection_string = getattr(
            django_settings, "AZURE_STORAGE_CONNECTION_STRING", None
        )
        if not connection_string:
            return JsonResponse({"error": "Azure Storage not configured"}, status=500)

        queue_client = QueueClient.from_connection_string(
            connection_string, queue_name="notification-queue"
        )

        for handle in queued.queue_handles:
            try:
                queue_client.delete_message(handle["message_id"], handle["pop_receipt"])
                deleted += 1
            except Exception as e:
                logger.warning(
                    f"Could not delete queue message {handle.get('message_id')}: {e}"
                )
                failed += 1

    # Move to log as cancelled
    NotificationLog.objects.create(
        notification_type=queued.notification_type,
        condition_type=queued.condition_type,
        title=queued.title,
        body=queued.body,
        image_link=queued.image_link,
        show_id=queued.show_id,
        show_title=queued.show_title,
        target_user_count=queued.target_user_count,
        sent_count=None,
        status=NotificationLog.STATUS_CANCELLED,
        scheduled_at=queued.scheduled_at,
        created_by=queued.created_by,
    )
    queued.delete()

    logger.info(
        f"Notification cancelled by {request.user} (id={queue_id}, title={queued.title!r}, "
        f"azure_deleted={deleted}, azure_failed={failed})"
    )

    if failed:
        return JsonResponse(
            {
                "success": False,
                "partial": True,
                "deleted": deleted,
                "failed": failed,
                "error": (
                    f"{failed} of {deleted + failed} batch message(s) could not be removed from Azure Queue. "
                    "They may have already been processed — this notification may still be delivered."
                ),
            }
        )

    return JsonResponse(
        {
            "success": True,
            "deleted": deleted,
        }
    )


@login_required
@requires_user_reader
def notification_log(request):
    """Completed notification history — sent, failed, cancelled."""
    from notification.models import NotificationLog

    logs = NotificationLog.objects.select_related("created_by").order_by("-created_at")[
        :200
    ]
    return render(
        request,
        "admin_dashboard/notification_log.html",
        {
            "logs": logs,
            "user_role": get_user_role(request.user),
        },
    )


@login_required
@requires_user_reader
def notification_shows_api(request):
    """AJAX endpoint returning active shows for condition-based notification UI."""
    from contents.models import Show

    shows = Show.objects.filter(is_active=True).order_by("title").values("id", "title")
    return JsonResponse({"shows": list(shows)})


@login_required
@requires_content_admin
def notification_users_from_excel(request):
    """
    Parse an uploaded Excel file and return matching users.

    Expects a POST with a file field named 'file'.
    The file should have phone numbers in the first column (header row is skipped).
    Returns matched users and a count of unmatched phone numbers.
    """
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=405)

    uploaded = request.FILES.get("file")
    if not uploaded:
        return JsonResponse({"error": "No file uploaded"}, status=400)

    ext = uploaded.name.rsplit(".", 1)[-1].lower()
    if ext not in ("xlsx", "xls"):
        return JsonResponse(
            {"error": "Only .xlsx and .xls files are supported"}, status=400
        )

    MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB
    if uploaded.size > MAX_FILE_SIZE:
        return JsonResponse({"error": "File too large (max 10 MB)"}, status=413)

    try:
        import openpyxl

        wb = openpyxl.load_workbook(uploaded, read_only=True, data_only=True)
        ws = wb.active
        rows = list(ws.iter_rows(min_row=2, max_col=1, values_only=True))
        wb.close()
    except Exception as e:
        return JsonResponse({"error": f"Failed to parse file: {e}"}, status=400)

    phone_numbers = []
    for row in rows:
        val = row[0]
        if val is None:
            continue
        phone_numbers.append(str(val).strip())

    if not phone_numbers:
        return JsonResponse({"error": "No phone numbers found in the file"}, status=400)

    phone_numbers = list(set(phone_numbers))

    users = CustomUser.objects.filter(phone_number__in=phone_numbers).values(
        "id", "username", "full_name", "phone_number"
    )

    matched_phones = {u["phone_number"] for u in users}
    unmatched_count = sum(1 for p in phone_numbers if p not in matched_phones)

    return JsonResponse(
        {
            "users": list(users),
            "total_in_file": len(phone_numbers),
            "matched": len(matched_phones),
            "unmatched": unmatched_count,
        }
    )


# ============================================================
# FEATURE FLAG MANAGEMENT VIEWS
# ============================================================


@login_required
@requires_super_admin
def feature_flag_list(request):
    """Display list of all feature flags - Super Admin only"""
    from core.feature_flags import get_all_feature_flags, get_feature_flag_stats
    from core.models import FeatureFlag

    flags = get_all_feature_flags()
    stats = get_feature_flag_stats()

    context = {
        "flags": flags,
        "stats": stats,
        "scope_choices": FeatureFlag.SCOPE_CHOICES,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/feature_flag_list.html", context)


@login_required
@requires_super_admin
def feature_flag_create(request):
    """Create new feature flag - Super Admin only"""
    from core.models import FeatureFlag

    if request.method == "POST":
        key = request.POST.get("key", "").strip().lower()
        description = request.POST.get("description", "").strip()
        scope = request.POST.get("scope", FeatureFlag.SCOPE_GLOBAL)
        enabled = request.POST.get("enabled") == "on"
        allow_posthog_override = request.POST.get("allow_posthog_override") == "on"

        # Validate key format (lowercase, underscores only)
        if not key:
            messages.error(request, "Flag key is required.")
            return render(
                request,
                "admin_dashboard/feature_flag_form.html",
                {
                    "form_data": request.POST,
                    "scope_choices": FeatureFlag.SCOPE_CHOICES,
                    "is_edit": False,
                },
            )

        if not re.match(r"^[a-z][a-z0-9_]*$", key):
            messages.error(
                request,
                "Key must start with a letter and contain only lowercase letters, "
                "numbers, and underscores.",
            )
            return render(
                request,
                "admin_dashboard/feature_flag_form.html",
                {
                    "form_data": request.POST,
                    "scope_choices": FeatureFlag.SCOPE_CHOICES,
                    "is_edit": False,
                },
            )

        # Check if key already exists
        if FeatureFlag.objects.filter(key=key).exists():
            messages.error(request, f'Feature flag "{key}" already exists.')
            return render(
                request,
                "admin_dashboard/feature_flag_form.html",
                {
                    "form_data": request.POST,
                    "scope_choices": FeatureFlag.SCOPE_CHOICES,
                    "is_edit": False,
                },
            )

        try:
            flag = FeatureFlag.objects.create(
                key=key,
                description=description,
                scope=scope,
                enabled=enabled,
                allow_posthog_override=allow_posthog_override,
            )

            messages.success(
                request, f'Feature flag "{flag.key}" created successfully!'
            )

            # Track event
            capture_event(
                request.user.id,
                "feature_flag_created",
                {
                    "flag_key": flag.key,
                    "flag_enabled": flag.enabled,
                    "flag_scope": flag.scope,
                    "user_id": request.user.id,
                },
            )

            return redirect("admin_dashboard:feature_flag_list")

        except Exception as e:
            logger.error(f"Error creating feature flag: {str(e)}")
            messages.error(request, f"Error creating feature flag: {str(e)}")

    context = {
        "is_edit": False,
        "scope_choices": FeatureFlag.SCOPE_CHOICES,
    }

    return render(request, "admin_dashboard/feature_flag_form.html", context)


@login_required
@requires_super_admin
def feature_flag_edit(request, flag_id):
    """Edit existing feature flag - Super Admin only"""
    from core.models import FeatureFlag

    flag = get_object_or_404(FeatureFlag, id=flag_id)

    if request.method == "POST":
        description = request.POST.get("description", "").strip()
        scope = request.POST.get("scope", FeatureFlag.SCOPE_GLOBAL)
        enabled = request.POST.get("enabled") == "on"
        allow_posthog_override = request.POST.get("allow_posthog_override") == "on"

        try:
            old_enabled = flag.enabled
            old_scope = flag.scope

            flag.description = description
            flag.scope = scope
            flag.enabled = enabled
            flag.allow_posthog_override = allow_posthog_override
            flag.save(
                update_fields=[
                    "description",
                    "scope",
                    "enabled",
                    "allow_posthog_override",
                ]
            )

            messages.success(
                request, f'Feature flag "{flag.key}" updated successfully.'
            )

            # Track event
            capture_event(
                request.user.id,
                "feature_flag_updated",
                {
                    "flag_key": flag.key,
                    "flag_enabled": flag.enabled,
                    "flag_scope": flag.scope,
                    "old_enabled": old_enabled,
                    "old_scope": old_scope,
                    "user_id": request.user.id,
                },
            )

            # Handle Save & Continue vs Save & Exit
            if "save_continue" in request.POST:
                return redirect("admin_dashboard:feature_flag_edit", flag_id=flag.id)
            return redirect("admin_dashboard:feature_flag_list")

        except Exception as e:
            logger.error(f"Error updating feature flag: {str(e)}")
            messages.error(request, f"Error updating feature flag: {str(e)}")

    context = {
        "flag": flag,
        "is_edit": True,
        "scope_choices": FeatureFlag.SCOPE_CHOICES,
    }

    return render(request, "admin_dashboard/feature_flag_form.html", context)


@login_required
@requires_super_admin
def feature_flag_toggle(request, flag_id):
    """Toggle feature flag enabled status - Super Admin only"""
    from core.models import FeatureFlag

    if request.method == "POST":
        flag = get_object_or_404(FeatureFlag, id=flag_id)
        old_enabled = flag.enabled
        flag.enabled = not flag.enabled
        flag.save()

        status = "enabled" if flag.enabled else "disabled"
        messages.success(request, f'Feature flag "{flag.key}" {status}.')

        # Track event
        capture_event(
            request.user.id,
            "feature_flag_toggled",
            {
                "flag_key": flag.key,
                "flag_enabled": flag.enabled,
                "old_enabled": old_enabled,
                "user_id": request.user.id,
            },
        )

    return redirect("admin_dashboard:feature_flag_list")


@login_required
@requires_super_admin
def feature_flag_delete(request, flag_id):
    """Delete feature flag - Super Admin only"""
    from core.models import FeatureFlag

    if request.method == "POST":
        flag = get_object_or_404(FeatureFlag, id=flag_id)
        flag_key = flag.key

        try:
            flag.delete()
            messages.success(
                request, f'Feature flag "{flag_key}" deleted successfully.'
            )

            # Track event
            capture_event(
                request.user.id,
                "feature_flag_deleted",
                {"flag_key": flag_key, "user_id": request.user.id},
            )

        except Exception as e:
            logger.error(f"Error deleting feature flag: {str(e)}")
            messages.error(request, f"Error deleting feature flag: {str(e)}")

    return redirect("admin_dashboard:feature_flag_list")


# ============================================================================
# CONFIG RULE MANAGEMENT (Super Admin only)
# ============================================================================


@login_required
@requires_super_admin
def config_rule_list(request):
    """Display list of all config rules - Super Admin only"""
    from core.config_rules import get_all_config_rules, get_config_rule_stats
    from core.models import ConfigRule

    # Get category filter from query params
    category_filter = request.GET.get("category", "")

    configs = get_all_config_rules(
        category=category_filter if category_filter else None
    )
    stats = get_config_rule_stats()

    context = {
        "configs": configs,
        "stats": stats,
        "categories": stats.get("categories", []),
        "selected_category": category_filter,
        "type_choices": ConfigRule.TYPE_CHOICES,
        "scope_choices": ConfigRule.SCOPE_CHOICES,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/config_rule_list.html", context)


@login_required
@requires_super_admin
def config_rule_create(request):
    """Create new config rule - Super Admin only"""
    from core.models import ConfigRule

    if request.method == "POST":
        key = request.POST.get("key", "").strip().lower()
        value = request.POST.get("value", "").strip()
        value_type = request.POST.get("value_type", ConfigRule.TYPE_STRING)
        scope = request.POST.get("scope", ConfigRule.SCOPE_GLOBAL)
        description = request.POST.get("description", "").strip()
        category = request.POST.get("category", "").strip().lower()

        # Validate key format (lowercase, underscores only)
        if not key:
            messages.error(request, "Config key is required.")
            return render(
                request,
                "admin_dashboard/config_rule_form.html",
                {
                    "form_data": request.POST,
                    "type_choices": ConfigRule.TYPE_CHOICES,
                    "scope_choices": ConfigRule.SCOPE_CHOICES,
                    "is_edit": False,
                },
            )

        if not re.match(r"^[a-z][a-z0-9_]*$", key):
            messages.error(
                request,
                "Key must start with a letter and contain only lowercase letters, "
                "numbers, and underscores.",
            )
            return render(
                request,
                "admin_dashboard/config_rule_form.html",
                {
                    "form_data": request.POST,
                    "type_choices": ConfigRule.TYPE_CHOICES,
                    "scope_choices": ConfigRule.SCOPE_CHOICES,
                    "is_edit": False,
                },
            )

        # Check if key already exists
        if ConfigRule.objects.filter(key=key).exists():
            messages.error(request, f'Config rule "{key}" already exists.')
            return render(
                request,
                "admin_dashboard/config_rule_form.html",
                {
                    "form_data": request.POST,
                    "type_choices": ConfigRule.TYPE_CHOICES,
                    "scope_choices": ConfigRule.SCOPE_CHOICES,
                    "is_edit": False,
                },
            )

        # Validate value type
        is_valid, error_msg = ConfigRule.validate_value(value, value_type)
        if not is_valid:
            messages.error(request, error_msg)
            return render(
                request,
                "admin_dashboard/config_rule_form.html",
                {
                    "form_data": request.POST,
                    "type_choices": ConfigRule.TYPE_CHOICES,
                    "scope_choices": ConfigRule.SCOPE_CHOICES,
                    "is_edit": False,
                },
            )

        try:
            config = ConfigRule.objects.create(
                key=key,
                value=value,
                value_type=value_type,
                scope=scope,
                description=description,
                category=category,
            )

            messages.success(request, f'Config rule "{key}" created successfully.')

            # Track event
            capture_event(
                request.user.id,
                "config_rule_created",
                {
                    "config_key": config.key,
                    "config_type": config.value_type,
                    "config_scope": config.scope,
                    "config_category": config.category,
                    "user_id": request.user.id,
                },
            )

            return redirect("admin_dashboard:config_rule_list")

        except Exception as e:
            logger.error(f"Error creating config rule: {str(e)}")
            messages.error(request, f"Error creating config rule: {str(e)}")

    context = {
        "is_edit": False,
        "type_choices": ConfigRule.TYPE_CHOICES,
        "scope_choices": ConfigRule.SCOPE_CHOICES,
    }

    return render(request, "admin_dashboard/config_rule_form.html", context)


@login_required
@requires_super_admin
def config_rule_edit(request, config_id):
    """Edit existing config rule - Super Admin only"""
    from core.models import ConfigRule

    config = get_object_or_404(ConfigRule, id=config_id)

    if request.method == "POST":
        value = request.POST.get("value", "").strip()
        value_type = request.POST.get("value_type", ConfigRule.TYPE_STRING)
        scope = request.POST.get("scope", ConfigRule.SCOPE_GLOBAL)
        description = request.POST.get("description", "").strip()
        category = request.POST.get("category", "").strip().lower()

        # Validate value type
        is_valid, error_msg = ConfigRule.validate_value(value, value_type)
        if not is_valid:
            messages.error(request, error_msg)
            return render(
                request,
                "admin_dashboard/config_rule_form.html",
                {
                    "config": config,
                    "form_data": request.POST,
                    "type_choices": ConfigRule.TYPE_CHOICES,
                    "scope_choices": ConfigRule.SCOPE_CHOICES,
                    "is_edit": True,
                },
            )

        try:
            old_value = config.value
            old_type = config.value_type

            config.value = value
            config.value_type = value_type
            config.scope = scope
            config.description = description
            config.category = category
            config.save(
                update_fields=[
                    "value",
                    "value_type",
                    "scope",
                    "description",
                    "category",
                ]
            )

            messages.success(
                request, f'Config rule "{config.key}" updated successfully.'
            )

            # Track event
            capture_event(
                request.user.id,
                "config_rule_updated",
                {
                    "config_key": config.key,
                    "config_type": config.value_type,
                    "config_scope": config.scope,
                    "old_value": old_value,
                    "new_value": config.value,
                    "old_type": old_type,
                    "user_id": request.user.id,
                },
            )

            # Handle Save & Continue vs Save & Exit
            if "save_continue" in request.POST:
                return redirect("admin_dashboard:config_rule_edit", config_id=config.id)
            return redirect("admin_dashboard:config_rule_list")

        except Exception as e:
            logger.error(f"Error updating config rule: {str(e)}")
            messages.error(request, f"Error updating config rule: {str(e)}")

    context = {
        "config": config,
        "is_edit": True,
        "type_choices": ConfigRule.TYPE_CHOICES,
        "scope_choices": ConfigRule.SCOPE_CHOICES,
    }

    return render(request, "admin_dashboard/config_rule_form.html", context)


@login_required
@requires_super_admin
def config_rule_delete(request, config_id):
    """Delete config rule - Super Admin only"""
    from core.models import ConfigRule

    if request.method == "POST":
        config = get_object_or_404(ConfigRule, id=config_id)
        config_key = config.key

        try:
            config.delete()
            messages.success(
                request, f'Config rule "{config_key}" deleted successfully.'
            )

            # Track event
            capture_event(
                request.user.id,
                "config_rule_deleted",
                {"config_key": config_key, "user_id": request.user.id},
            )

        except Exception as e:
            logger.error(f"Error deleting config rule: {str(e)}")
            messages.error(request, f"Error deleting config rule: {str(e)}")

    return redirect("admin_dashboard:config_rule_list")


# =============================================================================
# App Version Management Views
# =============================================================================


@login_required
@requires_super_admin
def app_version_list(request):
    """Display list of app version configurations - Super Admin only"""
    from user_management.models import AppVersionConfig

    configs = AppVersionConfig.objects.all().order_by("platform")

    # Calculate stats
    stats = {
        "total": configs.count(),
        "active": configs.filter(is_active=True).count(),
        "android": configs.filter(platform="android").exists(),
        "ios": configs.filter(platform="ios").exists(),
    }

    context = {
        "configs": configs,
        "stats": stats,
        "user_role": get_user_role(request.user),
    }

    return render(request, "admin_dashboard/app_version_list.html", context)


@login_required
@requires_super_admin
def app_version_edit(request, config_id):
    """Edit existing app version configuration - Super Admin only"""
    from user_management.models import AppVersionConfig

    config = get_object_or_404(AppVersionConfig, id=config_id)

    if request.method == "POST":
        latest_version = request.POST.get("latest_version", "").strip()
        min_dismissable_version = request.POST.get(
            "min_dismissable_version", ""
        ).strip()
        min_force_update_version = request.POST.get(
            "min_force_update_version", ""
        ).strip()
        is_active = request.POST.get("is_active") == "on"

        # Validate required fields
        if not latest_version:
            messages.error(request, "Latest version is required.")
            return render(
                request,
                "admin_dashboard/app_version_form.html",
                {
                    "config": config,
                    "form_data": request.POST,
                    "platform_choices": AppVersionConfig.PLATFORM_CHOICES,
                    "is_edit": True,
                },
            )

        # Validate version format
        version_pattern = r"^\d+\.\d+\.\d+$"
        for ver_name, ver_value in [
            ("Latest version", latest_version),
            ("Min dismissable version", min_dismissable_version),
            ("Min force update version", min_force_update_version),
        ]:
            if ver_value and not re.match(version_pattern, ver_value):
                messages.error(
                    request,
                    f'{ver_name} must be in semver format (e.g., "1.0.0").',
                )
                return render(
                    request,
                    "admin_dashboard/app_version_form.html",
                    {
                        "config": config,
                        "form_data": request.POST,
                        "platform_choices": AppVersionConfig.PLATFORM_CHOICES,
                        "is_edit": True,
                    },
                )

        try:
            old_version = config.latest_version
            old_active = config.is_active

            config.latest_version = latest_version
            config.min_dismissable_version = min_dismissable_version or latest_version
            config.min_force_update_version = min_force_update_version or "0.0.0"
            config.is_active = is_active
            config.updated_by = request.user
            config.save(
                update_fields=[
                    "latest_version",
                    "min_dismissable_version",
                    "min_force_update_version",
                    "is_active",
                    "updated_by",
                ]
            )

            messages.success(
                request,
                f"App version config for {config.get_platform_display()} updated successfully.",
            )

            # Track event
            capture_event(
                request.user.id,
                "app_version_config_updated",
                {
                    "platform": config.platform,
                    "old_version": old_version,
                    "new_version": latest_version,
                    "old_active": old_active,
                    "new_active": is_active,
                    "user_id": request.user.id,
                },
            )

            # Handle Save & Continue vs Save & Exit
            if "save_continue" in request.POST:
                return redirect("admin_dashboard:app_version_edit", config_id=config.id)
            return redirect("admin_dashboard:app_version_list")

        except Exception as e:
            logger.error(f"Error updating app version config: {str(e)}")
            messages.error(request, f"Error updating config: {str(e)}")

    context = {
        "config": config,
        "platform_choices": AppVersionConfig.PLATFORM_CHOICES,
        "is_edit": True,
        "user_role": get_user_role(request.user),
    }
    return render(request, "admin_dashboard/app_version_form.html", context)


@login_required
@requires_super_admin
@require_http_methods(["POST"])
def app_version_toggle(request, config_id):
    """Toggle app version config active status - Super Admin only"""
    from user_management.models import AppVersionConfig

    config = get_object_or_404(AppVersionConfig, id=config_id)

    try:
        config.is_active = not config.is_active
        config.updated_by = request.user
        config.save()

        status = "enabled" if config.is_active else "disabled"
        messages.success(
            request,
            f"App version config for {config.get_platform_display()} {status}.",
        )

        # Track event
        capture_event(
            request.user.id,
            "app_version_config_toggled",
            {
                "platform": config.platform,
                "is_active": config.is_active,
                "user_id": request.user.id,
            },
        )

    except Exception as e:
        logger.error(f"Error toggling app version config: {str(e)}")
        messages.error(request, f"Error toggling config: {str(e)}")

    return redirect("admin_dashboard:app_version_list")


# ============================================================================
# REWARD TASK MANAGEMENT
# ============================================================================


@login_required
@requires_coin_reader
def reward_task_list(request):
    """List all reward tasks with stats - Coin Reader+ access"""
    from django.db.models import Count, Q

    tasks = RewardTask.objects.all().order_by("id")

    # Annotate with claim counts
    tasks = tasks.annotate(total_claims=Count("user_claims"))

    # Search
    search_query = request.GET.get("search", "").strip()
    if search_query:
        tasks = tasks.filter(
            Q(task_type__icontains=search_query) | Q(title__icontains=search_query)
        )

    # Filter by frequency
    frequency_filter = request.GET.get("frequency", "").strip()
    if frequency_filter:
        tasks = tasks.filter(frequency=frequency_filter)

    # Filter by active status
    status_filter = request.GET.get("status", "").strip()
    if status_filter == "active":
        tasks = tasks.filter(is_active=True)
    elif status_filter == "inactive":
        tasks = tasks.filter(is_active=False)

    # Pagination
    paginator = Paginator(tasks, 20)
    page_number = request.GET.get("page")
    tasks = paginator.get_page(page_number)

    context = {
        "tasks": tasks,
        "total_tasks": RewardTask.objects.count(),
        "active_tasks": RewardTask.objects.filter(is_active=True).count(),
        "inactive_tasks": RewardTask.objects.filter(is_active=False).count(),
        "total_claims": UserRewardClaim.objects.count(),
        "search_query": search_query,
        "frequency_filter": frequency_filter,
        "status_filter": status_filter,
    }

    return render(request, "admin_dashboard/rewards/task_list.html", context)


@login_required
@requires_coin_manager
def reward_task_create(request):
    """Create new reward task - Coin Manager+ access"""
    if request.method == "POST":
        from admin_dashboard.validators import FormValidator

        validator = FormValidator(request.POST)
        validator.required("task_type", "Task Type")
        validator.max_length("task_type", 50, "Task Type")
        validator.unique("task_type", RewardTask, label="Task Type")
        validator.required("title", "Title")
        validator.max_length("title", 200, "Title")
        validator.required("coin_reward", "Coin Reward")
        validator.integer("coin_reward", "Coin Reward")
        validator.min_value("coin_reward", 1, "Coin Reward")
        validator.required("frequency", "Frequency")
        validator.choice("frequency", ["once", "daily", "weekly"], "Frequency")
        validator.optional("external_url")
        if request.POST.get("external_url"):
            validator.url("external_url", "External URL")
        validator.boolean("is_active")

        if not validator.is_valid():
            validator.render_errors(request)
            return render(
                request,
                "admin_dashboard/rewards/task_form.html",
                {
                    "form_data": request.POST,
                    "mode": "create",
                    "frequency_choices": [
                        ("once", "Once"),
                        ("daily", "Daily"),
                        ("weekly", "Weekly"),
                    ],
                },
            )

        try:
            task = RewardTask.objects.create(
                task_type=validator.cleaned_data["task_type"],
                title=validator.cleaned_data["title"],
                coin_reward=validator.cleaned_data["coin_reward"],
                frequency=validator.cleaned_data["frequency"],
                external_url=validator.cleaned_data.get("external_url") or "",
                is_active=validator.cleaned_data.get("is_active", True),
            )

            # Track in PostHog
            capture_event(
                request.user.id,
                "cms_reward_task_created",
                {
                    "task_id": task.id,
                    "task_type": task.task_type,
                    "coin_reward": task.coin_reward,
                    "frequency": task.frequency,
                },
            )

            messages.success(
                request, f'Reward task "{task.title}" created successfully!'
            )
            return redirect("admin_dashboard:reward_task_detail", task_id=task.id)
        except Exception as e:
            logger.error(f"Error creating reward task: {str(e)}")
            messages.error(request, f"Error creating task: {str(e)}")

    context = {
        "mode": "create",
        "frequency_choices": [
            ("once", "Once"),
            ("daily", "Daily"),
            ("weekly", "Weekly"),
        ],
    }
    return render(request, "admin_dashboard/rewards/task_form.html", context)


@login_required
@requires_coin_admin
def reward_task_edit(request, task_id):
    """Edit reward task - Coin Admin access"""
    task = get_object_or_404(RewardTask, id=task_id)

    if request.method == "POST":
        from admin_dashboard.validators import FormValidator

        validator = FormValidator(request.POST, instance=task)
        validator.required("task_type", "Task Type")
        validator.max_length("task_type", 50, "Task Type")
        validator.unique("task_type", RewardTask, label="Task Type")
        validator.required("title", "Title")
        validator.max_length("title", 200, "Title")
        validator.required("coin_reward", "Coin Reward")
        validator.integer("coin_reward", "Coin Reward")
        validator.min_value("coin_reward", 1, "Coin Reward")
        validator.required("frequency", "Frequency")
        validator.choice("frequency", ["once", "daily", "weekly"], "Frequency")
        validator.optional("external_url")
        if request.POST.get("external_url"):
            validator.url("external_url", "External URL")
        validator.boolean("is_active")

        if not validator.is_valid():
            validator.render_errors(request)
            return render(
                request,
                "admin_dashboard/rewards/task_form.html",
                {
                    "form_data": request.POST,
                    "task": task,
                    "mode": "edit",
                    "frequency_choices": [
                        ("once", "Once"),
                        ("daily", "Daily"),
                        ("weekly", "Weekly"),
                    ],
                },
            )

        try:
            task.task_type = validator.cleaned_data["task_type"]
            task.title = validator.cleaned_data["title"]
            task.coin_reward = validator.cleaned_data["coin_reward"]
            task.frequency = validator.cleaned_data["frequency"]
            task.external_url = validator.cleaned_data.get("external_url") or ""
            task.is_active = validator.cleaned_data.get("is_active", True)
            task.save()

            # Track in PostHog
            capture_event(
                request.user.id,
                "cms_reward_task_updated",
                {
                    "task_id": task.id,
                    "task_type": task.task_type,
                    "coin_reward": task.coin_reward,
                },
            )

            messages.success(
                request, f'Reward task "{task.title}" updated successfully!'
            )
            return redirect("admin_dashboard:reward_task_detail", task_id=task.id)
        except Exception as e:
            logger.error(f"Error updating reward task: {str(e)}")
            messages.error(request, f"Error updating task: {str(e)}")

    context = {
        "task": task,
        "mode": "edit",
        "frequency_choices": [
            ("once", "Once"),
            ("daily", "Daily"),
            ("weekly", "Weekly"),
        ],
    }
    return render(request, "admin_dashboard/rewards/task_form.html", context)


@login_required
@requires_coin_reader
def reward_task_detail(request, task_id):
    """View reward task details with claim statistics - Coin Reader+ access"""
    task = get_object_or_404(RewardTask, id=task_id)

    # Get recent claims
    recent_claims = task.user_claims.select_related("user").order_by("-claimed_at")[:10]

    # Stats
    from django.db.models import Sum

    total_claims = task.user_claims.count()
    unique_users = task.user_claims.values("user").distinct().count()
    total_coins_disbursed = (
        task.user_claims.aggregate(total=Sum("coins_earned"))["total"] or 0
    )

    context = {
        "task": task,
        "recent_claims": recent_claims,
        "total_claims": total_claims,
        "unique_users": unique_users,
        "total_coins_disbursed": total_coins_disbursed,
    }

    return render(request, "admin_dashboard/rewards/task_detail.html", context)


@login_required
@requires_coin_admin
@require_http_methods(["POST"])
def reward_task_delete(request, task_id):
    """Delete reward task - Coin Admin access"""
    task = get_object_or_404(RewardTask, id=task_id)

    # Check if task has claims
    if task.user_claims.exists():
        messages.error(
            request,
            f'Cannot delete "{task.title}" - it has {task.user_claims.count()} claims. '
            "Deactivate instead to preserve history.",
        )
        return redirect("admin_dashboard:reward_task_list")

    try:
        task_title = task.title
        task.delete()
        messages.success(request, f'Reward task "{task_title}" deleted successfully.')
    except Exception as e:
        logger.error(f"Error deleting reward task: {str(e)}")
        messages.error(request, f"Error deleting task: {str(e)}")

    return redirect("admin_dashboard:reward_task_list")


@login_required
@requires_coin_admin
@require_http_methods(["POST"])
def reward_task_toggle_active(request, task_id):
    """Toggle task active status - Coin Admin access"""
    task = get_object_or_404(RewardTask, id=task_id)

    task.is_active = not task.is_active
    task.save()

    status = "activated" if task.is_active else "deactivated"
    messages.success(request, f'Reward task "{task.title}" {status}.')

    return redirect("admin_dashboard:reward_task_list")


# ============================================================================
# REWARD AUDIT VIEWS (Read-Only)
# ============================================================================


@login_required
@requires_coin_reader
def reward_claim_list(request):
    """List all user reward claims - Coin Reader+ access"""
    from django.db.models import Q, Sum

    claims = UserRewardClaim.objects.select_related("user", "task").order_by(
        "-claimed_at"
    )

    # Filters
    task_filter = request.GET.get("task", "").strip()
    if task_filter:
        try:
            claims = claims.filter(task_id=int(task_filter))
        except ValueError:
            pass

    user_filter = request.GET.get("user", "").strip()
    if user_filter:
        claims = claims.filter(
            Q(user__email__icontains=user_filter)
            | Q(user__username__icontains=user_filter)
        )

    date_from = request.GET.get("date_from", "").strip()
    date_to = request.GET.get("date_to", "").strip()
    if date_from:
        claims = claims.filter(claimed_at__date__gte=date_from)
    if date_to:
        claims = claims.filter(claimed_at__date__lte=date_to)

    # Pagination
    paginator = Paginator(claims, 20)
    page_number = request.GET.get("page")
    claims = paginator.get_page(page_number)

    # Stats
    total_claims = UserRewardClaim.objects.count()
    total_coins = (
        UserRewardClaim.objects.aggregate(total=Sum("coins_earned"))["total"] or 0
    )
    unique_users = UserRewardClaim.objects.values("user").distinct().count()

    context = {
        "claims": claims,
        "total_claims": total_claims,
        "total_coins": total_coins,
        "unique_users": unique_users,
        "tasks": RewardTask.objects.all(),
        "task_filter": task_filter,
        "user_filter": user_filter,
        "date_from": date_from,
        "date_to": date_to,
    }

    return render(request, "admin_dashboard/rewards/claim_list.html", context)


@login_required
@requires_coin_reader
def reward_claim_detail(request, claim_id):
    """View single reward claim - Coin Reader+ access"""
    claim = get_object_or_404(
        UserRewardClaim.objects.select_related("user", "task"), id=claim_id
    )

    # Get user's other claims for same task
    related_claims = (
        UserRewardClaim.objects.filter(user=claim.user, task=claim.task)
        .exclude(id=claim.id)
        .order_by("-claimed_at")[:5]
    )

    context = {
        "claim": claim,
        "related_claims": related_claims,
    }

    return render(request, "admin_dashboard/rewards/claim_detail.html", context)


# ============================================================================
# CHECK-IN REWARD CONFIGURATION
# ============================================================================


@login_required
@requires_coin_reader
def checkin_reward_list(request):
    """List 7-day check-in reward configuration - Coin Reader+ access"""
    from django.db.models import Sum

    configs = CheckInRewardConfig.objects.all().order_by("day_number")

    # Calculate totals
    total_coins_per_week = sum(c.coin_reward for c in configs if c.is_active)
    active_configs = configs.filter(is_active=True).count()

    # Get usage stats
    total_checkins = CheckInHistory.objects.count()
    total_coins_disbursed = (
        CheckInHistory.objects.aggregate(total=Sum("coins_earned"))["total"] or 0
    )

    context = {
        "configs": configs,
        "total_coins_per_week": total_coins_per_week,
        "active_configs": active_configs,
        "total_checkins": total_checkins,
        "total_coins_disbursed": total_coins_disbursed,
    }

    return render(request, "admin_dashboard/checkin/reward_list.html", context)


@login_required
@requires_coin_manager
def checkin_reward_create(request):
    """Create new check-in reward config - Coin Manager+ access"""
    if request.method == "POST":
        from admin_dashboard.validators import FormValidator

        validator = FormValidator(request.POST)
        validator.required("day_number", "Day Number")
        validator.integer("day_number", "Day Number")
        validator.range("day_number", 1, 7, "Day Number")
        validator.unique("day_number", CheckInRewardConfig, label="Day Number")
        validator.required("coin_reward", "Coin Reward")
        validator.integer("coin_reward", "Coin Reward")
        validator.min_value("coin_reward", 0, "Coin Reward")
        validator.boolean("is_active")

        if not validator.is_valid():
            validator.render_errors(request)
            existing_days = set(
                CheckInRewardConfig.objects.values_list("day_number", flat=True)
            )
            suggested_day = next(
                (d for d in range(1, 8) if d not in existing_days), None
            )
            return render(
                request,
                "admin_dashboard/checkin/reward_form.html",
                {
                    "form_data": request.POST,
                    "mode": "create",
                    "suggested_day": suggested_day,
                },
            )

        try:
            config = CheckInRewardConfig.objects.create(
                day_number=validator.cleaned_data["day_number"],
                coin_reward=validator.cleaned_data["coin_reward"],
                is_active=validator.cleaned_data.get("is_active", True),
            )

            # Track in PostHog
            capture_event(
                request.user.id,
                "cms_checkin_config_created",
                {
                    "config_id": config.id,
                    "day_number": config.day_number,
                    "coin_reward": config.coin_reward,
                },
            )

            messages.success(request, f"Day {config.day_number} reward config created!")
            return redirect("admin_dashboard:checkin_reward_list")
        except Exception as e:
            logger.error(f"Error creating check-in config: {str(e)}")
            messages.error(request, f"Error creating config: {str(e)}")

    # Suggest next missing day
    existing_days = set(
        CheckInRewardConfig.objects.values_list("day_number", flat=True)
    )
    suggested_day = next((d for d in range(1, 8) if d not in existing_days), None)

    context = {
        "mode": "create",
        "suggested_day": suggested_day,
    }
    return render(request, "admin_dashboard/checkin/reward_form.html", context)


@login_required
@requires_coin_admin
def checkin_reward_edit(request, config_id):
    """Edit check-in reward config - Coin Admin access"""
    config = get_object_or_404(CheckInRewardConfig, id=config_id)

    if request.method == "POST":
        from admin_dashboard.validators import FormValidator

        validator = FormValidator(request.POST, instance=config)
        validator.required("day_number", "Day Number")
        validator.integer("day_number", "Day Number")
        validator.range("day_number", 1, 7, "Day Number")
        validator.unique("day_number", CheckInRewardConfig, label="Day Number")
        validator.required("coin_reward", "Coin Reward")
        validator.integer("coin_reward", "Coin Reward")
        validator.min_value("coin_reward", 0, "Coin Reward")
        validator.boolean("is_active")

        if not validator.is_valid():
            validator.render_errors(request)
            return render(
                request,
                "admin_dashboard/checkin/reward_form.html",
                {
                    "form_data": request.POST,
                    "config": config,
                    "mode": "edit",
                },
            )

        try:
            config.day_number = validator.cleaned_data["day_number"]
            config.coin_reward = validator.cleaned_data["coin_reward"]
            config.is_active = validator.cleaned_data.get("is_active", True)
            config.save()

            # Track in PostHog
            capture_event(
                request.user.id,
                "cms_checkin_config_updated",
                {
                    "config_id": config.id,
                    "day_number": config.day_number,
                    "coin_reward": config.coin_reward,
                },
            )

            messages.success(request, f"Day {config.day_number} reward updated!")
            return redirect("admin_dashboard:checkin_reward_list")
        except Exception as e:
            logger.error(f"Error updating check-in config: {str(e)}")
            messages.error(request, f"Error updating config: {str(e)}")

    context = {
        "config": config,
        "mode": "edit",
    }
    return render(request, "admin_dashboard/checkin/reward_form.html", context)


@login_required
@requires_coin_reader
def checkin_reward_detail(request, config_id):
    """View check-in reward config details - Coin Reader+ access"""
    config = get_object_or_404(CheckInRewardConfig, id=config_id)

    # Get history for this day number
    history_for_day = (
        CheckInHistory.objects.filter(day_number=config.day_number)
        .select_related("user")
        .order_by("-checkin_date")[:20]
    )

    # Stats
    from django.db.models import Sum

    total_claims = CheckInHistory.objects.filter(day_number=config.day_number).count()
    total_coins_disbursed = (
        CheckInHistory.objects.filter(day_number=config.day_number).aggregate(
            total=Sum("coins_earned")
        )["total"]
        or 0
    )

    context = {
        "config": config,
        "history_for_day": history_for_day,
        "total_claims": total_claims,
        "total_coins_disbursed": total_coins_disbursed,
    }

    return render(request, "admin_dashboard/checkin/reward_detail.html", context)


@login_required
@requires_coin_admin
@require_http_methods(["POST"])
def checkin_reward_delete(request, config_id):
    """Delete check-in reward config - Coin Admin access"""
    config = get_object_or_404(CheckInRewardConfig, id=config_id)

    # Check if config has history
    history_count = CheckInHistory.objects.filter(day_number=config.day_number).count()
    if history_count > 0:
        messages.warning(
            request,
            f"Day {config.day_number} has {history_count} check-in records. "
            "Deactivate instead to preserve history.",
        )

    try:
        day_number = config.day_number
        config.delete()
        messages.success(request, f"Day {day_number} reward config deleted.")
    except Exception as e:
        logger.error(f"Error deleting check-in config: {str(e)}")
        messages.error(request, f"Error deleting config: {str(e)}")

    return redirect("admin_dashboard:checkin_reward_list")


@login_required
@requires_coin_admin
@require_http_methods(["POST"])
def checkin_reward_toggle_active(request, config_id):
    """Toggle config active status - Coin Admin access"""
    config = get_object_or_404(CheckInRewardConfig, id=config_id)

    config.is_active = not config.is_active
    config.save()

    status = "activated" if config.is_active else "deactivated"
    messages.success(request, f"Day {config.day_number} reward {status}.")

    return redirect("admin_dashboard:checkin_reward_list")


# ============================================================================
# CHECK-IN AUDIT VIEWS (Read-Only)
# ============================================================================


@login_required
@requires_coin_reader
def checkin_history_list(request):
    """List check-in history - Coin Reader+ access"""
    from django.db.models import Avg, Count, Q, Sum

    history = CheckInHistory.objects.select_related("user").order_by("-checkin_date")

    # Filters
    user_filter = request.GET.get("user", "").strip()
    if user_filter:
        history = history.filter(
            Q(user__email__icontains=user_filter)
            | Q(user__username__icontains=user_filter)
        )

    day_filter = request.GET.get("day", "").strip()
    if day_filter:
        try:
            history = history.filter(day_number=int(day_filter))
        except ValueError:
            pass

    date_from = request.GET.get("date_from", "").strip()
    date_to = request.GET.get("date_to", "").strip()
    if date_from:
        history = history.filter(checkin_date__gte=date_from)
    if date_to:
        history = history.filter(checkin_date__lte=date_to)

    # Pagination
    paginator = Paginator(history, 20)
    page_number = request.GET.get("page")
    history = paginator.get_page(page_number)

    # Stats
    stats = CheckInHistory.objects.aggregate(
        total_checkins=Count("id"),
        total_coins=Sum("coins_earned"),
        avg_streak=Avg("streak_count"),
        unique_users=Count("user", distinct=True),
    )

    context = {
        "history": history,
        "stats": stats,
        "user_filter": user_filter,
        "day_filter": day_filter,
        "date_from": date_from,
        "date_to": date_to,
    }

    return render(request, "admin_dashboard/checkin/history_list.html", context)


@login_required
@requires_coin_permission("read")
def coin_management_guidelines(request):
    """
    Coin package setup guidelines page.
    Displays comprehensive instructions for configuring coin packages across
    Google Play Console, RevenueCat, and CMS.
    """
    context = {
        "page_title": "Coin Package Setup Guidelines",
    }
    return render(request, "admin_dashboard/coin_management_guidelines.html", context)


# ============================================================
# WEEKEND PASS MANAGEMENT VIEWS
# ============================================================


@login_required
@requires_revenue_reader
def weekend_pass_management(request):
    """Weekend pass offer management - Revenue Reader+ access"""
    from django.conf import settings

    from payment_integration.models import (
        StoreProduct,
        UserWeekendPass,
        WeekendPassProductConfig,
    )

    if request.method == "POST":
        action = request.POST.get("action")

        if action == "create_offer":
            if not (
                request.user.is_superuser
                or check_role_permission(request.user, "revenue", "create")
            ):
                messages.error(
                    request,
                    "You do not have permission to create weekend pass offers.",
                )
                return redirect("admin_dashboard:weekend_pass_management")

            try:

                product_id = (
                    request.POST.get("platform_store_id", "")
                    or f"wp_{StoreProduct.objects.count() + 1}"
                )
                sp = StoreProduct.objects.create(
                    product_id=product_id,
                    product_type="weekend_pass",
                    name=request.POST.get("name"),
                    description=request.POST.get("description", ""),
                    price=float(request.POST.get("price")),
                    original_price=float(request.POST.get("original_price")),
                    currency=request.POST.get("currency", "INR"),
                    discount_percent=int(request.POST.get("discount_percentage", 0)),
                    revenuecat_product_id=request.POST.get("revenuecat_product_id")
                    or None,
                    platform_store_id=request.POST.get("platform_store_id", ""),
                    display_order=int(request.POST.get("display_order", 0)),
                    is_active=bool(request.POST.get("is_active")),
                )
                wp_config = WeekendPassProductConfig.objects.create(
                    store_product=sp,
                    title_line1=request.POST.get("title_line1", ""),
                    title_line2=request.POST.get("title_line2", ""),
                    bonus_coins=int(request.POST.get("bonus_coins", 0)),
                    unlimited_access=bool(request.POST.get("unlimited_access")),
                    ad_free=bool(request.POST.get("ad_free")),
                    availability_start_day=int(
                        request.POST.get("availability_start_day", 4)
                    ),
                    availability_end_day=int(
                        request.POST.get("availability_end_day", 6)
                    ),
                )
                icon_file = request.FILES.get("icon")
                if icon_file:
                    wp_config.icon = icon_file
                    wp_config.save()
                messages.success(
                    request,
                    f'Weekend pass offer "{sp.name}" created successfully!',
                )
            except Exception as e:
                messages.error(request, f"Error creating offer: {str(e)}")

        elif action == "update_offer":
            if not (
                request.user.is_superuser
                or check_role_permission(request.user, "revenue", "update")
            ):
                messages.error(
                    request,
                    "You do not have permission to update weekend pass offers.",
                )
                return redirect("admin_dashboard:weekend_pass_management")

            try:
                from payment_integration.models import (
                    StoreProduct,
                    WeekendPassProductConfig,
                )

                sp = StoreProduct.objects.get(id=request.POST.get("offer_id"))
                sp.name = request.POST.get("name")
                sp.description = request.POST.get("description", "")
                sp.price = float(request.POST.get("price"))
                sp.original_price = float(request.POST.get("original_price"))
                sp.currency = request.POST.get("currency", "INR")
                sp.discount_percent = int(request.POST.get("discount_percentage", 0))
                sp.revenuecat_product_id = (
                    request.POST.get("revenuecat_product_id") or None
                )
                sp.platform_store_id = request.POST.get("platform_store_id", "")
                sp.display_order = int(request.POST.get("display_order", 0))
                sp.is_active = bool(request.POST.get("is_active"))
                sp.save()

                config, _ = WeekendPassProductConfig.objects.get_or_create(
                    store_product=sp
                )
                config.title_line1 = request.POST.get("title_line1", "")
                config.title_line2 = request.POST.get("title_line2", "")
                config.bonus_coins = int(request.POST.get("bonus_coins", 0))
                config.unlimited_access = bool(request.POST.get("unlimited_access"))
                config.ad_free = bool(request.POST.get("ad_free"))
                config.availability_start_day = int(
                    request.POST.get("availability_start_day", 4)
                )
                config.availability_end_day = int(
                    request.POST.get("availability_end_day", 6)
                )
                icon_file = request.FILES.get("icon")
                if icon_file:
                    config.icon = icon_file
                config.save()

                messages.success(
                    request,
                    f'Weekend pass offer "{sp.name}" updated successfully!',
                )
            except StoreProduct.DoesNotExist:
                messages.error(request, "Offer not found.")
            except Exception as e:
                messages.error(request, f"Error updating offer: {str(e)}")

        return redirect("admin_dashboard:weekend_pass_management")

    # GET - list offers from StoreProduct
    from payment_integration.models import StoreProduct

    store_products = (
        StoreProduct.objects.filter(product_type="weekend_pass")
        .prefetch_related("weekend_pass_configs")
        .order_by("display_order")
    )

    offers = []
    for sp in store_products:
        config = sp.weekend_pass_configs.first()
        sp.title_line1 = config.title_line1 if config else ""
        sp.title_line2 = config.title_line2 if config else ""
        sp.bonus_coins = config.bonus_coins if config else 0
        sp.unlimited_access = config.unlimited_access if config else True
        sp.ad_free = config.ad_free if config else True
        sp.availability_start_day = config.availability_start_day if config else 4
        sp.availability_end_day = config.availability_end_day if config else 6
        sp.discount_percentage = sp.discount_percent
        sp.original_price = sp.original_price
        # Purchase stats from StoreProduct weekend passes
        sp.purchase_count = UserWeekendPass.objects.filter(
            product=sp, status="active"
        ).count()
        sp.total_purchases = UserWeekendPass.objects.filter(product=sp).count()
        sp.is_within_availability_window = (
            config.is_within_availability_window if config else (lambda: False)
        )
        offers.append(sp)

    active_offers_count = sum(1 for o in offers if o.is_active)
    total_purchases = UserWeekendPass.objects.filter(status="active").count()
    total_all_purchases = UserWeekendPass.objects.count()

    from core.feature_flags import is_feature_enabled

    feature_enabled = is_feature_enabled("enable_weekend_pass")

    context = {
        "offers": offers,
        "active_offers_count": active_offers_count,
        "total_purchases": total_purchases,
        "total_all_purchases": total_all_purchases,
        "feature_enabled": feature_enabled,
        "languages": settings.LANGUAGES,
    }

    return render(
        request,
        "admin_dashboard/weekend_pass_management.html",
        context,
    )


@login_required
@requires_revenue_reader
def weekend_pass_toggle_active(request, offer_id):
    """Toggle weekend pass offer active status"""
    if request.method == "POST":
        from payment_integration.models import StoreProduct

        if not (
            request.user.is_superuser
            or check_role_permission(request.user, "revenue", "update")
        ):
            messages.error(request, "You do not have permission to update offers.")
            return redirect("admin_dashboard:weekend_pass_management")

        offer = get_object_or_404(
            StoreProduct, id=offer_id, product_type="weekend_pass"
        )
        offer.is_active = not offer.is_active
        offer.save(update_fields=["is_active"])

        status_text = "enabled" if offer.is_active else "disabled"
        messages.success(request, f'Offer "{offer.name}" {status_text}.')

    return redirect("admin_dashboard:weekend_pass_management")


@login_required
@requires_revenue_reader
def weekend_pass_purchases(request):
    """View weekend pass purchase history"""
    from payment_integration.models import UserWeekendPass

    passes = (
        UserWeekendPass.objects.all()
        .select_related("user", "product")
        .order_by("-created_at")
    )

    # Filter by status
    status_filter = request.GET.get("status")
    if status_filter:
        passes = passes.filter(status=status_filter)

    paginator = Paginator(passes, 25)
    page_number = request.GET.get("page")
    page_obj = paginator.get_page(page_number)

    context = {
        "page_obj": page_obj,
        "status_filter": status_filter,
        "total_count": passes.count(),
    }

    return render(request, "admin_dashboard/weekend_pass_purchases.html", context)


# ============================================================
# STORE PRODUCT MANAGEMENT
# ============================================================


def store_product_management(request):
    """Unified store product management — all product types in one page."""
    from decimal import Decimal

    from payment_integration.models import (
        CoinProductConfig,
        StoreProduct,
        SubscriptionProductConfig,
        WeekendPassProductConfig,
    )

    if request.method == "POST":
        action = request.POST.get("action")

        if action == "create_product":
            try:
                product = StoreProduct.objects.create(
                    product_id=request.POST.get("product_id"),
                    product_type=request.POST.get("product_type"),
                    name=request.POST.get("name"),
                    description=request.POST.get("description", ""),
                    price=Decimal(request.POST.get("price")),
                    original_price=(
                        Decimal(request.POST.get("original_price"))
                        if request.POST.get("original_price")
                        else None
                    ),
                    currency=request.POST.get("currency", "INR"),
                    discount_percent=int(request.POST.get("discount_percent", 0)),
                    platform_store_id=request.POST.get("platform_store_id", ""),
                    revenuecat_product_id=(
                        request.POST.get("revenuecat_product_id") or None
                    ),
                    display_order=int(request.POST.get("display_order", 0)),
                    is_active=bool(request.POST.get("is_active")),
                )

                # Create type-specific config
                _create_product_config(request, product)

                messages.success(
                    request,
                    f'Product "{product.name}" created successfully!',
                )
            except Exception as e:
                messages.error(request, f"Error creating product: {str(e)}")

        elif action == "update_product":
            try:
                product = StoreProduct.objects.get(id=request.POST.get("product_pk"))
                product.name = request.POST.get("name")
                product.description = request.POST.get("description", "")
                product.price = Decimal(request.POST.get("price"))
                product.original_price = (
                    Decimal(request.POST.get("original_price"))
                    if request.POST.get("original_price")
                    else None
                )
                product.currency = request.POST.get("currency", "INR")
                product.discount_percent = int(request.POST.get("discount_percent", 0))
                product.platform_store_id = request.POST.get("platform_store_id", "")
                product.revenuecat_product_id = (
                    request.POST.get("revenuecat_product_id") or None
                )
                product.display_order = int(request.POST.get("display_order", 0))
                product.is_active = bool(request.POST.get("is_active"))
                product.save()

                # Update type-specific config
                _update_product_config(request, product)

                messages.success(
                    request,
                    f'Product "{product.name}" updated successfully!',
                )
            except StoreProduct.DoesNotExist:
                messages.error(request, "Product not found.")
            except Exception as e:
                messages.error(request, f"Error updating product: {str(e)}")

        elif action == "delete_product":
            try:
                product = StoreProduct.objects.get(id=request.POST.get("product_pk"))
                name = product.name
                product.delete()
                messages.success(request, f'Product "{name}" deleted.')
            except StoreProduct.DoesNotExist:
                messages.error(request, "Product not found.")

        elif action == "toggle_active":
            try:
                product = StoreProduct.objects.get(id=request.POST.get("product_pk"))
                product.is_active = not product.is_active
                product.save(update_fields=["is_active"])
                status_text = "enabled" if product.is_active else "disabled"
                messages.success(request, f'Product "{product.name}" {status_text}.')
            except StoreProduct.DoesNotExist:
                messages.error(request, "Product not found.")

        return redirect("admin_dashboard:store_product_management")

    # GET — list all products grouped by type
    products = (
        StoreProduct.objects.all()
        .prefetch_related(
            "coin_configs",
            "subscription_configs",
            "weekend_pass_configs",
        )
        .order_by("product_type", "display_order")
    )

    grouped = {}
    for p in products:
        grouped.setdefault(p.get_product_type_display(), []).append(p)

    context = {
        "grouped_products": grouped,
        "total_products": products.count(),
        "active_products": products.filter(is_active=True).count(),
        "product_type_choices": StoreProduct.ProductType.choices,
    }

    return render(request, "admin_dashboard/store_product_management.html", context)


def _create_product_config(request, product):
    """Create type-specific config based on product_type."""
    from payment_integration.models import (
        CoinProductConfig,
        SubscriptionProductConfig,
        WeekendPassProductConfig,
    )

    if product.product_type == "coin_package":
        CoinProductConfig.objects.create(
            store_product=product,
            coins=int(request.POST.get("coins", 0)),
            bonus_coins=int(request.POST.get("bonus_coins", 0)),
            for_new_users_only=bool(request.POST.get("for_new_users_only")),
        )
    elif product.product_type == "subscription":
        SubscriptionProductConfig.objects.create(
            store_product=product,
            billing_period=request.POST.get("billing_period", "monthly"),
            monthly_coin_grant=int(request.POST.get("monthly_coin_grant", 0)),
            ad_free=bool(request.POST.get("ad_free")),
            early_access=bool(request.POST.get("early_access")),
            exclusive_content=bool(request.POST.get("exclusive_content")),
            revenuecat_entitlement_id=request.POST.get("revenuecat_entitlement_id", ""),
        )
    elif product.product_type == "weekend_pass":
        WeekendPassProductConfig.objects.create(
            store_product=product,
            title_line1=request.POST.get("title_line1", ""),
            title_line2=request.POST.get("title_line2", ""),
            bonus_coins=int(request.POST.get("wp_bonus_coins", 0)),
            unlimited_access=bool(request.POST.get("unlimited_access")),
            ad_free=bool(request.POST.get("wp_ad_free")),
            availability_start_day=int(request.POST.get("availability_start_day", 4)),
            availability_end_day=int(request.POST.get("availability_end_day", 6)),
        )


def _update_product_config(request, product):
    """Update type-specific config for existing product."""
    from payment_integration.models import (
        CoinProductConfig,
        SubscriptionProductConfig,
        WeekendPassProductConfig,
    )

    if product.product_type == "coin_package":
        config, _ = CoinProductConfig.objects.get_or_create(store_product=product)
        config.coins = int(request.POST.get("coins", config.coins))
        config.bonus_coins = int(request.POST.get("bonus_coins", config.bonus_coins))
        config.for_new_users_only = bool(request.POST.get("for_new_users_only"))
        config.save()
    elif product.product_type == "subscription":
        config, _ = SubscriptionProductConfig.objects.get_or_create(
            store_product=product
        )
        config.billing_period = request.POST.get(
            "billing_period", config.billing_period
        )
        config.monthly_coin_grant = int(
            request.POST.get("monthly_coin_grant", config.monthly_coin_grant)
        )
        config.ad_free = bool(request.POST.get("ad_free"))
        config.early_access = bool(request.POST.get("early_access"))
        config.exclusive_content = bool(request.POST.get("exclusive_content"))
        config.revenuecat_entitlement_id = request.POST.get(
            "revenuecat_entitlement_id",
            config.revenuecat_entitlement_id,
        )
        config.save()
    elif product.product_type == "weekend_pass":
        config, _ = WeekendPassProductConfig.objects.get_or_create(
            store_product=product
        )
        config.title_line1 = request.POST.get("title_line1", config.title_line1)
        config.title_line2 = request.POST.get("title_line2", config.title_line2)
        config.bonus_coins = int(request.POST.get("wp_bonus_coins", config.bonus_coins))
        config.unlimited_access = bool(request.POST.get("unlimited_access"))
        config.ad_free = bool(request.POST.get("wp_ad_free"))
        config.availability_start_day = int(
            request.POST.get("availability_start_day", config.availability_start_day)
        )
        config.availability_end_day = int(
            request.POST.get("availability_end_day", config.availability_end_day)
        )
        config.save()
