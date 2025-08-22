# All user-facing URLs have been moved to user_progress module
# This module is now purely for admin/CMS functionality
# Note: Admin endpoints are accessible via Django admin panel at /admin/
from django.urls import path

from .views import GenreListAPIView

urlpatterns = [
    path('genres/', GenreListAPIView.as_view(), name='genre-list'),
]
