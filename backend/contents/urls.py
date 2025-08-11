from django.urls import path
from .views import HomeScreenView, ReserveShowView, SearchView

urlpatterns = [
    path('home/', HomeScreenView.as_view(), name='home_screen'),
    path('reserve/', ReserveShowView.as_view(), name='reserve_show'),
    path('search/', SearchView.as_view(), name='search'),
]
