from django.contrib.auth.models import AbstractUser
from django.db import models

from language.models import Language


class CustomUser(AbstractUser):
    phone_number = models.CharField(max_length=15, unique=True, null=True, blank=True)
    image = models.ImageField(upload_to="profile_images/", blank=True, null=True)
    full_name = models.CharField(null=True, blank=True, max_length=100)
    audio_language = models.ForeignKey(
        Language, on_delete=models.SET_NULL, null=True, blank=True
    )
    date_of_birth = models.DateField(null=True, blank=True)

    def __str__(self):
        return self.email
