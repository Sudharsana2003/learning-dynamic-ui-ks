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

from modeltranslation.translator import TranslationOptions, translator

from .models import Episode, Genre, Show, Trailer


class GenreTranslationOptions(TranslationOptions):
    """
    Translation options for Genre model.

    Translates:
    - name: Genre name in multiple languages (e.g., "Action" → "액션" in Korean)
    """

    fields = ("name",)
    empty_values = {"name": ""}


class ShowTranslationOptions(TranslationOptions):
    """
    Translation options for Show model.

    Translates:
    - title: Show title in multiple languages
    - description: Show description in multiple languages

    Note: title uses NULL for empty translations (not empty string) because
    the field has unique=True and empty strings would conflict.

    Example:
    Show.title_en = "The Great Adventure"
    Show.title_ta = "பெரிய சாகசம்"
    Show.description_en = "An exciting adventure series"
    Show.description_ta = "ஒரு சுவாரசியமான சாகச தொடர்"
    """

    fields = ("title", "description")
    empty_values = {
        "description": ""
    }  # title uses NULL to avoid unique constraint conflicts


class EpisodeTranslationOptions(TranslationOptions):
    """
    Translation options for Episode model.

    Translates:
    - title: Episode title in multiple languages
    - cloudflare_video_id: Cloudflare video ID for each language version
    - bunny_video_id: Bunny CDN video ID for each language version
    - cloudflare_processing_status: Processing status for Cloudflare per language
    - bunny_processing_status: Processing status for Bunny CDN per language
    - is_default_lang: Default language flag per language

    This replaces the EpisodeLanguageVersion model, storing language-specific
    video data directly on the Episode model using django-modeltranslation.

    Example:
    Episode.title_en = "Pilot"
    Episode.title_ta = "முதல் எபிசோட்"
    Episode.cloudflare_video_id_ta = "abc123"
    Episode.cloudflare_processing_status_ta = "ready"
    Episode.is_default_lang_en = True
    """

    fields = (
        "title",
        "cloudflare_video_id",
        "bunny_video_id",
        "cloudflare_processing_status",
        "bunny_processing_status",
        "is_default_lang",
    )
    empty_values = {
        "title": "",
        "cloudflare_video_id": "",
        "bunny_video_id": "",
        "cloudflare_processing_status": "",
        "bunny_processing_status": "",
    }


class TrailerTranslationOptions(TranslationOptions):
    """
    Translation options for Trailer model.

    Translates:
    - title: Trailer title in multiple languages
    - cloudflare_video_id: Cloudflare video ID for each language version
    - bunny_video_id: Bunny CDN video ID for each language version
    - cloudflare_processing_status: Processing status for Cloudflare per language
    - bunny_processing_status: Processing status for Bunny CDN per language

    Example:
    Trailer.title_en = "Official Trailer"
    Trailer.title_ta = "அதிகாரப்பூர்வ டிரெயிலர்"
    Trailer.cloudflare_video_id_ta = "xyz789"
    Trailer.cloudflare_processing_status_ta = "ready"
    """

    fields = (
        "title",
        "cloudflare_video_id",
        "bunny_video_id",
        "cloudflare_processing_status",
        "bunny_processing_status",
    )
    empty_values = {
        "title": "",
        "cloudflare_video_id": "",
        "bunny_video_id": "",
        "cloudflare_processing_status": "",
        "bunny_processing_status": "",
    }


# Register models with modeltranslation
translator.register(Genre, GenreTranslationOptions)
translator.register(Show, ShowTranslationOptions)
translator.register(Episode, EpisodeTranslationOptions)
translator.register(Trailer, TrailerTranslationOptions)
