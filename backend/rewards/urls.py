"""
URL configuration for rewards app.

Provides RESTful endpoints for reward management.
"""

from django.urls import path

from .api_views import AvailableRewardsView, ClaimRewardView, RewardHistoryView

app_name = "rewards"

urlpatterns = [
    # GET /rewards/available/ - List all available rewards with claim status
    path("available/", AvailableRewardsView.as_view(), name="available-rewards"),
    # POST /rewards/claim/ - Claim a specific reward
    path("claim/", ClaimRewardView.as_view(), name="claim-reward"),
    # GET /rewards/history/ - Get user's reward claim history
    path("history/", RewardHistoryView.as_view(), name="reward-history"),
]
