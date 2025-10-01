from django.contrib import admin
from django.utils.html import format_html
from django.urls import reverse, path
from django.http import JsonResponse, HttpResponseRedirect
from django.contrib import messages
from django.shortcuts import get_object_or_404
import logging

# Import translation module first to register models
try:
    from . import translation  # noqa: F401
except ImportError:
    pass

from modeltranslation.admin import TranslationAdmin, TranslationTabularInline

from .models import Episode, EpisodeAudioTrack, EpisodeMetadata, Genre, Show
from .cloudflare_utils import CloudflareStreamClient, update_episode_from_cloudflare


class EpisodeAudioTrackInline(admin.TabularInline):
    """Inline admin for managing audio tracks directly from Episode admin"""
    model = EpisodeAudioTrack
    extra = 1
    fields = ('language', 'display_label', 'audio_file', 'file_info_display', 'is_default',
              'processing_status_display', 'cloudflare_track_id', 'is_active')
    readonly_fields = ('display_label', 'processing_status_display',
                       'cloudflare_track_id', 'file_info_display')

    def file_info_display(self, obj):
        """Display audio file information"""
        if not obj.pk or not obj.audio_file:
            return "-"

        try:
            # Check if file exists and is accessible
            if not obj.audio_file.name:
                return format_html('<span style="color: #6c757d;">No file uploaded</span>')

            file_name = str(obj.audio_file.name).split('/')[-1]

            # Try to get file size - handle Azure Blob Storage specially
            size_mb = None
            try:
                file_size = obj.audio_file.size
                # Convert file size to MB for display
                size_mb = float(str(file_size)) / (1024 * 1024)
            except Exception as e:
                # For Azure Blob Storage, try to get size from storage backend
                try:
                    if hasattr(obj.audio_file, 'storage') and hasattr(obj.audio_file.storage, 'size'):
                        file_size = obj.audio_file.storage.size(obj.audio_file.name)
                        # Convert Azure storage size to MB for display
                        size_mb = float(str(file_size)) / (1024 * 1024)
                except Exception:
                    pass

            # ALWAYS return a safe format - no matter what
            if size_mb is not None and size_mb > 0:
                # Triple-check the size value is a proper number
                try:
                    safe_size = float(size_mb)
                    # Format size value as string with 2 decimal places
                    size_str = f"{safe_size:.2f}"
                except (ValueError, TypeError):
                    size_str = "0.00"

                return format_html(
                    '<span title="{}"><strong>📁 {}</strong><br>📏 {} MB</span>',
                    str(obj.audio_file.name),
                    str(file_name),
                    size_str  # Pass the pre-formatted string
                )
            else:
                # Show file name with link if size unavailable but file exists
                file_url = "#"
                try:
                    if hasattr(obj.audio_file, 'url'):
                        file_url = str(obj.audio_file.url)
                except Exception:
                    pass

                return format_html(
                    '<span title="{}"><strong>📁 {}</strong><br><small style="color: #6c757d;"><a href="{}" target="_blank" style="color: #007cba;">View File</a></small></span>',
                    str(obj.audio_file.name),
                    str(file_name),
                    file_url
                )
        except Exception as e:
            # Log the actual error for debugging but still show file name if possible
            import logging
            logger = logging.getLogger(__name__)
            logger.warning(f"File info display error for audio track {obj.pk}: {e}")

            # Try to at least show the file name
            try:
                if obj.audio_file and obj.audio_file.name:
                    file_name = obj.audio_file.name.split('/')[-1]
                    return format_html(
                        '<strong>📁 {}</strong><br><small style="color: #f39c12;">⚠️ Info unavailable</small>',
                        file_name
                    )
            except Exception:
                pass

            return format_html('<span style="color: #dc3545;">❌ File Error</span>')

    file_info_display.short_description = "File Info"

    def processing_status_display(self, obj):
        """Display processing status with color coding"""
        if not obj.pk:
            return "-"

        status_colors = {
            'pending': '#ffc107',      # Yellow
            'uploading': '#17a2b8',    # Blue
            'processing': '#6f42c1',   # Purple
            'ready': '#28a745',        # Green
            'error': '#dc3545',        # Red
            'deleted': '#6c757d',      # Gray
        }

        color = status_colors.get(obj.processing_status, '#6c757d')
        ready_icon = "✅" if obj.is_ready else "⏳"

        return format_html(
            '<span style="color: {}; font-weight: bold;">{}</span> {} {}',
            color,
            obj.processing_status.title(),
            ready_icon,
            "Default" if obj.is_default else ""
        )

    processing_status_display.short_description = "Status"


class ShowAdmin(TranslationAdmin):
    list_display = ("title", "genre", "is_coming_soon", "created_at")
    list_filter = ("genre", "is_coming_soon")
    search_fields = ("title", "description")

    class Media:
        js = (
            'http://ajax.googleapis.com/ajax/libs/jquery/1.9.1/jquery.min.js',
            'http://ajax.googleapis.com/ajax/libs/jqueryui/1.10.2/jquery-ui.min.js',
            'modeltranslation/js/tabbed_translation_fields.js',
        )
        css = {
            'screen': ('modeltranslation/css/tabbed_translation_fields.css',),
        }


class EpisodeAdmin(TranslationAdmin):
    inlines = [EpisodeAudioTrackInline]
    list_display = (
        "title",
        "show",
        "episode_number",
        "processing_status",
        "cloudflare_video_status",
        "metadata_sync_status",
        "cache_status",
        "audio_tracks_summary",
        "coin_cost",
        "is_active"
    )
    list_filter = ("show", "is_active", "processing_status", "metadata_synced")
    search_fields = ("title", "show__title")
    readonly_fields = ("cloudflare_video_id", "video_upload_url",
                       "created_at", "upload_action_buttons", "audio_tracks_summary")

    class Media:
        js = (
            'http://ajax.googleapis.com/ajax/libs/jquery/1.9.1/jquery.min.js',
            'http://ajax.googleapis.com/ajax/libs/jqueryui/1.10.2/jquery-ui.min.js',
            'modeltranslation/js/tabbed_translation_fields.js',
        )
        css = {
            'screen': ('modeltranslation/css/tabbed_translation_fields.css',),
        }

    fieldsets = (
        ("Episode Information", {
            "fields": ("show", "title", "episode_number")
        }),
        ("Video Management", {
            "fields": (
                "cloudflare_video_id",
                "video_upload_url",
                "upload_action_buttons",
                "processing_status",
                "video_duration"
            )
        }),
        ("Audio Tracks Summary", {
            "fields": ("audio_tracks_summary",),
            "classes": ("collapse",)
        }),
        ("Access Control", {
            "fields": ("coin_cost", "unlock_time", "is_active")
        }),
        ("Metadata", {
            "fields": ("metadata_synced", "created_at", "total_views"),
            "classes": ("collapse",)
        })
    )

    actions = [
        "generate_upload_urls",
        "refresh_cloudflare_status",
        "test_stream_access",
        "invalidate_metadata",
        "sync_metadata_from_cloudflare",
        "force_metadata_sync",
        "clear_all_caches",
        "warm_metadata_cache"
    ]

    @admin.action(description="Invalidate metadata cache for selected episodes")
    def invalidate_metadata(self, request, queryset):
        for episode in queryset:
            episode.invalidate_metadata()
            self.message_user(
                request, f"Invalidated metadata cache for '{episode.title}'.")

    @admin.action(description="Sync metadata from Cloudflare for selected episodes")
    def sync_metadata_from_cloudflare(self, request, queryset):
        """Sync metadata for episodes that haven't been synced yet"""
        synced_count = 0
        failed_count = 0

        for episode in queryset:
            if not episode.cloudflare_video_id:
                messages.warning(
                    request,
                    f"Episode '{episode.title}' has no Cloudflare video ID"
                )
                continue

            try:
                if episode.sync_metadata_from_cloudflare():
                    synced_count += 1
                    messages.success(
                        request,
                        f"Synced metadata for '{episode.title}'"
                    )
                else:
                    failed_count += 1
                    messages.error(
                        request,
                        f"Failed to sync metadata for '{episode.title}'"
                    )
            except Exception as e:
                failed_count += 1
                messages.error(
                    request,
                    f"Error syncing '{episode.title}': {str(e)}"
                )

        if synced_count > 0:
            messages.success(
                request,
                f"Successfully synced metadata for {synced_count} episodes"
            )
        if failed_count > 0:
            messages.error(
                request,
                f"Failed to sync metadata for {failed_count} episodes"
            )

    @admin.action(description="Force metadata re-sync for selected episodes")
    def force_metadata_sync(self, request, queryset):
        """Force re-sync metadata even if already synced"""
        synced_count = 0
        failed_count = 0

        for episode in queryset:
            if not episode.cloudflare_video_id:
                messages.warning(
                    request,
                    f"Episode '{episode.title}' has no Cloudflare video ID"
                )
                continue

            try:
                # Force re-sync by invalidating first
                episode.invalidate_metadata()

                if episode.sync_metadata_from_cloudflare():
                    synced_count += 1
                    messages.success(
                        request,
                        f"Force-synced metadata for '{episode.title}'"
                    )
                else:
                    failed_count += 1
                    messages.error(
                        request,
                        f"Failed to force-sync metadata for '{episode.title}'"
                    )
            except Exception as e:
                failed_count += 1
                messages.error(
                    request,
                    f"Error force-syncing '{episode.title}': {str(e)}"
                )

        if synced_count > 0:
            messages.success(
                request,
                f"Successfully force-synced metadata for {synced_count} episodes"
            )
        if failed_count > 0:
            messages.error(
                request,
                f"Failed to force-sync metadata for {failed_count} episodes"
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
                    request,
                    f"Failed to clear cache for '{episode.title}': {str(e)}"
                )

        if cleared_count > 0:
            messages.success(
                request,
                f"Successfully cleared caches for {cleared_count} episodes"
            )

    @admin.action(description="Warm metadata cache for selected episodes")
    def warm_metadata_cache(self, request, queryset):
        """Pre-load metadata cache for selected episodes"""
        warmed_count = 0
        failed_count = 0

        for episode in queryset:
            if not episode.cloudflare_video_id:
                messages.warning(
                    request,
                    f"Episode '{episode.title}' has no Cloudflare video ID"
                )
                continue

            try:
                # Force metadata sync to warm cache
                if episode.sync_metadata_from_cloudflare():
                    # Also warm the metadata URLs cache
                    from contents.cloudflare_utils import get_stream_urls
                    get_stream_urls(episode)  # This will cache the URLs

                    warmed_count += 1
                    messages.success(
                        request,
                        f"Warmed cache for '{episode.title}'"
                    )
                else:
                    failed_count += 1
                    messages.error(
                        request,
                        f"Failed to warm cache for '{episode.title}'"
                    )
            except Exception as e:
                failed_count += 1
                messages.error(
                    request,
                    f"Error warming cache for '{episode.title}': {str(e)}"
                )

        if warmed_count > 0:
            messages.success(
                request,
                f"Successfully warmed caches for {warmed_count} episodes"
            )
        if failed_count > 0:
            messages.error(
                request,
                f"Failed to warm caches for {failed_count} episodes"
            )

    def cloudflare_video_status(self, obj):
        """Display Cloudflare video status with action buttons"""
        if not obj.cloudflare_video_id:
            return format_html(
                '<span style="color: red;">No Video ID</span>'
            )

        status_colors = {
            "pending": "orange",
            "uploading": "blue",
            "processing": "blue",
            "ready": "green",
            "failed": "red"
        }

        color = status_colors.get(obj.processing_status, "gray")

        return format_html(
            '<span style="color: {};">{}</span><br>'
            '<small>ID: {}</small>',
            color,
            obj.get_processing_status_display(),
            obj.cloudflare_video_id[:20] + "..." if len(
                obj.cloudflare_video_id) > 20 else obj.cloudflare_video_id
        )

    def metadata_sync_status(self, obj):
        """Display metadata sync status with visual indicators"""
        if not obj.cloudflare_video_id:
            return format_html(
                '<span style="color: #6c757d;">❌ No Video ID</span>'
            )

        if obj.metadata_synced:
            duration_text = f" ({obj.video_duration:.0f}s)" if obj.video_duration else ""
            return format_html(
                '<span style="color: green;">✅ Synced{}</span><br>'
                '<small style="color: #6c757d;">Ready for streaming</small>',
                duration_text
            )
        else:
            return format_html(
                '<span style="color: red;">❌ Not Synced</span><br>'
                '<small style="color: #d63384;">First stream will be slow</small>'
            )

    metadata_sync_status.short_description = "Metadata Sync"
    metadata_sync_status.admin_order_field = "metadata_synced"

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
                '<div style="color: {};">{}</div>'
                '<small>{}</small>',
                color,
                cache_summary,
                ' | '.join(status_parts)
            )
        except Exception:
            return format_html('<span style="color: red;">❌ Cache Error</span>')

    cache_status.short_description = "Cache Status"

    def audio_tracks_summary(self, obj):
        """Display summary of audio tracks with quick actions"""
        if not obj.pk:
            return "Save episode first to add audio tracks"

        tracks = obj.audio_tracks.filter(is_active=True)
        if not tracks.exists():
            return format_html(
                '<span style="color: #6c757d;">No audio tracks</span><br>'
                '<small>Use the Audio Tracks section below to add tracks</small>'
            )

        summary_parts = []
        for track in tracks:
            status_icon = {
                'pending': '⏳',
                'uploading': '📤',
                'processing': '⚙️',
                'ready': '✅',
                'error': '❌',
                'deleted': '🗑️',
            }.get(track.processing_status, '❓')

            default_badge = ' <strong>[DEFAULT]</strong>' if track.is_default else ''

            summary_parts.append(
                f'{status_icon} {track.language.code.upper()}: {track.processing_status}{default_badge}'
            )

        return format_html(
            '<div style="line-height: 1.4;">{}</div>'
            '<small style="color: #6c757d;">Available languages: {}</small>',
            '<br>'.join(summary_parts),
            ', '.join(obj.available_languages) if obj.available_languages else 'None'
        )

    audio_tracks_summary.short_description = "Audio Tracks"

    def upload_action_buttons(self, obj):
        """Add action buttons and video picker for individual episodes"""
        if not obj.pk:  # New episode, not saved yet
            return "Save episode first to generate upload URL"

        buttons = []

        # Episode status information for debugging
        status_info = f'''
        <div style="background-color: #e3f2fd; padding: 10px; margin-bottom: 10px; border-radius: 4px; font-family: monospace; font-size: 12px;">
            <strong>Episode Status:</strong><br>
            Episode ID: {obj.pk}<br>
            Cloudflare Video ID: {obj.cloudflare_video_id or "None"}<br>
            Upload URL: {"Yes" if obj.video_upload_url else "No"}<br>
            Status: {obj.processing_status}<br>
        </div>
        '''
        buttons.append(status_info)

        if not obj.cloudflare_video_id:
            # Generate upload URL button
            buttons.append(
                f'<a href="/admin/contents/episode/{obj.pk}/generate-upload/" '
                f'class="button" style="margin-right: 10px; background-color: #417690; color: white; padding: 8px 12px; text-decoration: none; border-radius: 4px;">'
                f'🔗 Generate Upload URL</a>'
            )
        else:
            # Refresh status button
            buttons.append(
                f'<a href="/admin/contents/episode/{obj.pk}/refresh-status/" '
                f'class="button" style="margin-right: 10px; background-color: #28a745; color: white; padding: 8px 12px; text-decoration: none; border-radius: 4px;">'
                f'🔄 Refresh Status</a>'
            )

            if obj.processing_status == "ready":
                # Test streaming button
                buttons.append(
                    f'<a href="/admin/contents/episode/{obj.pk}/test-stream/" '
                    f'class="button" style="background-color: #ffc107; color: black; padding: 8px 12px; text-decoration: none; border-radius: 4px;">'
                    f'🎬 Test Stream</a>'
                )

        # Video picker/uploader section - ALWAYS show if there's an upload URL
        if obj.video_upload_url:
            video_picker_html = f'''
            <div style="margin-top: 15px; padding: 20px; border: 2px solid #27ae60; border-radius: 8px; background-color: #f8fff8;">
                <h3 style="margin-top: 0; color: #27ae60; border-bottom: 2px solid #27ae60; padding-bottom: 10px;">📹 Video Upload Center</h3>
                
                <div style="background-color: #e8f5e8; padding: 15px; border-radius: 5px; margin-bottom: 15px;">
                    <p style="margin: 0;"><strong>📎 Direct Upload URL Ready:</strong></p>
                    <p style="margin: 5px 0 0 0; font-size: 12px; color: #666;">
                        <a href="{obj.video_upload_url}" target="_blank" style="color: #417690; word-break: break-all;">
                            {obj.video_upload_url[:50]}...
                        </a>
                    </p>
                    <p style="margin: 10px 0 0 0; font-size: 12px; color: #666;">
                        ✅ Optimized for large files (up to 5GB)<br>
                        ✅ Direct upload to Cloudflare (bypasses server)<br>
                        ✅ Progress tracking and error recovery
                    </p>
                </div>
                
                <div style="border: 2px dashed #27ae60; padding: 20px; border-radius: 8px; text-align: center; background-color: white;">
                    <div style="font-size: 48px; color: #27ae60; margin-bottom: 10px;">📁</div>
                    <label for="video-file-{obj.pk}" style="display: block; margin-bottom: 15px; font-weight: bold; font-size: 16px; color: #333;">
                        Choose Video File to Upload
                    </label>
                    <input type="file" id="video-file-{obj.pk}" accept="video/*" 
                           style="margin-bottom: 15px; padding: 10px; border: 2px solid #27ae60; border-radius: 5px; background-color: white; font-size: 14px;" 
                           onchange="validateVideoFile{obj.pk}(this)" />
                    <div id="file-info-{obj.pk}" style="margin-bottom: 15px; font-size: 14px; color: #666; display: none;"></div>
                    <br>
                    <button type="button" id="upload-btn-{obj.pk}" onclick="uploadVideo{obj.pk}()" 
                            style="background-color: #27ae60; color: white; padding: 15px 30px; border: none; border-radius: 8px; cursor: pointer; font-weight: bold; font-size: 16px; box-shadow: 0 2px 4px rgba(0,0,0,0.2);" 
                            disabled>
                        🚀 Start Upload
                    </button>
                </div>
                
                <div id="upload-progress-{obj.pk}" style="margin-top: 20px; display: none;">
                    <h4 style="color: #333; margin-bottom: 10px;">Upload Progress</h4>
                    <div style="background-color: #ecf0f1; border-radius: 10px; padding: 3px; box-shadow: inset 0 1px 3px rgba(0,0,0,0.2);">
                        <div id="progress-bar-{obj.pk}" style="background-color: #3498db; height: 25px; border-radius: 7px; width: 0%; transition: width 0.3s; text-align: center; line-height: 25px; color: white; font-weight: bold; font-size: 14px;"></div>
                    </div>
                    <p id="progress-text-{obj.pk}" style="margin: 10px 0 5px 0; font-size: 14px; font-weight: bold; color: #333;">Ready to upload...</p>
                </div>
                
                <script>
                // File validation function
                function validateVideoFile{obj.pk}(input) {{
                    const file = input.files[0];
                    const fileInfo = document.getElementById('file-info-{obj.pk}');
                    const uploadBtn = document.getElementById('upload-btn-{obj.pk}');
                    
                    if (!file) {{
                        fileInfo.style.display = 'none';
                        uploadBtn.disabled = true;
                        uploadBtn.style.backgroundColor = '#cccccc';
                        return;
                    }}
                    
                    // Check file type
                    if (!file.type.startsWith('video/')) {{
                        fileInfo.innerHTML = '<span style="color: #e74c3c;">❌ Please select a valid video file</span>';
                        fileInfo.style.display = 'block';
                        uploadBtn.disabled = true;
                        uploadBtn.style.backgroundColor = '#cccccc';
                        return;
                    }}
                    
                    // Check file size (warn if over 1GB, error if over 5GB)
                    const sizeMB = (file.size / 1024 / 1024).toFixed(1);
                    const sizeGB = (file.size / 1024 / 1024 / 1024).toFixed(2);
                    
                    let sizeWarning = '';
                    if (file.size > 5 * 1024 * 1024 * 1024) {{ // 5GB
                        fileInfo.innerHTML = '<span style="color: #e74c3c;">❌ File too large ({{sizeGB}}GB). Maximum size is 5GB.</span>';
                        fileInfo.style.display = 'block';
                        uploadBtn.disabled = true;
                        uploadBtn.style.backgroundColor = '#cccccc';
                        return;
                    }} else if (file.size > 1024 * 1024 * 1024) {{ // 1GB
                        sizeWarning = '<br><span style="color: #f39c12;">⚠️ Large file ({{sizeGB}}GB) - upload may take several minutes</span>';
                    }}
                    
                    fileInfo.innerHTML = `
                        <span style="color: #27ae60;">✅ {{file.name}}</span><br>
                        <span style="color: #666;">Size: {{sizeMB}}MB | Type: {{file.type}}</span>
                        ${{sizeWarning}}
                    `;
                    fileInfo.style.display = 'block';
                    uploadBtn.disabled = false;
                    uploadBtn.style.backgroundColor = '#27ae60';
                }}
                
                function uploadVideo{obj.pk}() {{
                    const fileInput = document.getElementById('video-file-{obj.pk}');
                    const file = fileInput.files[0];
                    
                    if (!file) {{
                        alert('Please select a video file first.');
                        return;
                    }}
                    
                    if (!file.type.startsWith('video/')) {{
                        alert('Please select a valid video file.');
                        return;
                    }}
                    
                    const progressDiv = document.getElementById('upload-progress-{obj.pk}');
                    const progressBar = document.getElementById('progress-bar-{obj.pk}');
                    const progressText = document.getElementById('progress-text-{obj.pk}');
                    const uploadBtn = document.getElementById('upload-btn-{obj.pk}');
                    
                    // Disable upload button during upload
                    uploadBtn.disabled = true;
                    uploadBtn.style.backgroundColor = '#cccccc';
                    uploadBtn.textContent = '⏳ Uploading...';
                    
                    progressDiv.style.display = 'block';
                    progressText.textContent = 'Starting upload...';
                    
                    const formData = new FormData();
                    formData.append('file', file);
                    
                    const xhr = new XMLHttpRequest();
                    
                    // Enhanced progress tracking
                    xhr.upload.addEventListener('progress', function(e) {{
                        if (e.lengthComputable) {{
                            const percentComplete = (e.loaded / e.total) * 100;
                            const loadedMB = (e.loaded / 1024 / 1024).toFixed(1);
                            const totalMB = (e.total / 1024 / 1024).toFixed(1);
                            const speedKBps = Math.round(e.loaded / ((Date.now() - startTime) / 1000) / 1024);
                            
                            progressBar.style.width = percentComplete + '%';
                            progressBar.textContent = Math.round(percentComplete) + '%';
                            progressText.textContent = `Uploading... ${{Math.round(percentComplete)}}% (${{loadedMB}}MB of ${{totalMB}}MB) - ${{speedKBps}} KB/s`;
                        }}
                    }});
                    
                    xhr.addEventListener('load', function() {{
                        if (xhr.status === 200 || xhr.status === 201) {{
                            progressBar.style.backgroundColor = '#27ae60';
                            progressBar.textContent = '✓ Upload Complete!';
                            progressText.textContent = 'Video uploaded successfully! Processing will begin shortly. The page will refresh...';
                            uploadBtn.textContent = '✅ Upload Complete';
                            setTimeout(() => {{
                                location.reload();
                            }}, 3000);
                        }} else {{
                            progressBar.style.backgroundColor = '#e74c3c';
                            progressBar.textContent = '✗ Upload Failed';
                            progressText.textContent = `Upload failed with status ${{xhr.status}}. Please try again.`;
                            uploadBtn.disabled = false;
                            uploadBtn.style.backgroundColor = '#27ae60';
                            uploadBtn.textContent = '🚀 Start Upload';
                        }}
                    }});
                    
                    xhr.addEventListener('error', function() {{
                        progressBar.style.backgroundColor = '#e74c3c';
                        progressBar.textContent = '✗ Network Error';
                        progressText.textContent = 'Upload failed due to network error. Please check your connection and try again.';
                        uploadBtn.disabled = false;
                        uploadBtn.style.backgroundColor = '#27ae60';
                        uploadBtn.textContent = '🚀 Start Upload';
                    }});
                    
                    xhr.addEventListener('timeout', function() {{
                        progressBar.style.backgroundColor = '#e74c3c';
                        progressBar.textContent = '✗ Timeout';
                        progressText.textContent = 'Upload timed out. Please try again or check your network connection.';
                        uploadBtn.disabled = false;
                        uploadBtn.style.backgroundColor = '#27ae60';
                        uploadBtn.textContent = '🚀 Start Upload';
                    }});
                    
                    // Set timeout for large files (30 minutes)
                    xhr.timeout = 30 * 60 * 1000;
                    
                    const startTime = Date.now();
                    xhr.open('POST', '{obj.video_upload_url}');
                    xhr.send(formData);
                }}
                </script>
            </div>
            '''
            buttons.append(video_picker_html)
        else:
            # No upload URL available
            if obj.cloudflare_video_id:
                buttons.append(
                    '<div style="margin-top: 15px; padding: 15px; background-color: #d4edda; border: 1px solid #c3e6cb; border-radius: 4px; color: #155724;">'
                    '<strong>✅ Video Uploaded:</strong> This episode already has a video uploaded to Cloudflare.'
                    '</div>'
                )
            else:
                buttons.append(
                    '<div style="margin-top: 15px; padding: 15px; background-color: #fff3cd; border: 1px solid #ffeaa7; border-radius: 4px; color: #856404;">'
                    '<strong>📝 Step 1:</strong> Click "Generate Upload URL" above to enable video upload.'
                    '</div>'
                )

        return format_html(''.join(buttons))

    upload_action_buttons.short_description = "Actions"

    def get_urls(self):
        """Add custom URLs for individual episode actions"""
        urls = super().get_urls()
        custom_urls = [
            path(
                '<int:episode_id>/generate-upload/',
                self.admin_site.admin_view(self.generate_upload_for_episode),
                name='contents_episode_generate_upload',
            ),
            path(
                '<int:episode_id>/refresh-status/',
                self.admin_site.admin_view(self.refresh_status_for_episode),
                name='contents_episode_refresh_status',
            ),
            path(
                '<int:episode_id>/test-stream/',
                self.admin_site.admin_view(self.test_stream_for_episode),
                name='contents_episode_test_stream',
            ),
        ]
        return custom_urls + urls

    def generate_upload_for_episode(self, request, episode_id):
        """Generate upload URL for a single episode"""
        episode = get_object_or_404(Episode, pk=episode_id)

        if episode.cloudflare_video_id:
            messages.error(
                request, f"Episode '{episode.title}' already has a Cloudflare video ID")
        else:
            try:
                result = episode.generate_upload_url()
                messages.success(
                    request,
                    f"Generated upload URL for '{episode.title}'. Video ID: {episode.cloudflare_video_id}"
                )
            except Exception as e:
                messages.error(request, f"Failed to generate upload URL: {str(e)}")

        return HttpResponseRedirect(f"/admin/contents/episode/{episode_id}/change/")

    def refresh_status_for_episode(self, request, episode_id):
        """Refresh status for a single episode"""
        episode = get_object_or_404(Episode, pk=episode_id)

        if not episode.cloudflare_video_id:
            messages.error(
                request, f"Episode '{episode.title}' has no Cloudflare video ID")
        else:
            try:
                old_status = episode.processing_status
                if episode.refresh_cloudflare_status():
                    messages.success(
                        request,
                        f"Updated '{episode.title}': {old_status} → {episode.processing_status}"
                    )
                else:
                    messages.info(
                        request, f"No status change for '{episode.title}': {episode.processing_status}")
            except Exception as e:
                messages.error(request, f"Failed to refresh status: {str(e)}")

        return HttpResponseRedirect(f"/admin/contents/episode/{episode_id}/change/")

    def test_stream_for_episode(self, request, episode_id):
        """Test streaming for a single episode"""
        episode = get_object_or_404(Episode, pk=episode_id)

        if not episode.is_streamable:
            messages.error(
                request, f"Episode '{episode.title}' is not ready for streaming")
        else:
            try:
                from .cloudflare_utils import get_stream_urls
                stream_urls = get_stream_urls(episode)
                if stream_urls and stream_urls.get("thumbnail"):
                    messages.success(
                        request, f"Episode '{episode.title}' is ready for streaming!")
                else:
                    messages.warning(
                        request, f"Episode '{episode.title}' may have streaming issues")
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
                    f"Episode '{episode.title}' already has a Cloudflare video ID"
                )
                continue

            try:
                # Use the episode's generate_upload_url method
                result = episode.generate_upload_url()
                generated_count += 1

                messages.success(
                    request,
                    f"Generated upload URL for '{episode.title}'. "
                    f"Video ID: {episode.cloudflare_video_id}"
                )

            except Exception as e:
                logging.error(
                    f"Failed to generate upload URL for episode {episode.id}: {e}")
                messages.error(
                    request,
                    f"Failed to generate upload URL for '{episode.title}': {str(e)}"
                )

        if generated_count > 0:
            messages.success(
                request,
                f"Successfully generated upload URLs for {generated_count} episodes. "
                f"Check the 'Video Upload URL' field for upload links."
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
                request,
                f"Updated status for {updated_count} episodes from Cloudflare."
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
            f"Tested {tested_count} episodes. {ready_count} are ready for streaming."
        )

    test_stream_access.short_description = "Test Streaming Access"


class EpisodeAudioTrackAdmin(admin.ModelAdmin):
    list_display = ("episode_link", "language_flag", "display_label",
                    "default_badge", "status_display", "cloudflare_actions", "is_active")
    list_filter = ("language", "is_default", "processing_status",
                   "is_active", "episode__show")
    search_fields = ("episode__title", "cloudflare_label", "episode__show__title")
    readonly_fields = ("display_label", "cloudflare_track_id", "processing_status",
                       "created_at", "updated_at", "status_display")
    actions = ['upload_to_cloudflare_action', 'delete_from_cloudflare_action',
               'set_as_default_action', 'refresh_status_action']

    fieldsets = (
        ("Episode & Language", {
            "fields": ("episode", "language", "display_label", "is_default", "is_active")
        }),
        ("Audio File", {
            "fields": ("audio_file",),
            "description": "Upload an audio file (MP3, WAV, M4A, etc.) that will be processed and uploaded to Cloudflare."
        }),
        ("Cloudflare Integration", {
            "fields": ("cloudflare_track_id", "processing_status", "status_display"),
            "classes": ("collapse",),
            "description": "Cloudflare integration details - automatically managed"
        }),
        ("Timestamps", {
            "fields": ("created_at", "updated_at"),
            "classes": ("collapse",)
        }),
    )

    def episode_link(self, obj):
        """Link to the episode admin page"""
        url = reverse("admin:contents_episode_change", args=[obj.episode.pk])
        return format_html(
            '<a href="{}">{}</a><br><small>{}</small>',
            url,
            obj.episode.title,
            obj.episode.show.title
        )
    episode_link.short_description = "Episode"

    def language_flag(self, obj):
        """Display language with flag emoji"""
        flag_map = {
            'en': '🇺🇸', 'es': '🇪🇸', 'fr': '🇫🇷', 'de': '🇩🇪', 'it': '🇮🇹',
            'pt': '🇵🇹', 'ru': '🇷🇺', 'zh': '🇨🇳', 'ja': '🇯🇵', 'ko': '🇰🇷',
            'ta': '🇮🇳', 'te': '🇮🇳', 'kn': '🇮🇳', 'ml': '🇮🇳', 'hi': '🇮🇳'
        }
        flag = flag_map.get(obj.language.code, '🏳️')
        return format_html(
            '{} <strong>{}</strong><br><small>{}</small>',
            flag,
            obj.language.code.upper(),
            obj.language.name
        )
    language_flag.short_description = "Language"

    def default_badge(self, obj):
        """Show default status with badge"""
        if obj.is_default:
            return format_html(
                '<span style="background-color: #28a745; color: white; padding: 2px 6px; border-radius: 3px; font-size: 11px; font-weight: bold;">DEFAULT</span>'
            )
        return "-"
    default_badge.short_description = "Default"

    def status_display(self, obj):
        """Enhanced status display with icons and colors"""
        status_config = {
            'pending': {'color': '#ffc107', 'icon': '⏳', 'text': 'Pending'},
            'uploading': {'color': '#17a2b8', 'icon': '📤', 'text': 'Uploading'},
            'processing': {'color': '#6f42c1', 'icon': '⚙️', 'text': 'Processing'},
            'ready': {'color': '#28a745', 'icon': '✅', 'text': 'Ready'},
            'error': {'color': '#dc3545', 'icon': '❌', 'text': 'Error'},
            'deleted': {'color': '#6c757d', 'icon': '🗑️', 'text': 'Deleted'},
        }

        config = status_config.get(obj.processing_status, {
            'color': '#6c757d', 'icon': '❓', 'text': obj.processing_status.title()
        })

        return format_html(
            '<span style="color: {}; font-weight: bold;">{} {}</span><br>'
            '<small>Ready: {}</small>',
            config['color'],
            config['icon'],
            config['text'],
            "Yes" if obj.is_ready else "No"
        )
    status_display.short_description = "Status"

    def cloudflare_actions(self, obj):
        """Quick action buttons for Cloudflare operations"""
        if not obj.pk:
            return "-"

        actions = []

        if obj.audio_file and not obj.cloudflare_track_id:
            actions.append(
                f'<a href="#" onclick="uploadTrack({obj.pk})" style="color: #007cba;">📤 Upload</a>'
            )

        if obj.cloudflare_track_id:
            actions.append(
                f'<a href="#" onclick="refreshTrack({obj.pk})" style="color: #28a745;">🔄 Refresh</a>'
            )
            actions.append(
                f'<a href="#" onclick="deleteTrack({obj.pk})" style="color: #dc3545;">🗑️ Delete</a>'
            )

        if not actions:
            return format_html('<small style="color: #6c757d;">No actions available</small>')

        return format_html(' | '.join(actions))

    cloudflare_actions.short_description = "Quick Actions"

    @admin.action(description='Upload selected audio tracks to Cloudflare')
    def upload_to_cloudflare_action(self, request, queryset):
        from django.db import transaction
        success_count = 0
        error_count = 0

        for track in queryset:
            try:
                if not track.audio_file:
                    self.message_user(
                        request, f"Track {track} has no audio file.", level='warning')
                    continue
                if not track.episode.cloudflare_video_id:
                    self.message_user(
                        request, f"Episode {track.episode} has no Cloudflare video ID.", level='warning')
                    continue

                track.upload_to_cloudflare()
                success_count += 1
            except Exception as e:
                error_count += 1
                self.message_user(
                    request, f"Failed to upload {track}: {e}", level='error')

        if success_count > 0:
            self.message_user(
                request, f"Successfully uploaded {success_count} audio track(s) to Cloudflare.")
        if error_count > 0:
            self.message_user(
                request, f"Failed to upload {error_count} audio track(s).", level='warning')

    @admin.action(description='Delete selected audio tracks from Cloudflare')
    def delete_from_cloudflare_action(self, request, queryset):
        success_count = 0
        error_count = 0

        for track in queryset:
            try:
                if not track.cloudflare_track_id:
                    self.message_user(
                        request, f"Track {track} has no Cloudflare ID.", level='warning')
                    continue

                track.delete_from_cloudflare()
                success_count += 1
            except Exception as e:
                error_count += 1
                self.message_user(
                    request, f"Failed to delete {track}: {e}", level='error')

        if success_count > 0:
            self.message_user(
                request, f"Successfully deleted {success_count} audio track(s) from Cloudflare.")
        if error_count > 0:
            self.message_user(
                request, f"Failed to delete {error_count} audio track(s).", level='warning')

    @admin.action(description='Set selected audio tracks as default')
    def set_as_default_action(self, request, queryset):
        from django.db import transaction

        with transaction.atomic():
            for track in queryset:
                # Clear all default flags for this episode
                track.episode.audio_tracks.update(is_default=False)
                # Set this track as default
                track.is_default = True
                track.save(update_fields=['is_default'])

                # Update in Cloudflare if track exists there
                if track.cloudflare_track_id:
                    try:
                        track.edit_cloudflare_track(default=True)
                        self.message_user(
                            request, f"Set {track} as default audio track (updated in Cloudflare).")
                    except Exception as e:
                        self.message_user(
                            request, f"Set {track} as default locally, but failed to update Cloudflare: {e}", level='warning')
                else:
                    self.message_user(
                        request, f"Set {track} as default audio track (local only).")

    @admin.action(description='Refresh status from Cloudflare')
    def refresh_status_action(self, request, queryset):
        import os
        from cloudflare import Cloudflare

        api_token = os.environ.get("CLOUDFLARE_API_TOKEN")
        account_id = os.environ.get("CLOUDFLARE_ACCOUNT_ID")
        if not api_token or not account_id:
            self.message_user(
                request, "Cloudflare API credentials are not set.", level='error')
            return

        client = Cloudflare(api_token=api_token)
        success_count = 0
        error_count = 0

        for track in queryset:
            try:
                if not track.cloudflare_track_id or not track.episode.cloudflare_video_id:
                    continue

                # Get audio tracks for the video
                audio_tracks = client.stream.audio_tracks.get(
                    identifier=track.episode.cloudflare_video_id,
                    account_id=account_id,
                )

                # Find our specific track
                for cf_track in audio_tracks.result:
                    if cf_track.uid == track.cloudflare_track_id:
                        old_status = track.processing_status
                        track.processing_status = cf_track.status
                        track.save(update_fields=['processing_status'])

                        if old_status != track.processing_status:
                            self.message_user(
                                request, f"Updated {track} status from {old_status} to {track.processing_status}")
                        success_count += 1
                        break

            except Exception as e:
                error_count += 1
                self.message_user(
                    request, f"Failed to refresh status for {track}: {e}", level='error')

        if success_count > 0:
            self.message_user(
                request, f"Successfully refreshed status for {success_count} audio track(s).")
        if error_count > 0:
            self.message_user(
                request, f"Failed to refresh status for {error_count} audio track(s).", level='warning')


class EpisodeMetadataAdmin(admin.ModelAdmin):
    list_display = ("episode", "duration_seconds", "updated_at")
    readonly_fields = ("created_at", "updated_at")


class GenreAdmin(TranslationAdmin):
    list_display = ('name', 'is_active', 'display_order')
    list_filter = ('is_active',)
    search_fields = ('name',)

    class Media:
        js = (
            'http://ajax.googleapis.com/ajax/libs/jquery/1.9.1/jquery.min.js',
            'http://ajax.googleapis.com/ajax/libs/jqueryui/1.10.2/jquery-ui.min.js',
            'modeltranslation/js/tabbed_translation_fields.js',
        )
        css = {
            'screen': ('modeltranslation/css/tabbed_translation_fields.css',),
        }


admin.site.register(Genre, GenreAdmin)
admin.site.register(Show, ShowAdmin)
admin.site.register(Episode, EpisodeAdmin)
admin.site.register(EpisodeAudioTrack, EpisodeAudioTrackAdmin)
admin.site.register(EpisodeMetadata, EpisodeMetadataAdmin)
