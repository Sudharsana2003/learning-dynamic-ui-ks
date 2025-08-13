from django.contrib import admin
from .models import Genre, Show, Episode


class ShowAdmin(admin.ModelAdmin):
    list_display = ('title', 'genre', 'is_coming_soon', 'created_at')
    list_filter = ('genre', 'is_coming_soon')
    search_fields = ('title', 'description')


class EpisodeAdmin(admin.ModelAdmin):
    list_display = (
        'title', 'show', 'episode_number', 'coin_cost', 'is_active'
    )
    list_filter = ('show', 'genre', 'is_active')
    search_fields = ('title', 'show__title')


admin.site.register(Genre)
admin.site.register(Show, ShowAdmin)
admin.site.register(Episode, EpisodeAdmin)
