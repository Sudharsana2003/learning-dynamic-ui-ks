"""
Translation configuration for payment_integration app models.

Registers StoreProduct with django-modeltranslation
to enable multi-language support for display text.

Translated fields:
- StoreProduct: name, description
"""

from modeltranslation.translator import TranslationOptions, translator

from .models import StoreProduct


class StoreProductTranslationOptions(TranslationOptions):
    fields = ("name", "description")
    empty_values = {
        "name": "",
        "description": "",
    }


translator.register(StoreProduct, StoreProductTranslationOptions)
