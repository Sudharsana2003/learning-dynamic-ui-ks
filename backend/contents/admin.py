from django.contrib import admin
from .models import Genre, Show, Episode

class ShowAdmin(admin.ModelAdmin):
    list_display = ('title', 'genre')

class EpisodeAdmin(admin.ModelAdmin):
    list_display = ('title', 'show', 'episode_number')

admin.site.register(Genre)
admin.site.register(Show, ShowAdmin)
admin.site.register(Episode, EpisodeAdmin)
