from django.contrib import admin

from .models import Language


@admin.register(Language)
class LanguageAdmin(admin.ModelAdmin):
    """Admin interface for Language management"""

    list_display = ["code", "name"]
    search_fields = ["code", "name"]
    ordering = ["code"]
