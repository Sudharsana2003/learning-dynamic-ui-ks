"""
Translation configuration for payment_integration app models.

Registers WeekendPassOffer and SubscriptionPlan with django-modeltranslation
to enable multi-language support for display text.

Translated fields:
- WeekendPassOffer: name, description, title_line1, title_line2
- SubscriptionPlan: name, description
"""

from modeltranslation.translator import TranslationOptions, translator

from .models import SubscriptionPlan, WeekendPassOffer


class WeekendPassOfferTranslationOptions(TranslationOptions):
    fields = ("name", "description", "title_line1", "title_line2")
    empty_values = {
        "name": "",
        "description": "",
        "title_line1": "",
        "title_line2": "",
    }


class SubscriptionPlanTranslationOptions(TranslationOptions):
    fields = ("name", "description")
    empty_values = {
        "name": "",
        "description": "",
    }


translator.register(WeekendPassOffer, WeekendPassOfferTranslationOptions)
translator.register(SubscriptionPlan, SubscriptionPlanTranslationOptions)
