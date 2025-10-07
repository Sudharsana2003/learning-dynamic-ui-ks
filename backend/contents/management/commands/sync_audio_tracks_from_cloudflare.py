"""
Django management command to sync audio tracks from Cloudflare to database.

This command fetches audio track information from Cloudflare Stream for each episode
and creates corresponding EpisodeAudioTrack records in the database.

Usage:
    python manage.py sync_audio_tracks_from_cloudflare
    python manage.py sync_audio_tracks_from_cloudflare --episode-id 12
    python manage.py sync_audio_tracks_from_cloudflare --dry-run
"""

from django.core.management.base import BaseCommand
from contents.models import Episode, EpisodeAudioTrack
from language.models import Language
from contents.cloudflare_utils import CloudflareStreamClient
import logging

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = 'Sync audio tracks from Cloudflare Stream to Django database'

    def add_arguments(self, parser):
        parser.add_argument(
            '--episode-id',
            type=int,
            help='Sync only a specific episode ID',
        )
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help='Show what would be done without making changes',
        )
        parser.add_argument(
            '--auto-map',
            action='store_true',
            help='Automatically map Cloudflare audio tracks to languages based on labels',
        )

    def handle(self, *args, **options):
        episode_id = options.get('episode_id')
        dry_run = options.get('dry_run', False)
        auto_map = options.get('auto_map', False)

        if dry_run:
            self.stdout.write(self.style.WARNING('🔍 DRY RUN MODE - No changes will be made'))
        
        self.stdout.write(self.style.HTTP_INFO('=' * 80))
        self.stdout.write(self.style.HTTP_INFO('SYNC AUDIO TRACKS FROM CLOUDFLARE'))
        self.stdout.write(self.style.HTTP_INFO('=' * 80))

        # Get episodes to process
        if episode_id:
            episodes = Episode.objects.filter(id=episode_id, is_active=True)
            if not episodes.exists():
                self.stdout.write(self.style.ERROR(f'❌ Episode {episode_id} not found'))
                return
        else:
            episodes = Episode.objects.filter(
                is_active=True,
                cloudflare_video_id__isnull=False
            ).exclude(cloudflare_video_id='')

        self.stdout.write(f'\n📹 Found {episodes.count()} episode(s) to process\n')

        # Initialize Cloudflare client
        client = CloudflareStreamClient()

        total_synced = 0
        total_created = 0
        total_updated = 0
        total_errors = 0

        for episode in episodes:
            self.stdout.write(f'\n{"=" * 80}')
            self.stdout.write(f'Episode {episode.id}: {episode.title}')
            self.stdout.write(f'Cloudflare Video ID: {episode.cloudflare_video_id}')
            self.stdout.write(f'{"=" * 80}\n')

            try:
                # Fetch audio tracks from Cloudflare (separate endpoint)
                response = client.get_video_audio_tracks(episode.cloudflare_video_id)
                
                if not response.success:
                    self.stdout.write(self.style.ERROR(f'❌ Failed to fetch audio tracks: {response.error}'))
                    total_errors += 1
                    continue

                audio_tracks = response.data
                
                if not audio_tracks:
                    self.stdout.write(self.style.WARNING('⚠️  No audio tracks found in Cloudflare'))
                    continue

                self.stdout.write(f'🎵 Found {len(audio_tracks)} audio track(s) in Cloudflare:\n')

                for cf_track in audio_tracks:
                    track_id = cf_track.get('uid')
                    track_label = cf_track.get('label', '')
                    track_status = cf_track.get('status', 'unknown')
                    
                    self.stdout.write(f'  Track: {track_label}')
                    self.stdout.write(f'    ID: {track_id}')
                    self.stdout.write(f'    Status: {track_status}')
                    
                    # Try to map to a language
                    language = self._map_track_to_language(track_label, auto_map)
                    
                    if not language:
                        self.stdout.write(self.style.WARNING(f'    ⚠️  Could not map to language. Skipping.'))
                        continue
                    
                    self.stdout.write(f'    → Mapped to: {language.code} ({language.name})')
                    
                    if dry_run:
                        self.stdout.write(self.style.WARNING('    [DRY RUN] Would create/update track'))
                        total_synced += 1
                        continue
                    
                    # Check if track already exists
                    existing_track = EpisodeAudioTrack.objects.filter(
                        episode=episode,
                        language=language
                    ).first()
                    
                    if existing_track:
                        # Update existing track
                        existing_track.cloudflare_track_id = track_id
                        existing_track.processing_status = self._map_cf_status(track_status)
                        existing_track.cloudflare_label = track_label
                        existing_track.save()
                        
                        self.stdout.write(self.style.SUCCESS(f'    ✅ Updated existing track (ID: {existing_track.id})'))
                        total_updated += 1
                    else:
                        # Create new track
                        new_track = EpisodeAudioTrack.objects.create(
                            episode=episode,
                            language=language,
                            cloudflare_track_id=track_id,
                            cloudflare_label=track_label,
                            processing_status=self._map_cf_status(track_status),
                            is_active=True,
                            is_default=False  # Will be set manually
                        )
                        
                        self.stdout.write(self.style.SUCCESS(f'    ✅ Created new track (ID: {new_track.id})'))
                        total_created += 1
                    
                    total_synced += 1
                    
            except Exception as e:
                self.stdout.write(self.style.ERROR(f'❌ Error processing episode: {e}'))
                logger.exception(f'Error syncing audio tracks for episode {episode.id}')
                total_errors += 1

        # Summary
        self.stdout.write(f'\n{"=" * 80}')
        self.stdout.write(self.style.HTTP_INFO('SUMMARY'))
        self.stdout.write(f'{"=" * 80}\n')
        
        if dry_run:
            self.stdout.write(self.style.WARNING(f'🔍 DRY RUN - No changes made'))
        
        self.stdout.write(f'📊 Episodes processed: {episodes.count()}')
        self.stdout.write(f'🎵 Tracks synced: {total_synced}')
        self.stdout.write(f'✨ Tracks created: {total_created}')
        self.stdout.write(f'🔄 Tracks updated: {total_updated}')
        
        if total_errors > 0:
            self.stdout.write(self.style.ERROR(f'❌ Errors: {total_errors}'))
        else:
            self.stdout.write(self.style.SUCCESS(f'✅ No errors'))
        
        self.stdout.write(f'\n{"=" * 80}\n')

        if not dry_run and total_synced > 0:
            self.stdout.write(self.style.SUCCESS('✅ Audio tracks synced successfully!'))
            self.stdout.write('\n📝 Next steps:')
            self.stdout.write('   1. Check the created tracks in Django admin')
            self.stdout.write('   2. Set default language for each episode if needed')
            self.stdout.write('   3. Test audio switching in the app')
        elif dry_run:
            self.stdout.write(self.style.WARNING('\n💡 Run without --dry-run to apply changes'))

    def _map_track_to_language(self, label, auto_map):
        """
        Map a Cloudflare audio track label to a Language model.
        
        Tries to match by:
        1. Language code prefix (e.g., "ml" in "ml - മലയാളം")
        2. Language name
        3. Native name
        """
        if not label:
            return None
        
        label_lower = label.lower().strip()
        
        # Try to extract language code from label
        # Common formats: "ml - Malayalam", "en-US", "ta", etc.
        
        # Try exact match with language code
        for lang in Language.objects.all():
            if label_lower == lang.code.lower():
                return lang
        
        # Try prefix match (e.g., "ml - Malayalam" or "ml-IN")
        for lang in Language.objects.all():
            if label_lower.startswith(lang.code.lower() + ' ') or \
               label_lower.startswith(lang.code.lower() + '-'):
                return lang
        
        # Try matching with language names
        for lang in Language.objects.all():
            if lang.name.lower() in label_lower or \
               (lang.native_name and lang.native_name.lower() in label_lower):
                return lang
        
        # If auto_map is enabled, show available languages
        if auto_map:
            self.stdout.write(self.style.WARNING(f'\n    ⚠️  Could not auto-map label: "{label}"'))
            self.stdout.write('    Available languages:')
            for lang in Language.objects.all()[:10]:
                self.stdout.write(f'      - {lang.code}: {lang.name} ({lang.native_name})')
        
        return None

    def _map_cf_status(self, cf_status):
        """Map Cloudflare status to our processing_status choices."""
        status_mapping = {
            'ready': 'ready',
            'inprogress': 'processing',
            'queued': 'pending',
            'error': 'failed',
        }
        return status_mapping.get(cf_status, 'processing')
