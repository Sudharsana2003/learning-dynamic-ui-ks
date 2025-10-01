"""
Translation configuration for contents app models.

This file registers models with django-modeltranslation to enable
multi-language support for Show, Episode, and Genre models.

Translated fields:
- Genre: name
- Show: title, description
- Episode: title

Usage:
1. Run migrations: python manage.py makemigrations
2. Update translations: python manage.py update_translation_fields
3. Sync existing data: python manage.py sync_translation_fields --noinput
"""

from modeltranslation.translator import translator, TranslationOptions
from .models import Genre, Show, Episode


class GenreTranslationOptions(TranslationOptions):
    """
    Translation options for Genre model.

    Translates:
    - name: Genre name in multiple languages (e.g., "Action" → "액션" in Korean)
    """
    fields = ('name',)


class ShowTranslationOptions(TranslationOptions):
    """
    Translation options for Show model.

    Translates:
    - title: Show title in multiple languages
    - description: Show description in multiple languages

    Example:
    Show.title_en = "The Great Adventure"
    Show.title_ta = "பெரிய சாகசம்"
    Show.description_en = "An exciting adventure series"
    Show.description_ta = "ஒரு சுவாரசியமான சாகச தொடர்"
    """
    fields = ('title', 'description')


class EpisodeTranslationOptions(TranslationOptions):
    """
    Translation options for Episode model.

    Translates:
    - title: Episode title in multiple languages

    Note: Episode descriptions can be added here if needed in the future.

    Example:
    Episode.title_en = "Pilot"
    Episode.title_ta = "முதல் எபிசோட்"
    """
    fields = ('title',)


# Register models with modeltranslation
translator.register(Genre, GenreTranslationOptions)
translator.register(Show, ShowTranslationOptions)
translator.register(Episode, EpisodeTranslationOptions)
