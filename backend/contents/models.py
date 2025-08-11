from django.db import models
from django.utils import timezone
from language.models import Language
from user_management.models import CustomUser as User

class Genre(models.Model):
    name = models.CharField(max_length=50, unique=True)
    is_active = models.BooleanField(default=True)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "name"]

    def __str__(self):
        return self.name
    
    
class Show(models.Model):
    title = models.CharField(max_length=255)
    genre = models.ForeignKey(Genre, on_delete=models.SET_NULL, null=True, blank=True, related_name="shows")
    thumbnail = models.ImageField(upload_to='thumbnails/', blank=True, null=True)
    description = models.TextField(blank=True)
    is_coming_soon = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)
    tags = models.CharField(max_length=255, blank=True)
    
class Reservation(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="reservations")
    show = models.ForeignKey(Show, on_delete=models.CASCADE, related_name="reservations")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('user', 'show')

    def __str__(self):
        return f"{self.user.username} reserved {self.show.title}"

class Episode(models.Model):
    show = models.ForeignKey(Show, on_delete=models.CASCADE, related_name="episodes")
    title = models.CharField(max_length=255)
    episode_number = models.IntegerField()
    video_file = models.FileField(upload_to='videos/', blank=True, null=True)
    coin_cost = models.IntegerField(default=0)
    unlock_time = models.DateTimeField(null=True, blank=True)
    genre = models.ForeignKey(Genre, on_delete=models.SET_NULL, null=True, blank=True, related_name="episodes_by_genre")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    language = models.ForeignKey(Language, on_delete=models.SET_NULL, null=True)