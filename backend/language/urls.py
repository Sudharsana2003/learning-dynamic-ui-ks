from django.urls import path

from . import views

urlpatterns = [
    path("", views.get_languages, name="get_languages"),
    path(
        "translations/",
        views.get_translation_languages,
        name="get_translation_languages",
    ),
]
