"""
Translation configuration for support_tickets app models.

This file registers FAQ models with django-modeltranslation to enable
multi-language support for FAQCategory and FAQ models.

Translated fields:
- FAQCategory: name
- FAQ: question, answer

Usage:
1. Run migrations: python manage.py makemigrations
2. Update translations: python manage.py update_translation_fields
3. Sync existing data: python manage.py sync_translation_fields --noinput
"""

from modeltranslation.translator import TranslationOptions, translator

from .models import FAQ, FAQCategory


class FAQCategoryTranslationOptions(TranslationOptions):
    """
    Translation options for FAQCategory model.

    Translates:
    - name: Category name in multiple languages (e.g., "Payment Issues" → "பணம் செலுத்தும் சிக்கல்கள்" in Tamil)
    """

    fields = ("name",)
    empty_values = {"name": ""}


class FAQTranslationOptions(TranslationOptions):
    """
    Translation options for FAQ model.

    Translates:
    - question: FAQ question in multiple languages
    - answer: FAQ answer in multiple languages

    Example:
    FAQ.question_en = "How do I purchase coins?"
    FAQ.question_ta = "நான் எப்படி நாணயங்களை வாங்குவது?"
    FAQ.answer_en = "You can purchase coins by..."
    FAQ.answer_ta = "நீங்கள் நாணயங்களை வாங்கலாம்..."
    """

    fields = ("question", "answer")
    empty_values = {"question": "", "answer": ""}


# Register models with modeltranslation
translator.register(FAQCategory, FAQCategoryTranslationOptions)
translator.register(FAQ, FAQTranslationOptions)
