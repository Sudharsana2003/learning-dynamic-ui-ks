"""
Management command to sync episode metadata from Cloudflare Stream.
Helps resolve the first stream delay issue by pre-syncing metadata.
"""

from django.core.management.base import BaseCommand
from django.db import transaction
from contents.models import Episode
import logging
import time

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = 'Sync episode metadata from Cloudflare Stream to improve first stream performance'

    def add_arguments(self, parser):
        parser.add_argument(
            '--batch-size',
            type=int,
            default=10,
            help='Number of episodes to process at once (default: 10)'
        )
        parser.add_argument(
            '--delay',
            type=float,
            default=1.0,
            help='Delay between API calls in seconds (default: 1.0)'
        )
        parser.add_argument(
            '--force',
            action='store_true',
            help='Force re-sync even if already synced'
        )
        parser.add_argument(
            '--show-id',
            type=int,
            help='Only sync episodes for specific show ID'
        )
        parser.add_argument(
            '--unsynced-only',
            action='store_true',
            help='Only sync episodes that have not been synced yet'
        )

    def handle(self, *args, **options):
        batch_size = options['batch_size']
        delay = options['delay']
        force = options['force']
        show_id = options['show_id']
        unsynced_only = options['unsynced_only']

        self.stdout.write(
            self.style.SUCCESS('🎬 Starting episode metadata sync...')
        )

        # Build query filters
        filters = {
            'is_active': True,
            'cloudflare_video_id__isnull': False
        }

        if show_id:
            filters['show_id'] = show_id

        if unsynced_only or not force:
            filters['metadata_synced'] = False

        # Get episodes to process
        episodes = Episode.objects.filter(**filters).order_by('id')
        total_episodes = episodes.count()

        if total_episodes == 0:
            self.stdout.write(
                self.style.WARNING('No episodes found to sync.')
            )
            return

        self.stdout.write(
            self.style.HTTP_INFO(f'Found {total_episodes} episodes to sync')
        )

        if force:
            self.stdout.write(
                self.style.WARNING('Force mode: Will re-sync already synced episodes')
            )

        # Process episodes in batches
        processed = 0
        synced = 0
        failed = 0

        for episode in episodes:
            try:
                self.stdout.write(f'Syncing episode {episode.id}: {episode.title}')

                if force and episode.metadata_synced:
                    # Force re-sync by invalidating first
                    episode.invalidate_metadata()

                success = episode.sync_metadata_from_cloudflare()

                if success:
                    synced += 1
                    duration_text = f" ({episode.video_duration:.0f}s)" if episode.video_duration else ""
                    self.stdout.write(
                        self.style.SUCCESS(
                            f'✅ Synced {episode.id} ({processed + 1}/{total_episodes}){duration_text}'
                        )
                    )
                else:
                    failed += 1
                    self.stdout.write(
                        self.style.ERROR(f'❌ Failed to sync episode {episode.id}')
                    )

            except Exception as e:
                failed += 1
                self.stdout.write(
                    self.style.ERROR(f'❌ Error syncing episode {episode.id}: {str(e)}')
                )
                logger.error(f"Error syncing episode {episode.id}: {str(e)}")

            processed += 1

            # Add delay between requests to avoid rate limiting
            if delay > 0 and processed < total_episodes:
                if processed % batch_size == 0:
                    self.stdout.write(
                        f'Processed {processed} episodes, sleeping {delay}s...')
                time.sleep(delay)

        # Summary
        self.stdout.write('')
        self.stdout.write(self.style.SUCCESS('📊 Metadata sync completed!'))
        self.stdout.write(f'Total processed: {processed}')
        self.stdout.write(self.style.SUCCESS(f'✅ Successfully synced: {synced}'))

        if failed > 0:
            self.stdout.write(self.style.ERROR(f'❌ Failed: {failed}'))

        self.stdout.write('')
        self.stdout.write(
            self.style.HTTP_INFO(
                '💡 This should significantly improve first stream performance!')
        )

        # Log completion
        logger.info(
            f"Episode metadata sync completed: {synced} synced, {failed} failed out of {processed} processed"
        )
