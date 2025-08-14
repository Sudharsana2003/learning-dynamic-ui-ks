"""
Management command to load test media data for development and testing
"""

from django.core.management import call_command
from django.core.management.base import BaseCommand

from contents.models import Episode, EpisodeAudioTrack, EpisodeMetadata, Genre, Show
from language.models import Language


class Command(BaseCommand):
    help = "Load test media data including shows, episodes, and audio tracks"

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Reset all data before loading test data",
        )

    def handle(self, *args, **options):
        if options["reset"]:
            self.stdout.write("Resetting existing data...")
            EpisodeMetadata.objects.all().delete()
            EpisodeAudioTrack.objects.all().delete()
            Episode.objects.all().delete()
            Show.objects.all().delete()
            Genre.objects.all().delete()
            Language.objects.all().delete()
            self.stdout.write(self.style.SUCCESS("Data reset complete"))

        self.stdout.write("Loading test media data...")

        # Load from fixtures
        call_command("loaddata", "test_media.json", verbosity=0)

        self.stdout.write(self.style.SUCCESS("Test media data loaded successfully"))

        # Display summary
        self.stdout.write("\nSummary:")
        self.stdout.write(f"  Languages: {Language.objects.count()}")
        self.stdout.write(f"  Genres: {Genre.objects.count()}")
        self.stdout.write(f"  Shows: {Show.objects.count()}")
        self.stdout.write(f"  Episodes: {Episode.objects.count()}")
        self.stdout.write(f"  Audio Tracks: {EpisodeAudioTrack.objects.count()}")
        self.stdout.write(f"  Episode Metadata: {EpisodeMetadata.objects.count()}")

        # Display test episode info
        episode = Episode.objects.first()
        if episode:
            self.stdout.write(f"\nTest Episode: {episode.title}")
            self.stdout.write(f"  Cloudflare ID: {episode.cloudflare_video_id}")
            self.stdout.write(f"  Status: {episode.processing_status}")
            self.stdout.write(f"  Audio Tracks: {episode.audio_tracks.count()}")
