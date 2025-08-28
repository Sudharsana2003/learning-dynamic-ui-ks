# Admin and CMS URL patterns for content management
# User-facing video streaming URLs are in user_progress module
# Note: Admin endpoints are accessible via Django admin panel at /admin/
from django.urls import path

from .views import GenreListAPIView

urlpatterns = [
    path('genres/', GenreListAPIView.as_view(), name='genre-list'),
]
