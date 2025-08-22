import random
from django.core.management.base import BaseCommand
from django.utils import timezone

from contents.models import Episode, Genre, Show
from language.models import Language
from user_management.models import CustomUser as User


class Command(BaseCommand):
    help = "Populates the database with dummy data for shows, episodes, and genres."

    def handle(self, *args, **options):
        self.stdout.write("Starting to populate the database...")

        # Clean up existing data
        Episode.objects.all().delete()
        Show.objects.all().delete()
        Genre.objects.all().delete()
        User.objects.filter(is_staff=False).delete()
        Language.objects.all().delete()

        self.stdout.write("Creating dummy data...")

        # Create Languages
        languages = {
            "English": "en",
            "Spanish": "es",
            "French": "fr",
            "German": "de",
            "Mandarin": "zh",
        }
        language_objs = []
        for idx, (lang_name, lang_code) in enumerate(languages.items()):
            lang = Language.objects.create(name=lang_name, code=lang_code)
            language_objs.append(lang)
        self.stdout.write(f"{len(language_objs)} languages created.")

        # Create Users
        for i in range(10):
            User.objects.create_user(username=f"user{i}", password="password")
        self.stdout.write("10 users created.")

        # Create Genres
        genre_names = ["Action", "Comedy", "Drama", "Sci-Fi", "Horror"]
        genre_objs = []
        for idx, genre_name in enumerate(genre_names):
            genre = Genre.objects.create(
                name=genre_name,
                is_active=True,
                display_order=idx,
            )
            genre_objs.append(genre)
        self.stdout.write(f"{len(genre_objs)} genres created.")

        # Create Shows
        shows = []
        for i in range(5):
            show = Show.objects.create(
                title=f"Show {i}",
                genre=random.choice(genre_objs),
                thumbnail=None,
                description=f"This is the description for Show {i}.",
                is_coming_soon=random.choice([True, False]),
                created_at=timezone.now(),
                tags="tag1, tag2, tag3",
            )
            shows.append(show)
        self.stdout.write(f"{len(shows)} shows created.")

        # Create Episodes
        for show in shows:
            for i in range(10):
                episode = Episode.objects.create(
                    show=show,
                    title=f"Episode {i+1} for {show.title}",
                    episode_number=i + 1,
                    cloudflare_video_id="",
                    video_upload_url=None,
                    processing_status="ready",
                    coin_cost=random.randint(0, 100),
                    unlock_time=timezone.now() + timezone.timedelta(
                        days=random.randint(0, 10)
                    ),
                    genre=show.genre,
                    is_active=True,
                    created_at=timezone.now(),
                    language=random.choice(language_objs),
                )
        self.stdout.write("10 episodes for each show created.")

        self.stdout.write(self.style.SUCCESS("Successfully populated the database."))
