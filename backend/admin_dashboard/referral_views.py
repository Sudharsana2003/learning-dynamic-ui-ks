"""
CMS views for referral system management.

Provides configuration UI and referral list for coin admins.
"""

import logging

from django.contrib import messages
from django.core.paginator import EmptyPage, PageNotAnInteger, Paginator
from django.db import models
from django.db.models import Q
from django.shortcuts import redirect, render
from django.views.decorators.http import require_http_methods

from rewards.models import Referral, ReferralConfig

from .permissions import requires_coin_admin

logger = logging.getLogger(__name__)


@require_http_methods(["GET", "POST"])
@requires_coin_admin
def referral_config_view(request):
    """
    Referral system configuration page.

    Allows coin admins to configure max referrals and reward amount.
    """
    config = ReferralConfig.get_config()

    if request.method == "POST":
        try:
            # Get form data
            max_referrals = int(request.POST.get("max_referrals_per_user", 5))
            reward_amount = int(request.POST.get("reward_amount", 50))

            # Validate
            if max_referrals < 1 or max_referrals > 100:
                messages.error(request, "Max referrals must be between 1 and 100")
                return render(
                    request,
                    "admin_dashboard/referral_config.html",
                    {"config": config},
                )

            if reward_amount < 1 or reward_amount > 10000:
                messages.error(
                    request, "Reward amount must be between 1 and 10,000 coins"
                )
                return render(
                    request,
                    "admin_dashboard/referral_config.html",
                    {"config": config},
                )

            # Update configuration
            config.max_referrals_per_user = max_referrals
            config.reward_amount = reward_amount
            config.updated_by = request.user
            config.save()

            logger.info(
                f"Referral config updated by {request.user.username}: "
                f"max={max_referrals}, reward={reward_amount}"
            )

            messages.success(request, "Referral configuration updated successfully!")
            return redirect("admin_dashboard:referral_config")

        except ValueError as e:
            messages.error(request, f"Invalid input: {str(e)}")
        except Exception as e:
            logger.error(f"Error updating referral config: {str(e)}", exc_info=True)
            messages.error(request, "Failed to update configuration. Please try again.")

    context = {
        "config": config,
        "page_title": "Referral Configuration",
    }

    return render(request, "admin_dashboard/referral_config.html", context)


@require_http_methods(["GET"])
@requires_coin_admin
def referral_list_view(request):
    """
    List all referrals with filtering and pagination.

    Allows coin admins to view referral activity and rewards issued.
    """
    # Get filter parameters
    status_filter = request.GET.get("status", "")
    search_query = request.GET.get("search", "")
    reward_issued_filter = request.GET.get("reward_issued", "")

    # Base queryset
    referrals = Referral.objects.select_related(
        "referrer", "referred", "coin_transaction"
    ).order_by("-created_at")

    # Apply filters
    if status_filter:
        referrals = referrals.filter(status=status_filter)

    if reward_issued_filter:
        if reward_issued_filter == "yes":
            referrals = referrals.filter(reward_issued=True)
        elif reward_issued_filter == "no":
            referrals = referrals.filter(reward_issued=False)

    if search_query:
        referrals = referrals.filter(
            Q(referrer__username__icontains=search_query)
            | Q(referrer__email__icontains=search_query)
            | Q(referrer__phone_number__icontains=search_query)
            | Q(referred__username__icontains=search_query)
            | Q(referred__email__icontains=search_query)
            | Q(referred__phone_number__icontains=search_query)
            | Q(referral_code__icontains=search_query)
        )

    # Pagination
    paginator = Paginator(referrals, 50)  # 50 referrals per page
    page = request.GET.get("page", 1)

    try:
        referrals_page = paginator.page(page)
    except PageNotAnInteger:
        referrals_page = paginator.page(1)
    except EmptyPage:
        referrals_page = paginator.page(paginator.num_pages)

    # Statistics
    stats = {
        "total": Referral.objects.count(),
        "successful": Referral.objects.filter(status="successful").count(),
        "pending": Referral.objects.filter(status="pending").count(),
        "failed": Referral.objects.filter(status="failed").count(),
        "total_rewards_issued": Referral.objects.filter(reward_issued=True).aggregate(
            total=models.Sum("reward_amount")
        )["total"]
        or 0,
    }

    # Get config for display
    config = ReferralConfig.get_config()

    context = {
        "referrals": referrals_page,
        "stats": stats,
        "config": config,
        "status_filter": status_filter,
        "search_query": search_query,
        "reward_issued_filter": reward_issued_filter,
        "page_title": "Referral Management",
        "status_choices": Referral.STATUS_CHOICES,
    }

    return render(request, "admin_dashboard/referral_list.html", context)


@require_http_methods(["GET"])
@requires_coin_admin
def referral_detail_view(request, referral_id):
    """
    View detailed information about a specific referral.
    """
    try:
        referral = Referral.objects.select_related(
            "referrer", "referred", "coin_transaction", "coin_transaction__user"
        ).get(pk=referral_id)

        context = {
            "referral": referral,
            "page_title": f"Referral #{referral_id}",
        }

        return render(request, "admin_dashboard/referral_detail.html", context)

    except Referral.DoesNotExist:
        messages.error(request, "Referral not found")
        return redirect("admin_dashboard:referral_list")
