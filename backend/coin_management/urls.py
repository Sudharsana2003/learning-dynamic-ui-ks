from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import UserCoinViewSet

router = DefaultRouter()
router.register(r'account', UserCoinViewSet, basename='usercoin')

urlpatterns = [
    path('api/coins/', include(router.urls)),
]
