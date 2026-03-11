from simple_history.models import HistoricalRecords

from django.db import models


class Language(models.Model):
    code = models.CharField(max_length=5, unique=True)
    name = models.CharField(max_length=50)
    native_name = models.CharField(max_length=50, default="")
    image = models.ImageField(upload_to="language_images/", blank=True, null=True)
    is_translation_supported = models.BooleanField(
        default=False,
        help_text="Whether this language has app UI translations available",
    )
    is_audio_supported = models.BooleanField(
        default=True,
        help_text="Whether this language has audio/video content available",
    )
    is_active = models.BooleanField(
        default=True,
        help_text="Whether this language is currently available for use",
    )
    history = HistoricalRecords()

    class Meta:
        verbose_name = "Language"
        verbose_name_plural = "Languages"

    def __str__(self):
        return self.name
