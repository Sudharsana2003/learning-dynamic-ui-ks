"""
Translation utilities for handling multi-language content in API responses.

This module provides utilities to:
1. Extract language preference from the authenticated user's profile
2. Activate Django translation for the request language
3. Provide fallback mechanisms for unsupported languages

Usage:
    from utils.translation_utils import get_request_language, activate_request_language
    
    # In API views
    language = get_request_language(request)
    activate_request_language(language)
"""

from django.utils import translation
from django.conf import settings


def get_request_language(request):
    """
    Resolve the active language with priority:
    1. User's app_language preference from database
    2. Accept-Language header from request
    3. Fallback to default language

    Args:
        request: Django HttpRequest object

    Returns:
        str: Language code (e.g., 'en', 'ta', 'te', 'kn', 'ml')
    """
    fallback_language = getattr(settings, 'LANGUAGE_CODE', 'en')
    supported_languages = getattr(settings, 'LANGUAGES', [('en', 'English')])
    supported_codes = {code for code, _ in supported_languages}

    # Priority 1: User's app_language from database
    if hasattr(request, 'user') and request.user.is_authenticated:
        try:
            app_language = getattr(request.user, 'app_language', None)
            if app_language and app_language.code in supported_codes:
                return app_language.code
        except Exception:
            pass

    # Priority 2: Accept-Language header (for immediate language changes before DB sync)
    accept_language = request.META.get('HTTP_ACCEPT_LANGUAGE', '')
    if accept_language:
        # Parse Accept-Language header (e.g., 'ta', 'ta-IN', 'ta,en;q=0.9')
        lang_code = accept_language.split(',')[0].split('-')[0].strip().lower()
        if lang_code in supported_codes:
            return lang_code

    return fallback_language


def activate_request_language(language_code):
    """
    Activate Django translation for the specified language.
    
    This ensures that model fields with translation return values
    in the activated language (e.g., title_ta, name_kn).
    
    Args:
        language_code (str): Language code to activate
    """
    try:
        translation.activate(language_code)
    except Exception:
        # Fallback to default language if activation fails
        translation.activate(getattr(settings, 'LANGUAGE_CODE', 'en'))


class TranslationMixin:
    """
    Mixin for API views to automatically handle language activation.
    
    Usage:
        class MyAPIView(TranslationMixin, APIView):
            def get(self, request):
                # Language is automatically activated based on request
                return Response(data)
    """
    
    def dispatch(self, request, *args, **kwargs):
        # Activate language before processing the request
        language = get_request_language(request)
        activate_request_language(language)
        return super().dispatch(request, *args, **kwargs)


def get_translated_field_value(obj, field_name, language_code=None):
    """
    Get translated value for a model field.
    
    Args:
        obj: Model instance with translated fields
        field_name (str): Base field name (e.g., 'title', 'name')
        language_code (str, optional): Language code. Uses current active language if None.
        
    Returns:
        str: Translated field value with fallback to default language
    """
    if language_code is None:
        language_code = translation.get_language() or 'en'
    
    # Try to get translated field (e.g., title_ta, name_kn)
    translated_field = f"{field_name}_{language_code}"
    translated_value = getattr(obj, translated_field, None)
    
    # Return translated value if it exists and is not empty
    if translated_value:
        return translated_value
    
    # Fallback to default language field
    default_value = getattr(obj, field_name, '')
    return default_value