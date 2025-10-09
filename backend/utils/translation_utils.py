"""
Translation utilities for handling multi-language content in API responses.

This module provides utilities to:
1. Extract language preference from request headers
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
    Extract language preference from request headers or user preferences.
    
    Priority order:
    1. Accept-Language header (from mobile app device settings)
    2. User's profile language preference (if authenticated)
    3. Default language from settings
    
    Args:
        request: Django HttpRequest object
        
    Returns:
        str: Language code (e.g., 'en', 'ta', 'te', 'kn', 'ml')
    """
    # Get language from Accept-Language header (set by mobile app based on device language)
    accept_language = request.META.get('HTTP_ACCEPT_LANGUAGE', '').lower()
    
    # Supported languages from django-modeltranslation
    supported_languages = getattr(settings, 'LANGUAGES', [('en', 'English')])
    supported_codes = [code for code, _ in supported_languages]
    
    # Check if the requested language is supported
    if accept_language in supported_codes:
        return accept_language
    
    # Fallback: Check user's audio language preference if authenticated
    if hasattr(request, 'user') and request.user.is_authenticated:
        try:
            user_language = getattr(request.user, 'audio_language', None)
            if user_language and user_language.code in supported_codes:
                return user_language.code
        except Exception:
            pass
    
    # Final fallback: Use default language
    return getattr(settings, 'LANGUAGE_CODE', 'en')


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