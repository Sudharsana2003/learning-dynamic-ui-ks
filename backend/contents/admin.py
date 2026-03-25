import logging

from django.contrib import admin, messages
from django.http import HttpResponseRedirect, JsonResponse
from django.shortcuts import get_object_or_404
from django.urls import path
from django.utils.html import format_html

from core.history_admin import RestrictedHistoryAdmin

# Import translation module first to register models
try:
    from . import translation  # noqa: F401
except ImportError:
    pass

from modeltranslation.admin import TranslationAdmin

from .cloudflare_utils import CloudflareStreamClient, update_episode_from_cloudflare
from .models import (
    Episode,
    EpisodeMetadata,
    EpisodeSubtitle,
    Genre,
    Rating,
    Season,
    Show,
    Trailer,
    TrailerLike,
)


class ShowAdmin(RestrictedHistoryAdmin, TranslationAdmin):
    list_display = ("title", "genre", "is_coming_soon", "created_at")
    list_filter = ("genre", "is_coming_soon")
    search_fields = ("title", "description")
    history_list_display = ["title", "genre", "is_coming_soon", "is_active"]

    class Media:
        js = (
            "http://ajax.googleapis.com/ajax/libs/jquery/1.9.1/jquery.min.js",
            "http://ajax.googleapis.com/ajax/libs/jqueryui/1.10.2/jquery-ui.min.js",
            "modeltranslation/js/tabbed_translation_fields.js",
        )
        css = {
            "screen": ("modeltranslation/css/tabbed_translation_fields.css",),
        }


class EpisodeAdmin(RestrictedHistoryAdmin, TranslationAdmin):
    inlines = []
    history_list_display = [
        "title",
        "show",
        "episode_number",
        "coin_cost",
        "is_active",
        "preferred_provider",
    ]
    list_display = (
        "title",
        "show",
        "season",
        "episode_number",
        "preferred_provider",
        "active_provider_display",
        "coin_cost",
        "is_active",
    )
    list_filter = (
        "show",
        "is_active",
        "cloudflare_processing_status",
        "bunny_processing_status",
        "metadata_synced",
    )
    search_fields = ("title", "show__title")
    readonly_fields = ("created_at",)

    class Media:
        js = (
            "http://ajax.googleapis.com/ajax/libs/jquery/1.9.1/jquery.min.js",
            "http://ajax.googleapis.com/ajax/libs/jqueryui/1.10.2/jquery-ui.min.js",
            "modeltranslation/js/tabbed_translation_fields.js",
            "contents/admin/episode_admin.js",
        )
        css = {
            "screen": ("modeltranslation/css/tabbed_translation_fields.css",),
        }

    fieldsets = (
        (
            "Episode Information",
            {"fields": ("show", "title", "season", "episode_number")},
        ),
        (
            "Video Management",
            {
                "fields": (
                    "preferred_provider",
                    "cloudflare_video_id",
                    "bunny_video_id",
                    "cloudflare_processing_status",
                    "bunny_processing_status",
                    "video_duration",
                )
            },
        ),
        ("Access Control", {"fields": ("coin_cost", "unlock_time", "is_active")}),
        (
            "Metadata",
            {
                "fields": ("metadata_synced", "created_at", "total_views"),
                "classes": ("collapse",),
            },
        ),
    )

    actions = [
        "generate_upload_urls",
        "refresh_cloudflare_status",
        "test_stream_access",
        "invalidate_metadata",
        "sync_metadata_from_cloudflare",
        "force_metadata_sync",
        "clear_all_caches",
        "warm_metadata_cache",
    ]

    @admin.action(description="Invalidate metadata cache for selected episodes")
    def invalidate_metadata(self, request, queryset):
        for episode in queryset:
            episode.invalidate_metadata()
            self.message_user(
                request, f"Invalidated metadata cache for '{episode.title}'."
            )

    @admin.action(description="Sync metadata from Cloudflare for selected episodes")
    def sync_metadata_from_cloudflare(self, request, queryset):
        """Sync metadata for episodes that haven't been synced yet"""
        synced_count = 0
        failed_count = 0

        for episode in queryset:
            if not episode.cloudflare_video_id:
                messages.warning(
                    request, f"Episode '{episode.title}' has no Cloudflare video ID"
                )
                continue

            try:
                if episode.sync_metadata_from_cloudflare():
                    synced_count += 1
                    messages.success(request, f"Synced metadata for '{episode.title}'")
                else:
                    failed_count += 1
                    messages.error(
                        request, f"Failed to sync metadata for '{episode.title}'"
                    )
            except Exception as e:
                failed_count += 1
                messages.error(request, f"Error syncing '{episode.title}': {str(e)}")

        if synced_count > 0:
            messages.success(
                request, f"Successfully synced metadata for {synced_count} episodes"
            )
        if failed_count > 0:
            messages.error(
                request, f"Failed to sync metadata for {failed_count} episodes"
            )

    @admin.action(description="Force metadata re-sync for selected episodes")
    def force_metadata_sync(self, request, queryset):
        """Force re-sync metadata even if already synced"""
        synced_count = 0
        failed_count = 0

        for episode in queryset:
            if not episode.cloudflare_video_id:
                messages.warning(
                    request, f"Episode '{episode.title}' has no Cloudflare video ID"
                )
                continue

            try:
                # Force re-sync by invalidating first
                episode.invalidate_metadata()

                if episode.sync_metadata_from_cloudflare():
                    synced_count += 1
                    messages.success(
                        request, f"Force-synced metadata for '{episode.title}'"
                    )
                else:
                    failed_count += 1
                    messages.error(
                        request, f"Failed to force-sync metadata for '{episode.title}'"
                    )
            except Exception as e:
                failed_count += 1
                messages.error(
                    request, f"Error force-syncing '{episode.title}': {str(e)}"
                )

        if synced_count > 0:
            messages.success(
                request,
                f"Successfully force-synced metadata for {synced_count} episodes",
            )
        if failed_count > 0:
            messages.error(
                request, f"Failed to force-sync metadata for {failed_count} episodes"
            )

    @admin.action(description="Clear all caches for selected episodes")
    def clear_all_caches(self, request, queryset):
        """Clear all cached data for selected episodes"""
        cleared_count = 0

        for episode in queryset:
            try:
                episode.invalidate_metadata()
                cleared_count += 1
            except Exception as e:
                messages.error(
                    request, f"Failed to clear cache for '{episode.title}': {str(e)}"
                )

        if cleared_count > 0:
            messages.success(
                request, f"Successfully cleared caches for {cleared_count} episodes"
            )

    @admin.action(description="Warm metadata cache for selected episodes")
    def warm_metadata_cache(self, request, queryset):
        """Pre-load metadata cache for selected episodes"""
        warmed_count = 0
        failed_count = 0

        for episode in queryset:
            if not episode.cloudflare_video_id:
                messages.warning(
                    request, f"Episode '{episode.title}' has no Cloudflare video ID"
                )
                continue

            try:
                # Force metadata sync to warm cache
                if episode.sync_metadata_from_cloudflare():
                    # Also warm the metadata URLs cache
                    from contents.cloudflare_utils import get_stream_urls

                    get_stream_urls(episode)  # This will cache the URLs

                    warmed_count += 1
                    messages.success(request, f"Warmed cache for '{episode.title}'")
                else:
                    failed_count += 1
                    messages.error(
                        request, f"Failed to warm cache for '{episode.title}'"
                    )
            except Exception as e:
                failed_count += 1
                messages.error(
                    request, f"Error warming cache for '{episode.title}': {str(e)}"
                )

        if warmed_count > 0:
            messages.success(
                request, f"Successfully warmed caches for {warmed_count} episodes"
            )
        if failed_count > 0:
            messages.error(
                request, f"Failed to warm caches for {failed_count} episodes"
            )

    def get_form(self, request, obj=None, **kwargs):
        """Customize form to show default values and help text for all language versions"""
        form = super().get_form(request, obj, **kwargs)

        # Get all available language codes from settings
        from django.conf import settings

        languages = [settings.LANGUAGE_CODE] + [
            lang[0] for lang in getattr(settings, "LANGUAGES", [])
        ]

        # Add help text for all language-specific video ID fields
        for lang_code in set(languages):
            cf_field = f"cloudflare_video_id_{lang_code}"
            bunny_field = f"bunny_video_id_{lang_code}"
            cf_status_field = f"cloudflare_processing_status_{lang_code}"
            bunny_status_field = f"bunny_processing_status_{lang_code}"

            if cf_field in form.base_fields:
                form.base_fields[cf_field].help_text = (
                    f"Cloudflare Stream video ID for {lang_code.upper()}. Default: Empty (no video)"
                )
                form.base_fields[cf_field].widget.attrs["placeholder"] = "No video ID"

            if bunny_field in form.base_fields:
                form.base_fields[bunny_field].help_text = (
                    f"Bunny CDN video ID for {lang_code.upper()}. Default: Empty (no video)"
                )
                form.base_fields[bunny_field].widget.attrs[
                    "placeholder"
                ] = "No video ID"

            if cf_status_field in form.base_fields:
                form.base_fields[cf_status_field].help_text = (
                    f"Cloudflare status for {lang_code.upper()}. Default: 'Pending Upload'"
                )
                # Set initial value to 'pending' for new objects or when no video exists
                if not obj:
                    form.base_fields[cf_status_field].initial = "pending"

            if bunny_status_field in form.base_fields:
                form.base_fields[bunny_status_field].help_text = (
                    f"Bunny CDN status for {lang_code.upper()}. Default: 'Pending Upload'"
                )
                # Set initial value to 'pending' for new objects or when no video exists
                if not obj:
                    form.base_fields[bunny_status_field].initial = "pending"

        # Also handle base fallback fields if they exist
        if "cloudflare_video_id" in form.base_fields:
            form.base_fields["cloudflare_video_id"].help_text = (
                "Cloudflare Stream video ID (fallback/default). Default: Empty"
            )
            form.base_fields["cloudflare_video_id"].widget.attrs[
                "placeholder"
            ] = "No video ID (empty)"

        if "bunny_video_id" in form.base_fields:
            form.base_fields["bunny_video_id"].help_text = (
                "Bunny CDN video ID (fallback/default). Default: Empty"
            )
            form.base_fields["bunny_video_id"].widget.attrs[
                "placeholder"
            ] = "No video ID (empty)"

        if "cloudflare_processing_status" in form.base_fields:
            form.base_fields["cloudflare_processing_status"].help_text = (
                "Cloudflare processing status (fallback). Default: 'Pending Upload'"
            )
            if not obj:
                form.base_fields["cloudflare_processing_status"].initial = "pending"

        if "bunny_processing_status" in form.base_fields:
            form.base_fields["bunny_processing_status"].help_text = (
                "Bunny CDN processing status (fallback). Default: 'Pending Upload'"
            )
            if not obj:
                form.base_fields["bunny_processing_status"].initial = "pending"

        return form

    @admin.display(description="Active Provider")
    def active_provider_display(self, obj):
        """Display which provider is currently active for streaming"""
        active = obj.primary_provider

        provider_icons = {"cloudflare": "☁️", "bunny": "🐰"}

        provider_colors = {"cloudflare": "#0051ff", "bunny": "#ff6b00"}

        icon = provider_icons.get(active, "❓")
        color = provider_colors.get(active, "gray")

        return format_html(
            '<span style="color: {}; font-weight: bold;">{} {}</span>',
            color,
            icon,
            active.title(),
        )

    @admin.display(description="Cloudflare")
    def cloudflare_video_status(self, obj):
        """Display Cloudflare video status with action buttons"""
        if not obj.cloudflare_video_id:
            return format_html('<span style="color: red;">No Video</span>')

        status_colors = {
            "pending": "orange",
            "uploading": "blue",
            "processing": "blue",
            "ready": "green",
            "failed": "red",
        }

        color = status_colors.get(obj.cloudflare_processing_status, "gray")

        return format_html(
            '<span style="color: {};">{}</span><br>' "<small>ID: {}</small>",
            color,
            obj.cloudflare_processing_status.title(),
            (
                obj.cloudflare_video_id[:20] + "..."
                if len(obj.cloudflare_video_id) > 20
                else obj.cloudflare_video_id
            ),
        )

    @admin.display(description="Bunny CDN")
    def bunny_video_status(self, obj):
        """Display Bunny CDN video status"""
        if not obj.bunny_video_id:
            return format_html('<span style="color: red;">No Video</span>')

        status_colors = {
            "pending": "orange",
            "uploading": "blue",
            "processing": "blue",
            "ready": "green",
            "failed": "red",
        }

        color = status_colors.get(obj.bunny_processing_status, "gray")

        return format_html(
            '<span style="color: {};">{}</span><br>' "<small>ID: {}</small>",
            color,
            obj.bunny_processing_status.title(),
            (
                obj.bunny_video_id[:20] + "..."
                if len(obj.bunny_video_id) > 20
                else obj.bunny_video_id
            ),
        )

    @admin.display(description="Metadata Sync")
    def metadata_sync_status(self, obj):
        """Display metadata sync status with visual indicators"""
        if not obj.cloudflare_video_id:
            return format_html('<span style="color: #6c757d;">❌ No Video ID</span>')

        if obj.metadata_synced:
            duration_text = (
                f" ({obj.video_duration:.0f}s)" if obj.video_duration else ""
            )
            return format_html(
                '<span style="color: green;">✅ Synced{}</span><br>'
                '<small style="color: #6c757d;">Ready for streaming</small>',
                duration_text,
            )
        else:
            return format_html(
                '<span style="color: red;">❌ Not Synced</span><br>'
                '<small style="color: #d63384;">First stream will be slow</small>'
            )

    @admin.display(description="Cache Status")
    def cache_status(self, obj):
        """Display cache status for episode metadata"""
        if not obj.cloudflare_video_id:
            return format_html('<span style="color: #6c757d;">❌ No Video ID</span>')

        try:
            from django.core.cache import cache

            # Check metadata cache
            metadata_cache_key = f"episode_metadata_{obj.id}_{obj.cloudflare_video_id}"
            metadata_cached = cache.get(metadata_cache_key) is not None

            # Check sync cache
            sync_cache_key = f"metadata_sync_{obj.cloudflare_video_id}"
            sync_cached = cache.get(sync_cache_key) is not None

            status_parts = []
            if metadata_cached:
                status_parts.append('<span style="color: green;">📋 Metadata</span>')
            else:
                status_parts.append('<span style="color: #6c757d;">📋 Metadata</span>')

            if sync_cached:
                status_parts.append('<span style="color: green;">🔄 Sync</span>')
            else:
                status_parts.append('<span style="color: #6c757d;">🔄 Sync</span>')

            cache_summary = "Cached" if (metadata_cached or sync_cached) else "No cache"
            color = "green" if (metadata_cached or sync_cached) else "#6c757d"

            return format_html(
                '<div style="color: {};">{}</div>' "<small>{}</small>",
                color,
                cache_summary,
                " | ".join(status_parts),
            )
        except Exception:
            return format_html('<span style="color: red;">❌ Cache Error</span>')

    @admin.display(description="Audio Tracks")
    def audio_tracks_summary(self, obj):
        """Display summary of audio tracks with quick actions"""
        if not obj.pk:
            return "Save episode first to add audio tracks"

        tracks = obj.audio_tracks.filter(is_active=True)
        if not tracks.exists():
            return format_html(
                '<span style="color: #6c757d;">No audio tracks</span><br>'
                "<small>Use the Audio Tracks section below to add tracks</small>"
            )

        summary_parts = []
        for track in tracks:
            # Handle both dict and model instance formats
            if isinstance(track, dict):
                processing_status = track.get("processing_status", "unknown")
                is_default = track.get("is_default", False)
                language_code = track["language"].code
            else:
                processing_status = track.processing_status
                is_default = track.is_default
                language_code = track.language.code

            status_icon = {
                "pending": "⏳",
                "uploading": "📤",
                "processing": "⚙️",
                "ready": "✅",
                "error": "❌",
                "failed": "❌",
                "deleted": "🗑️",
            }.get(processing_status, "❓")

            default_badge = " <strong>[DEFAULT]</strong>" if is_default else ""

            summary_parts.append(
                f"{status_icon} {language_code.upper()}: {processing_status}{default_badge}"
            )

        return format_html(
            '<div style="line-height: 1.4;">{}</div>'
            '<small style="color: #6c757d;">Available languages: {}</small>',
            "<br>".join(summary_parts),
            ", ".join(obj.available_languages) if obj.available_languages else "None",
        )

    @admin.display(description="Upload Actions")
    def upload_action_buttons(self, obj):
        """Add action buttons and video picker for individual episodes"""
        if not obj.pk:  # New episode, not saved yet
            return "Save episode first to generate upload URL"

        buttons = []

        # Episode status information for debugging
        status_style = (
            "background-color: #e3f2fd; padding: 10px; margin-bottom: 10px; "
            "border-radius: 4px; font-family: monospace; font-size: 12px;"
        )
        status_info = f"""
        <div style="{status_style}">
            <strong>Episode Status:</strong><br>
            Episode ID: {obj.pk}<br>
            Cloudflare Video ID: {obj.cloudflare_video_id or "None"}<br>
            Cloudflare Status: {obj.cloudflare_processing_status}<br>
            Bunny Video ID: {obj.bunny_video_id or "None"}<br>
            Bunny Status: {obj.bunny_processing_status}<br>
        </div>
        """
        buttons.append(status_info)

        btn_style = (
            "margin-right: 10px; padding: 8px 12px; "
            "text-decoration: none; border-radius: 4px;"
        )
        if not obj.cloudflare_video_id:
            # Generate upload URL button
            style = f"background-color: #417690; color: white; {btn_style}"
            buttons.append(
                f'<a href="/admin/contents/episode/{obj.pk}/generate-upload/" '
                f'class="button" style="{style}">🔗 Generate Upload URL</a>'
            )
        else:
            # Refresh status button
            style = f"background-color: #28a745; color: white; {btn_style}"
            buttons.append(
                f'<a href="/admin/contents/episode/{obj.pk}/refresh-status/" '
                f'class="button" style="{style}">🔄 Refresh Status</a>'
            )

            if (
                obj.cloudflare_processing_status == "ready"
                or obj.bunny_processing_status == "ready"
            ):
                # Test streaming button
                style = f"background-color: #ffc107; color: black; {btn_style}"
                buttons.append(
                    f'<a href="/admin/contents/episode/{obj.pk}/test-stream/" '
                    f'class="button" style="{style}">🎬 Test Stream</a>'
                )

        # Video upload note
        if not obj.cloudflare_video_id and not obj.bunny_video_id:
            div_style = (
                "margin-top: 15px; padding: 20px; border: 2px solid #417690; "
                "border-radius: 8px; background-color: #f0f8ff;"
            )
            buttons.append(
                f'<div style="{div_style}">'
                '<h3 style="margin-top: 0; color: #417690;">📹 Video Upload</h3>'
                '<p style="margin: 10px 0; color: #666;">'
                'Use the <a href="/dashboard/" style="color: #417690; '
                'font-weight: bold;">Admin Dashboard</a> to upload videos for this episode.'
                "</p>"
                "</div>"
            )

        return format_html("".join(buttons))

    def get_urls(self):
        """Add custom URLs for individual episode actions"""
        urls = super().get_urls()
        custom_urls = [
            path(
                "get-next-episode-number/",
                self.admin_site.admin_view(self.get_next_episode_number),
                name="contents_episode_get_next_number",
            ),
            path(
                "<int:episode_id>/generate-upload/",
                self.admin_site.admin_view(self.generate_upload_for_episode),
                name="contents_episode_generate_upload",
            ),
            path(
                "<int:episode_id>/refresh-status/",
                self.admin_site.admin_view(self.refresh_status_for_episode),
                name="contents_episode_refresh_status",
            ),
            path(
                "<int:episode_id>/test-stream/",
                self.admin_site.admin_view(self.test_stream_for_episode),
                name="contents_episode_test_stream",
            ),
        ]
        return custom_urls + urls

    def get_next_episode_number(self, request):
        """AJAX endpoint to get the next episode number for a given season"""
        season_id = request.GET.get("season_id")

        if not season_id:
            return JsonResponse({"error": "season_id is required"}, status=400)

        try:
            season = Season.objects.get(id=season_id)

            # Get the last episode number in this season
            last_episode = (
                Episode.objects.filter(season=season)
                .order_by("-episode_number")
                .first()
            )

            next_episode_number = last_episode.episode_number + 1 if last_episode else 1

            return JsonResponse(
                {
                    "next_episode_number": next_episode_number,
                    "season_title": season.title,
                    "season_number": season.number,
                }
            )

        except Season.DoesNotExist:
            return JsonResponse({"error": "Season not found"}, status=404)
        except Exception as e:
            return JsonResponse({"error": str(e)}, status=500)

    def generate_upload_for_episode(self, request, episode_id):
        """Generate upload URL for a single episode"""
        episode = get_object_or_404(Episode, pk=episode_id)

        if episode.cloudflare_video_id:
            messages.error(
                request, f"Episode '{episode.title}' already has a Cloudflare video ID"
            )
        else:
            try:
                episode.generate_upload_url()
                messages.success(
                    request,
                    f"Generated upload URL for '{episode.title}'. "
                    f"Video ID: {episode.cloudflare_video_id}",
                )
            except Exception as e:
                messages.error(request, f"Failed to generate upload URL: {str(e)}")

        return HttpResponseRedirect(f"/admin/contents/episode/{episode_id}/change/")

    def refresh_status_for_episode(self, request, episode_id):
        """Refresh status for a single episode"""
        episode = get_object_or_404(Episode, pk=episode_id)

        if not episode.cloudflare_video_id:
            messages.error(
                request, f"Episode '{episode.title}' has no Cloudflare video ID"
            )
        else:
            try:
                old_status = episode.processing_status
                if episode.refresh_cloudflare_status():
                    messages.success(
                        request,
                        f"Updated '{episode.title}': {old_status} → {episode.processing_status}",
                    )
                else:
                    messages.info(
                        request,
                        f"No status change for '{episode.title}': {episode.processing_status}",
                    )
            except Exception as e:
                messages.error(request, f"Failed to refresh status: {str(e)}")

        return HttpResponseRedirect(f"/admin/contents/episode/{episode_id}/change/")

    def test_stream_for_episode(self, request, episode_id):
        """Test streaming for a single episode"""
        episode = get_object_or_404(Episode, pk=episode_id)

        if not episode.is_streamable:
            messages.error(
                request, f"Episode '{episode.title}' is not ready for streaming"
            )
        else:
            try:
                from .cloudflare_utils import get_stream_urls

                stream_urls = get_stream_urls(episode)
                if stream_urls and stream_urls.get("thumbnail"):
                    messages.success(
                        request, f"Episode '{episode.title}' is ready for streaming!"
                    )
                else:
                    messages.warning(
                        request, f"Episode '{episode.title}' may have streaming issues"
                    )
            except Exception as e:
                messages.error(request, f"Failed to test streaming: {str(e)}")

        return HttpResponseRedirect(f"/admin/contents/episode/{episode_id}/change/")

    def generate_upload_urls(self, request, queryset):
        """Generate Cloudflare upload URLs for selected episodes"""
        generated_count = 0

        for episode in queryset:
            # Skip episodes that already have video IDs
            if episode.cloudflare_video_id:
                messages.info(
                    request,
                    f"Episode '{episode.title}' already has a Cloudflare video ID",
                )
                continue

            try:
                # Use the episode's generate_upload_url method
                episode.generate_upload_url()
                generated_count += 1

                messages.success(
                    request,
                    f"Generated upload URL for '{episode.title}'. "
                    f"Video ID: {episode.cloudflare_video_id}",
                )

            except Exception as e:
                logging.error(
                    f"Failed to generate upload URL for episode {episode.id}: {e}"
                )
                messages.error(
                    request,
                    f"Failed to generate upload URL for '{episode.title}': {str(e)}",
                )

        if generated_count > 0:
            messages.success(
                request,
                f"Successfully generated upload URLs for {generated_count} episodes. "
                f"Check the 'Video Upload URL' field for upload links.",
            )

    generate_upload_urls.short_description = "Generate Cloudflare Upload URLs"

    def refresh_cloudflare_status(self, request, queryset):
        """Refresh processing status from Cloudflare for selected episodes"""
        updated_count = 0

        for episode in queryset:
            if episode.cloudflare_video_id:
                if update_episode_from_cloudflare(episode):
                    updated_count += 1

        if updated_count > 0:
            messages.success(
                request, f"Updated status for {updated_count} episodes from Cloudflare."
            )
        else:
            messages.info(request, "No status updates were needed.")

    refresh_cloudflare_status.short_description = "Refresh Status from Cloudflare"

    def test_stream_access(self, request, queryset):
        """Test streaming access for selected episodes"""
        from .cloudflare_utils import get_stream_urls

        tested_count = 0
        ready_count = 0

        for episode in queryset:
            if episode.is_streamable:
                stream_urls = get_stream_urls(episode)
                if stream_urls and stream_urls.get("thumbnail"):
                    ready_count += 1
                tested_count += 1

        messages.info(
            request,
            f"Tested {tested_count} episodes. {ready_count} are ready for streaming.",
        )

    test_stream_access.short_description = "Test Streaming Access"


class EpisodeMetadataAdmin(admin.ModelAdmin):
    list_display = ("episode", "duration_seconds", "updated_at")
    readonly_fields = ("created_at", "updated_at")


class GenreAdmin(RestrictedHistoryAdmin, TranslationAdmin):
    list_display = ("name", "is_active", "display_order")
    list_filter = ("is_active",)
    search_fields = ("name",)
    history_list_display = ["name", "is_active", "display_order"]

    class Media:
        js = (
            "http://ajax.googleapis.com/ajax/libs/jquery/1.9.1/jquery.min.js",
            "http://ajax.googleapis.com/ajax/libs/jqueryui/1.10.2/jquery-ui.min.js",
            "modeltranslation/js/tabbed_translation_fields.js",
        )
        css = {
            "screen": ("modeltranslation/css/tabbed_translation_fields.css",),
        }


from .models import VideoStreamingSettings  # noqa: E402


@admin.register(VideoStreamingSettings)
class VideoStreamingSettingsAdmin(RestrictedHistoryAdmin):
    """Admin for global video streaming settings"""

    history_list_display = ["default_provider"]
    list_display = ("__str__", "default_provider", "updated_at", "updated_by")
    readonly_fields = ("updated_at", "updated_by")

    def has_add_permission(self, request):
        """Only allow one instance"""
        return not VideoStreamingSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        """Prevent deletion"""
        return False

    def save_model(self, request, obj, form, change):
        """Track who updated the settings"""
        obj.updated_by = request.user
        super().save_model(request, obj, form, change)


class EpisodeInline(admin.TabularInline):
    model = Episode
    fields = ("title", "is_active")  # no episode_number field
    extra = 0
    readonly_fields = ("created_at",)
    show_change_link = True


class SeasonAdmin(RestrictedHistoryAdmin):
    history_list_display = ["show", "number", "title", "is_active"]
    inlines = [EpisodeInline]

    def save_formset(self, request, form, formset, change):
        instances = formset.save(commit=False)
        for obj in instances:
            # automatically set the show and season from the parent Season
            obj.show = form.instance.show
            obj.season = form.instance

            # automatically assign episode_number based on the season
            # get max episode_number for this season
            last_episode = (
                Episode.objects.filter(season=form.instance)
                .order_by("-episode_number")
                .first()
            )
            obj.episode_number = last_episode.episode_number + 1 if last_episode else 1

            obj.save()
        formset.save_m2m()


class TrailerAdmin(RestrictedHistoryAdmin, TranslationAdmin):
    """Admin interface for Trailer model with dual CDN support"""

    history_list_display = ["show", "order", "preferred_provider", "is_active"]
    list_display = (
        "show",
        "order",
        "preferred_provider",
        "active_provider_display",
        "is_active",
        "is_streamable",
    )
    list_filter = (
        "show",
        "is_active",
        "preferred_provider",
        "cloudflare_processing_status",
        "bunny_processing_status",
        "metadata_synced",
    )
    search_fields = ("show__title",)
    readonly_fields = ("created_at", "metadata_synced")
    list_editable = ("order", "is_active")
    ordering = ("show", "order")

    class Media:
        js = (
            "http://ajax.googleapis.com/ajax/libs/jquery/1.9.1/jquery.min.js",
            "http://ajax.googleapis.com/ajax/libs/jqueryui/1.10.2/jquery-ui.min.js",
            "modeltranslation/js/tabbed_translation_fields.js",
        )
        css = {
            "screen": ("modeltranslation/css/tabbed_translation_fields.css",),
        }

    fieldsets = (
        (
            "Trailer Information",
            {
                "fields": ("show", "order", "is_active"),
                "description": "Basic trailer information and display order",
            },
        ),
        (
            "Video Management",
            {
                "fields": (
                    "preferred_provider",
                    "cloudflare_video_id",
                    "bunny_video_id",
                    "cloudflare_processing_status",
                    "bunny_processing_status",
                    "video_duration",
                ),
                "description": "Dual CDN provider video management",
            },
        ),
        (
            "Metadata",
            {
                "fields": ("metadata_synced", "created_at"),
                "classes": ("collapse",),
                "description": "System metadata and sync status",
            },
        ),
    )

    actions = [
        "refresh_status",
        "sync_metadata",
        "activate_trailers",
        "deactivate_trailers",
    ]

    @admin.display(description="Active Provider")
    def active_provider_display(self, obj):
        """Display which provider is currently active"""
        provider = obj.primary_provider
        if provider == "cloudflare":
            return format_html('<span style="color: #1e88e5;">☁️ Cloudflare</span>')
        elif provider == "bunny":
            return format_html('<span style="color: #ff6f00;">🐰 Bunny</span>')
        return "None"

    @admin.action(description="Refresh video status from providers")
    def refresh_status(self, request, queryset):
        """Refresh processing status from CDN providers"""
        updated_count = 0
        for trailer in queryset:
            try:
                if trailer.primary_provider == "cloudflare":
                    trailer.refresh_language_status("en", "cloudflare")
                elif trailer.primary_provider == "bunny":
                    trailer.refresh_language_status("en", "bunny")
                updated_count += 1
            except Exception as e:
                logging.error(f"Error refreshing trailer {trailer.id}: {e}")

        self.message_user(
            request,
            f"Refreshed status for {updated_count} trailer(s)",
            messages.SUCCESS,
        )

    @admin.action(description="Sync metadata from CDN")
    def sync_metadata(self, request, queryset):
        """Sync video metadata (duration, etc.) from CDN"""
        synced_count = 0
        for trailer in queryset:
            try:
                trailer.sync_metadata()
                synced_count += 1
            except Exception as e:
                logging.error(f"Error syncing metadata for trailer {trailer.id}: {e}")

        self.message_user(
            request, f"Synced metadata for {synced_count} trailer(s)", messages.SUCCESS
        )

    @admin.action(description="Activate selected trailers")
    def activate_trailers(self, request, queryset):
        """Activate selected trailers"""
        count = queryset.update(is_active=True)
        self.message_user(request, f"Activated {count} trailer(s)", messages.SUCCESS)

    @admin.action(description="Deactivate selected trailers")
    def deactivate_trailers(self, request, queryset):
        """Deactivate selected trailers"""
        count = queryset.update(is_active=False)
        self.message_user(request, f"Deactivated {count} trailer(s)", messages.SUCCESS)


@admin.register(Rating)
class RatingAdmin(RestrictedHistoryAdmin):
    list_display = (
        "user",
        "show",
        "rating",
        "comment",
        "popup_shown",
        "created_at",
        "updated_at",
    )
    list_filter = ("rating", "popup_shown", "created_at", "updated_at")
    search_fields = ("user__email", "show__title", "comment")
    ordering = ("-updated_at",)
    actions = ["reset_popup_shown"]

    @admin.action(description="Reset popup_shown to False (re-trigger rating popup)")
    def reset_popup_shown(self, request, queryset):
        updated = queryset.update(popup_shown=False)
        self.message_user(
            request, f"{updated} rating(s) reset — popup will show again."
        )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(TrailerLike)
class TrailerLikeAdmin(admin.ModelAdmin):
    list_display = ("user", "trailer", "created_at")
    list_filter = ("created_at",)
    search_fields = ("user__username", "user__email", "trailer__title")
    readonly_fields = ("created_at",)
    ordering = ("-created_at",)

    def has_add_permission(self, request):
        return False


class EpisodeSubtitleAdmin(admin.ModelAdmin):
    list_display = (
        "episode",
        "audio_language",
        "subtitle_language_code",
        "subtitle_label",
        "cloudflare_uploaded",
        "bunny_uploaded",
        "is_active",
        "updated_at",
    )
    list_filter = (
        "cloudflare_uploaded",
        "bunny_uploaded",
        "is_active",
        "subtitle_language_code",
    )
    search_fields = ("episode__title", "subtitle_label", "subtitle_language_code")
    readonly_fields = ("created_at", "updated_at", "provider_sync_status")
    raw_id_fields = ("episode", "audio_language")


admin.site.register(Genre, GenreAdmin)
admin.site.register(Show, ShowAdmin)
admin.site.register(Episode, EpisodeAdmin)
admin.site.register(EpisodeMetadata, EpisodeMetadataAdmin)
admin.site.register(EpisodeSubtitle, EpisodeSubtitleAdmin)
admin.site.register(Season, SeasonAdmin)
admin.site.register(Trailer, TrailerAdmin)
