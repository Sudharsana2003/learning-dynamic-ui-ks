from django.core.management.base import BaseCommand

from contents.cloudflare_utils import CloudflareStreamClient
from contents.models import Episode


class Command(BaseCommand):
    help = "Manage Cloudflare video uploads for episodes"

    def add_arguments(self, parser):
        parser.add_argument(
            "--generate-upload-urls",
            action="store_true",
            help="Generate upload URLs for episodes without Cloudflare video IDs",
        )
        parser.add_argument(
            "--refresh-status",
            action="store_true",
            help="Refresh processing status from Cloudflare for all episodes",
        )
        parser.add_argument(
            "--episode-id",
            type=int,
            help="Target specific episode by ID",
        )
        parser.add_argument(
            "--show-title",
            help="Target episodes from a specific show",
        )

    def handle(self, *args, **options):
        client = CloudflareStreamClient()

        # Get target episodes
        queryset = Episode.objects.all()

        if options["episode_id"]:
            queryset = queryset.filter(id=options["episode_id"])
        elif options["show_title"]:
            queryset = queryset.filter(show__title__icontains=options["show_title"])

        if options["generate_upload_urls"]:
            self.generate_upload_urls(client, queryset)
        elif options["refresh_status"]:
            self.refresh_status(queryset)
        else:
            self.stdout.write(
                self.style.ERROR(
                    "Please specify an action: --generate-upload-urls or --refresh-status"
                )
            )

    def generate_upload_urls(self, client, queryset):
        """Generate upload URLs for episodes using enhanced error handling"""
        episodes_without_video = queryset.filter(cloudflare_video_id__isnull=True)

        self.stdout.write(
            f"Found {episodes_without_video.count()} episodes without Cloudflare video IDs"
        )

        success_count = 0
        error_count = 0

        for episode in episodes_without_video:
            try:
                result = episode.generate_upload_url()

                if result.get("success", False):
                    success_count += 1
                    self.stdout.write(
                        self.style.SUCCESS(
                            f"✓ Generated upload URL for '{episode.title}'"
                            f"\n  Video ID: {episode.cloudflare_video_id}"
                            f"\n  Upload URL: {result.get('upload_url', '')[:80]}..."
                            f"\n  Expires: {result.get('expires', 'Unknown')}"
                        )
                    )
                else:
                    error_count += 1
                    error_msg = result.get("error", "Unknown error")
                    error_code = result.get("error_code", "UNKNOWN")
                    self.stdout.write(
                        self.style.ERROR(
                            f"✗ Failed to generate upload URL for '{episode.title}'"
                            f"\n  Error: {error_msg}"
                            f"\n  Code: {error_code}"
                        )
                    )

            except Exception as e:
                error_count += 1
                self.stdout.write(
                    self.style.ERROR(
                        f"✗ Exception generating upload URL for '{episode.title}': {e}"
                    )
                )

        # Summary
        self.stdout.write(
            self.style.SUCCESS(
                f"\n📊 Summary: {success_count} successful, {error_count} failed"
            )
        )

    def refresh_status(self, queryset):
        """Refresh Cloudflare status for episodes"""
        episodes_with_video = queryset.exclude(cloudflare_video_id__isnull=True)

        self.stdout.write(
            f"Refreshing status for {episodes_with_video.count()} episodes"
        )

        updated_count = 0
        for episode in episodes_with_video:
            old_status = episode.cloudflare_processing_status
            if episode.refresh_cloudflare_status():
                updated_count += 1
                self.stdout.write(
                    self.style.SUCCESS(
                        f"✓ Updated '{episode.title}': {old_status} → {episode.cloudflare_processing_status}"
                    )
                )
            else:
                self.stdout.write(
                    f"- No change for '{episode.title}': {episode.cloudflare_processing_status}"
                )

        self.stdout.write(self.style.SUCCESS(f"\nUpdated {updated_count} episodes"))
