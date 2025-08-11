from django.db import models
from user_management.models import CustomUser
from contents.models import Episode

class UserEpisodeUnlock(models.Model):
    user = models.ForeignKey(CustomUser, on_delete=models.CASCADE)
    episode = models.ForeignKey(Episode, on_delete=models.CASCADE)
    unlocked_at = models.DateTimeField(auto_now_add=True)
