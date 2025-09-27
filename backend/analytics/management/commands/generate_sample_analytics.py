"""
Django management command to create sample analytics data for testing
"""

from django.core.management.base import BaseCommand
from django.utils import timezone
from datetime import timedelta
from analytics.models import AnalyticsEvent
from contents.models import Episode, Show
from user_management.models import CustomUser
import random


class Command(BaseCommand):
    help = 'Generate sample analytics data for testing'

    def add_arguments(self, parser):
        parser.add_argument(
            '--events',
            type=int,
            default=1000,
            help='Number of events to create (default: 1000)'
        )

    def handle(self, *args, **options):
        num_events = options['events']

        # Get existing data
        users = list(CustomUser.objects.all()[:20])  # Use first 20 users
        episodes = list(Episode.objects.all()[:10])  # Use first 10 episodes

        if not users:
            self.stdout.write(
                self.style.ERROR('No users found. Please create some users first.')
            )
            return

        if not episodes:
            self.stdout.write(
                self.style.ERROR(
                    'No episodes found. Please create some episodes first.')
            )
            return

        # Event types and their relative frequencies
        event_types = [
            ('episode_view', 40),
            ('episode_start', 35),
            ('episode_complete', 15),
            ('episode_pause', 20),
            ('episode_resume', 15),
            ('app_open', 10),
            ('search_performed', 5),
            ('episode_unlock', 3),
        ]

        device_types = ['mobile', 'tablet', 'desktop']

        # Generate events over the last 30 days
        end_date = timezone.now()
        start_date = end_date - timedelta(days=30)

        created_count = 0

        self.stdout.write(f'Creating {num_events} analytics events...')

        for i in range(num_events):
            # Random timestamp in the last 30 days
            random_seconds = random.randint(0, 30 * 24 * 3600)
            timestamp = start_date + timedelta(seconds=random_seconds)

            # Choose event type based on frequency weights
            event_choices = []
            for event_type, weight in event_types:
                event_choices.extend([event_type] * weight)
            event_type = random.choice(event_choices)

            # Random user (80% registered, 20% anonymous)
            user = random.choice(users) if random.random() < 0.8 else None

            # Random episode for content events
            episode = random.choice(episodes) if event_type.startswith(
                'episode_') else None

            # Random device type
            device_type = random.choice(device_types)

            # Create session ID
            session_id = f"session_{random.randint(100000, 999999)}"

            # Create event
            event = AnalyticsEvent.objects.create(
                event_type=event_type,
                user=user,
                session_id=session_id,
                timestamp=timestamp,
                episode=episode,
                device_type=device_type,
                metadata={}
            )

            created_count += 1

            if (i + 1) % 100 == 0:
                self.stdout.write(f'Created {i + 1}/{num_events} events')

        self.stdout.write(
            self.style.SUCCESS(
                f'Successfully created {created_count} analytics events'
            )
        )

        # Update metrics
        self.stdout.write('Updating view metrics...')
        from analytics.models import ViewMetrics

        for episode in episodes:
            metrics, created = ViewMetrics.objects.get_or_create(episode=episode)
            metrics.update_metrics()

        self.stdout.write(
            self.style.SUCCESS('Analytics data generation complete!')
        )
