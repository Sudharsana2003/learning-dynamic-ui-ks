"""
FAQ Management Views for Admin Dashboard CMS
Provides full CRUD for FAQ Categories and FAQs.
Restricted to support_admin role only.
"""

from django.conf import settings
from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from language.models import Language
from support_tickets.models import FAQ, FAQCategory

from .permissions import requires_cms_access, requires_support_admin


def _get_translation_languages():
    """Return (code, name) tuples for languages with translation support.

    Only includes languages that have actual modeltranslation fields
    (i.e., their code appears in settings.LANGUAGES).
    """
    valid_codes = {code for code, _ in settings.LANGUAGES}
    return list(
        Language.objects.filter(
            is_translation_supported=True, is_active=True, code__in=valid_codes
        ).values_list("code", "name")
    )


@requires_cms_access
@requires_support_admin
def faq_management(request):
    """
    Display all FAQ categories and their FAQs.
    Accessible by support_admin only.
    """
    categories = FAQCategory.objects.prefetch_related("faqs").order_by(
        "display_order", "name"
    )
    languages = _get_translation_languages()
    lang_codes = [code for code, _ in languages]
    # Use .values() to get raw DB values, bypassing modeltranslation
    # fallback descriptors which return the English value for empty language fields
    faq_lang_fields = [
        field for code in lang_codes for field in (f"question_{code}", f"answer_{code}")
    ]
    all_faqs = list(
        FAQ.objects.order_by("category__display_order", "id").values(
            "id", "category_id", f"category__name_{lang_codes[0]}", *faq_lang_fields
        )
    )
    # Raw category values for edit modals — bypasses modeltranslation fallback
    category_lang_fields = [f"name_{code}" for code in lang_codes]
    categories_raw = list(
        FAQCategory.objects.order_by("display_order", "name").values(
            "id", *category_lang_fields, "display_order"
        )
    )
    active_categories_count = categories.filter(is_active=True).count()

    context = {
        "categories": categories,
        "categories_raw": categories_raw,
        "all_faqs": all_faqs,
        "active_categories_count": active_categories_count,
        "languages": languages,
        "page_title": "FAQ Management",
    }
    return render(request, "admin_dashboard/support/faq_management.html", context)


@requires_cms_access
@requires_support_admin
@require_POST
def create_faq_category(request):
    """Create a new FAQ category with translations."""
    name_en = request.POST.get("name_en", "").strip()
    display_order = request.POST.get("display_order", 0)

    if not name_en:
        messages.error(request, "English category name is required")
        return redirect("admin_dashboard:faq_management")

    try:
        lang_codes = [code for code, _ in _get_translation_languages()]
        name_fields = {
            f"name_{code}": request.POST.get(f"name_{code}", "").strip()
            for code in lang_codes
        }
        FAQCategory.objects.create(**name_fields, display_order=display_order)
        messages.success(request, f"FAQ category '{name_en}' created successfully")
    except Exception as e:
        messages.error(request, f"Failed to create FAQ category: {str(e)}")

    return redirect("admin_dashboard:faq_management")


@requires_cms_access
@requires_support_admin
@require_POST
def edit_faq_category(request, category_id):
    """Edit an existing FAQ category with translations."""
    category = get_object_or_404(FAQCategory, id=category_id)
    name_en = request.POST.get("name_en", "").strip()
    display_order = request.POST.get("display_order", 0)

    if not name_en:
        messages.error(request, "English category name is required")
        return redirect("admin_dashboard:faq_management")

    try:
        lang_codes = [code for code, _ in _get_translation_languages()]
        for code in lang_codes:
            setattr(
                category, f"name_{code}", request.POST.get(f"name_{code}", "").strip()
            )
        category.display_order = display_order
        category.save(
            update_fields=[f"name_{code}" for code in lang_codes] + ["display_order"]
        )
        messages.success(request, f"FAQ category '{name_en}' updated successfully")
    except Exception as e:
        messages.error(request, f"Failed to update FAQ category: {str(e)}")

    return redirect("admin_dashboard:faq_management")


@requires_cms_access
@requires_support_admin
@require_POST
def toggle_faq_category_status(request, category_id):
    """Toggle active/inactive status of an FAQ category."""
    category = get_object_or_404(FAQCategory, id=category_id)

    try:
        category.is_active = not category.is_active
        category.save(update_fields=["is_active"])
        status = "activated" if category.is_active else "deactivated"
        messages.success(request, f"FAQ category '{category.name}' {status}")
    except Exception as e:
        messages.error(request, f"Failed to toggle FAQ category: {str(e)}")

    return redirect("admin_dashboard:faq_management")


@requires_cms_access
@requires_support_admin
@require_POST
def delete_faq_category(request, category_id):
    """Delete an FAQ category and all its FAQs (CASCADE)."""
    category = get_object_or_404(FAQCategory, id=category_id)
    category_name = category.name

    try:
        category.delete()
        messages.success(
            request,
            f"FAQ category '{category_name}' and all its FAQs deleted successfully",
        )
    except Exception as e:
        messages.error(request, f"Failed to delete FAQ category: {str(e)}")

    return redirect("admin_dashboard:faq_management")


@requires_cms_access
@requires_support_admin
@require_POST
def create_faq(request):
    """Create a new FAQ entry with translations."""
    category_id = request.POST.get("category_id")
    question_en = request.POST.get("question_en", "").strip()
    answer_en = request.POST.get("answer_en", "").strip()

    if not category_id or not question_en or not answer_en:
        messages.error(
            request, "Category, English question, and English answer are required"
        )
        return redirect("admin_dashboard:faq_management")

    try:
        category = get_object_or_404(FAQCategory, id=category_id)
        lang_codes = [code for code, _ in _get_translation_languages()]
        faq_fields = {
            field: request.POST.get(field, "").strip()
            for code in lang_codes
            for field in (f"question_{code}", f"answer_{code}")
        }
        FAQ.objects.create(category=category, **faq_fields)
        messages.success(request, "FAQ created successfully")
    except Exception as e:
        messages.error(request, f"Failed to create FAQ: {str(e)}")

    return redirect("admin_dashboard:faq_management")


@requires_cms_access
@requires_support_admin
@require_POST
def edit_faq(request, faq_id):
    """Edit an existing FAQ entry with translations."""
    faq = get_object_or_404(FAQ, id=faq_id)
    category_id = request.POST.get("category_id")
    question_en = request.POST.get("question_en", "").strip()
    answer_en = request.POST.get("answer_en", "").strip()

    if not question_en or not answer_en:
        messages.error(request, "English question and answer are required")
        return redirect("admin_dashboard:faq_management")

    try:
        if category_id:
            faq.category = get_object_or_404(FAQCategory, id=category_id)
        lang_codes = [code for code, _ in _get_translation_languages()]
        faq_lang_fields = [
            field
            for code in lang_codes
            for field in (f"question_{code}", f"answer_{code}")
        ]
        for field in faq_lang_fields:
            setattr(faq, field, request.POST.get(field, "").strip())
        faq.save(update_fields=["category"] + faq_lang_fields)
        messages.success(request, "FAQ updated successfully")
    except Exception as e:
        messages.error(request, f"Failed to update FAQ: {str(e)}")

    return redirect("admin_dashboard:faq_management")


@requires_cms_access
@requires_support_admin
@require_POST
def delete_faq(request, faq_id):
    """Delete an FAQ entry."""
    faq = get_object_or_404(FAQ, id=faq_id)

    try:
        faq.delete()
        messages.success(request, "FAQ deleted successfully")
    except Exception as e:
        messages.error(request, f"Failed to delete FAQ: {str(e)}")

    return redirect("admin_dashboard:faq_management")
