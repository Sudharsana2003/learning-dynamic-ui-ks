from django.db import models
from django.contrib.auth.models import AbstractUser

class Languages(models.TextChoices):
    TAMIL = "ta", "Tamil"
    TELUGU = "te", "Telugu"
    KANNADA = "kn", "Kannada"
    MALAYALAM = "ml", "Malayalam"

class CustomUser(AbstractUser):
    phone_number = models.CharField(max_length=15, unique=True, null=True, blank=True)
    image = models.ImageField(upload_to='profile_images/', blank=True, null=True)
    full_name = models.CharField(null=True, blank=True, max_length=100)
    language = models.CharField(max_length=5, choices=Languages.choices, default=Languages.TAMIL)
    date_of_birth = models.DateField(null=True, blank=True)

    def __str__(self):
        return self.email
