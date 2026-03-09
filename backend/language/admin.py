from django.contrib import admin

from core.history_admin import RestrictedHistoryAdmin

from .models import Language


@admin.register(Language)
class LanguageAdmin(RestrictedHistoryAdmin):
    """Admin interface for Language management"""

    history_list_display = ["code", "name", "is_active", "is_audio_supported"]
    list_display = ["code", "name"]
    search_fields = ["code", "name"]
    ordering = ["code"]
