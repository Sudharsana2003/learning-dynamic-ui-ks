import random

from django.core.management.base import BaseCommand
from django.utils import timezone

from contents.models import Episode, Genre, Reservation, Show
from language.models import Language
from user_management.models import CustomUser as User


class Command(BaseCommand):
    help = (
        "Populates the database with dummy data for shows, episodes, and reservations."
    )

    def handle(self, *args, **options):
        self.stdout.write("Starting to populate the database...")

        # Clean up existing data
        Reservation.objects.all().delete()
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
        for lang_name, lang_code in languages.items():
            Language.objects.create(name=lang_name, code=lang_code)

        self.stdout.write(f"{len(languages)} languages created.")

        # Create Users
        for i in range(10):
            User.objects.create_user(username=f"user{i}", password="password")

        self.stdout.write("10 users created.")

        # Create Genres
        genres = ["Action", "Comedy", "Drama", "Sci-Fi", "Horror"]
        for genre_name in genres:
            Genre.objects.create(name=genre_name)

        self.stdout.write(f"{len(genres)} genres created.")

        # Create Shows
        shows = []
        for i in range(5):
            show = Show.objects.create(
                title=f"Show {i}",
                genre=Genre.objects.order_by("?").first(),
                description=f"This is the description for Show {i}.",
                is_coming_soon=random.choice([True, False]),
                tags="tag1, tag2, tag3",
            )
            shows.append(show)

        self.stdout.write(f"{len(shows)} shows created.")

        # Create Episodes
        for show in shows:
            for i in range(10):
                Episode.objects.create(
                    show=show,
                    title=f"Episode {i} for {show.title}",
                    episode_number=i + 1,
                    coin_cost=random.randint(0, 100),
                    language=Language.objects.order_by("?").first(),
                )

        self.stdout.write("10 episodes for each show created.")

        # Create Reservations
        users = User.objects.all()
        for user in users:
            for _ in range(random.randint(1, 3)):
                show_to_reserve = Show.objects.order_by("?").first()
                Reservation.objects.get_or_create(user=user, show=show_to_reserve)

        self.stdout.write("Reservations created for users.")

        self.stdout.write(self.style.SUCCESS("Successfully populated the database."))
