"""
Management command to sync video durations from Cloudflare Stream to database
"""

import requests

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from contents.cloudflare_utils import CloudflareStreamClient
from contents.models import Episode


class Command(BaseCommand):
    help = "Sync video durations from Cloudflare Stream to Episode models"

    def add_arguments(self, parser):
        parser.add_argument(
            "--episode-id",
            type=int,
            help="Sync duration for specific episode ID only",
        )
        parser.add_argument(
            "--force",
            action="store_true",
            help="Force update even if duration already exists",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Show what would be updated without making changes",
        )

    def handle(self, *args, **options):
        episode_id = options.get("episode_id")
        force = options.get("force")
        dry_run = options.get("dry_run")

        if dry_run:
            self.stdout.write(
                self.style.WARNING("DRY RUN MODE - No changes will be made")
            )

        try:
            # Initialize Cloudflare client
            client = CloudflareStreamClient()

            # Get all videos from Cloudflare Stream
            self.stdout.write("Fetching videos from Cloudflare Stream...")
            response = requests.get(client.base_url, headers=client.headers)
            response.raise_for_status()

            videos_data = response.json()
            videos = videos_data.get("result", [])

            # Create mapping of video_id to duration
            video_durations = {}
            for video in videos:
                video_id = video["uid"]
                duration = video.get("duration", 0)
                video_name = video.get("meta", {}).get("name", "Unknown")
                video_durations[video_id] = {
                    "duration": duration,
                    "name": video_name,
                    "status": video.get("status", {}).get("state", "unknown"),
                }

            self.stdout.write(f"Found {len(videos)} videos in Cloudflare Stream")

            # Get episodes to update
            episodes_qs = Episode.objects.filter(
                cloudflare_video_id__isnull=False
            ).exclude(cloudflare_video_id="")

            if episode_id:
                episodes_qs = episodes_qs.filter(id=episode_id)

            if not force:
                episodes_qs = episodes_qs.filter(video_duration__isnull=True)

            episodes = episodes_qs.select_related("show")

            self.stdout.write(f"Found {episodes.count()} episodes to process")

            updated_count = 0
            missing_videos = []
            errors = []

            with transaction.atomic():
                for episode in episodes:
                    cloudflare_id = episode.cloudflare_video_id

                    if cloudflare_id in video_durations:
                        video_info = video_durations[cloudflare_id]
                        duration = video_info["duration"]
                        video_name = video_info["name"]

                        if duration > 0:
                            old_duration = episode.video_duration

                            if dry_run:
                                self.stdout.write(
                                    f"Would update: {episode.show.title} - {episode.title} "
                                    f"({old_duration} → {duration} seconds)"
                                )
                            else:
                                episode.video_duration = duration
                                episode.save(update_fields=["video_duration"])

                                self.stdout.write(
                                    self.style.SUCCESS(
                                        f"✅ Updated: {episode.show.title} - {episode.title} "
                                        f"({old_duration} → {duration} seconds)"
                                    )
                                )

                            updated_count += 1
                        else:
                            errors.append(
                                f"{episode.show.title} - {episode.title}: "
                                f'Video "{video_name}" has zero duration'
                            )
                    else:
                        missing_videos.append(
                            f"{episode.show.title} - {episode.title} "
                            f"(Cloudflare ID: {cloudflare_id})"
                        )

                if dry_run:
                    raise transaction.TransactionManagementError(
                        "Dry run - rolling back"
                    )

            # Print summary
            self.stdout.write("\n" + "=" * 50)
            self.stdout.write(self.style.SUCCESS("SUMMARY"))
            self.stdout.write("=" * 50)

            if dry_run:
                self.stdout.write(f"Episodes that would be updated: {updated_count}")
            else:
                self.stdout.write(f"Episodes updated: {updated_count}")

            self.stdout.write(f"Missing videos: {len(missing_videos)}")
            self.stdout.write(f"Errors: {len(errors)}")

            if missing_videos:
                self.stdout.write("\n" + self.style.WARNING("Missing videos:"))
                for missing in missing_videos:
                    self.stdout.write(f"  - {missing}")

            if errors:
                self.stdout.write("\n" + self.style.ERROR("Errors:"))
                for error in errors:
                    self.stdout.write(f"  - {error}")

            if updated_count > 0 and not dry_run:
                self.stdout.write(
                    "\n"
                    + self.style.SUCCESS("🎉 Duration sync completed successfully!")
                )

        except transaction.TransactionManagementError:
            # Expected for dry run
            if dry_run:
                self.stdout.write(
                    self.style.WARNING("Dry run completed - no changes made")
                )
            else:
                raise

        except requests.RequestException as e:
            raise CommandError(f"Failed to fetch videos from Cloudflare: {e}")

        except Exception as e:
            raise CommandError(f"Unexpected error: {e}")
