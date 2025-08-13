from django.contrib import admin
from .models import UserEpisodeUnlock, Reservation


@admin.register(UserEpisodeUnlock)
class UserEpisodeUnlockAdmin(admin.ModelAdmin):
    list_display = [
        'user', 'episode', 'coins_spent', 'unlock_method', 'unlocked_at'
    ]
    list_filter = ['unlock_method', 'unlocked_at', 'coins_spent']
    search_fields = [
        'user__username', 'episode__title', 'episode__show__title'
    ]
    readonly_fields = ['unlocked_at']

    fieldsets = (
        (None, {
            'fields': ('user', 'episode', 'coins_spent', 'unlock_method')
        }),
        ('Timestamps', {
            'fields': ('unlocked_at',),
            'classes': ('collapse',)
        }),
    )


@admin.register(Reservation)
class ReservationAdmin(admin.ModelAdmin):
    list_display = ['user', 'show', 'created_at']
    list_filter = ['created_at', 'show']
    search_fields = ['user__username', 'show__title']
    readonly_fields = ['created_at']

    fieldsets = (
        (None, {
            'fields': ('user', 'show')
        }),
        ('Timestamps', {
            'fields': ('created_at',),
            'classes': ('collapse',)
        }),
    )
    fieldsets = (
        (None, {
            'fields': ('user', 'show')
        }),
        ('Timestamps', {
            'fields': ('created_at',),
            'classes': ('collapse',)
        }),
    )
