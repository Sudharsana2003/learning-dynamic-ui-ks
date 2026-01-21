"""
Translation API URL configuration.
"""

from django.urls import path

from .views import TranslationAPIView, TranslationMetadataView

app_name = "translations"

urlpatterns = [
    # List all available languages with metadata
    path("", TranslationMetadataView.as_view(), name="translation-list"),
    # Get specific translation file with caching
    path(
        "<str:language_code>.json",
        TranslationAPIView.as_view(),
        name="translation-detail",
    ),
]
