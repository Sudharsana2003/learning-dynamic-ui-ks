"""
URL configuration for rewards app.

Provides RESTful endpoints for reward management.
"""

from django.urls import path

from .api_views import (
    AvailableRewardsView,
    ClaimRewardView,
    ReferralStatsView,
    RewardHistoryView,
    ValidateReferralCodeView,
)

app_name = "rewards"

urlpatterns = [
    # Reward tasks
    # GET /rewards/available/ - List all available rewards with claim status
    path("available/", AvailableRewardsView.as_view(), name="available-rewards"),
    # POST /rewards/claim/ - Claim a specific reward
    path("claim/", ClaimRewardView.as_view(), name="claim-reward"),
    # GET /rewards/history/ - Get user's reward claim history
    path("history/", RewardHistoryView.as_view(), name="reward-history"),
    # Referrals
    # GET /rewards/referrals/stats/ - Get user's referral statistics
    path("referrals/stats/", ReferralStatsView.as_view(), name="referral-stats"),
    # POST /rewards/referrals/validate/ - Validate referral code (public)
    path(
        "referrals/validate/",
        ValidateReferralCodeView.as_view(),
        name="referral-validate",
    ),
]
