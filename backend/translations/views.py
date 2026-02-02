"""
Translation API views.

Serves translation files with HTTP caching headers (ETag, Last-Modified)
to minimize bandwidth usage and enable offline-first mobile experience.
"""

import hashlib
import json
import os
from datetime import datetime, timezone

from django.conf import settings
from django.http import Http404, HttpResponse, JsonResponse
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.cache import cache_control

# Supported languages - matches Language model and frontend
SUPPORTED_LANGUAGES = ["en", "ta", "te", "kn", "ml"]


@method_decorator(cache_control(no_cache=True, must_revalidate=True), name="get")
class TranslationAPIView(View):
    """
    Serves translation files with HTTP caching headers.

    Implements ETag-based conditional requests to save bandwidth:
    - Returns 304 Not Modified if client cache is valid
    - Returns 200 with full data if cache is stale or missing

    Usage:
        GET /api/translations/en.json

    Headers:
        If-None-Match: "etag-value" (optional, for cache validation)

    Returns:
        200: Full translation data with ETag and Last-Modified headers
        304: Not Modified (client should use cached data)
        404: Language not supported or file not found
    """

    def get(self, request, language_code):
        # Validate language code
        if language_code not in SUPPORTED_LANGUAGES:
            return JsonResponse(
                {
                    "error": f'Language "{language_code}" not supported',
                    "supported_languages": SUPPORTED_LANGUAGES,
                },
                status=404,
            )

        # Get translation file path
        file_path = os.path.join(
            settings.BASE_DIR, "translations", f"{language_code}.json"
        )

        if not os.path.exists(file_path):
            raise Http404(f"Translation file for {language_code} not found")

        # Get file stats for caching
        file_stats = os.stat(file_path)

        # Generate ETag from file content hash + modification time
        # This ensures cache is invalidated when file changes
        with open(file_path, "rb") as f:
            content_hash = hashlib.md5(f.read(), usedforsecurity=False).hexdigest()

        etag = f'"{content_hash}-{int(file_stats.st_mtime)}"'
        last_modified = datetime.fromtimestamp(file_stats.st_mtime, tz=timezone.utc)

        # Check if client has current version (conditional request)
        client_etag = request.META.get("HTTP_IF_NONE_MATCH")
        if client_etag == etag:
            # Client cache is valid - return 304 Not Modified
            # This saves bandwidth by not sending the data again
            response = HttpResponse(status=304)
            response["ETag"] = etag
            response["Last-Modified"] = last_modified.strftime(
                "%a, %d %b %Y %H:%M:%S GMT"
            )
            response["Cache-Control"] = "no-cache, must-revalidate"
            return response

        # Load and return translation data
        with open(file_path, "r", encoding="utf-8") as f:
            translation_data = json.load(f)

        response = JsonResponse(translation_data)
        response["ETag"] = etag
        response["Last-Modified"] = last_modified.strftime("%a, %d %b %Y %H:%M:%S GMT")
        response["Cache-Control"] = "no-cache, must-revalidate"

        return response


class TranslationMetadataView(View):
    """
    Returns list of available languages with metadata.

    Provides information about all available translation files including
    file size, last modification time, and supported languages.

    Usage:
        GET /api/translations/

    Returns:
        200: List of available languages with metadata
    """

    def get(self, request):
        languages = []

        for lang_code in SUPPORTED_LANGUAGES:
            file_path = os.path.join(
                settings.BASE_DIR, "translations", f"{lang_code}.json"
            )

            if os.path.exists(file_path):
                file_stats = os.stat(file_path)
                languages.append(
                    {
                        "code": lang_code,
                        "name": self.get_language_name(lang_code),
                        "native_name": self.get_native_name(lang_code),
                        "last_modified": datetime.fromtimestamp(
                            file_stats.st_mtime, tz=timezone.utc
                        ).isoformat(),
                        "size": file_stats.st_size,
                        "size_kb": round(file_stats.st_size / 1024, 2),
                    }
                )

        return JsonResponse(
            {
                "languages": languages,
                "total": len(languages),
                "default": "en",
                "supported_codes": SUPPORTED_LANGUAGES,
            }
        )

    def get_language_name(self, code):
        """Get English name for language code"""
        language_names = {
            "en": "English",
            "ta": "Tamil",
            "te": "Telugu",
            "kn": "Kannada",
            "ml": "Malayalam",
        }
        return language_names.get(code, code)

    def get_native_name(self, code):
        """Get native name for language code"""
        native_names = {
            "en": "English",
            "ta": "தமிழ்",
            "te": "తెలుగు",
            "kn": "ಕನ್ನಡ",
            "ml": "മലയാളം",
        }
        return native_names.get(code, code)
