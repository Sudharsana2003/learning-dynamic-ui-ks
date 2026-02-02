# Generated migration for backwards compatibility
# This migration assigns all existing episodes without a season to a default "Season 1"

from django.db import migrations


def assign_episodes_to_default_season(apps, schema_editor):
    """
    Assigns all episodes without a season to a default "Season 1" for their show.

    For each show that has episodes without a season:
    1. Create "Season 1" if it doesn't exist
    2. Assign all orphaned episodes to Season 1
    """
    Show = apps.get_model('contents', 'Show')
    Season = apps.get_model('contents', 'Season')
    Episode = apps.get_model('contents', 'Episode')

    # Find all shows that have episodes without a season
    shows_with_orphaned_episodes = Show.objects.filter(
        episodes__season__isnull=True
    ).distinct()

    for show in shows_with_orphaned_episodes:
        # Get or create Season 1 for this show
        season, created = Season.objects.get_or_create(
            show=show,
            number=1,
            defaults={
                'title': 'Season 1',
                'description': 'Default season created for existing episodes',
                'is_active': True,
            }
        )

        # Assign all episodes without a season to Season 1
        orphaned_episodes = Episode.objects.filter(
            show=show,
            season__isnull=True
        )

        episodes_updated = orphaned_episodes.update(season=season)

        if created:
            print(f"Created Season 1 for show '{show.title}' and assigned {episodes_updated} episodes")
        else:
            print(f"Assigned {episodes_updated} orphaned episodes to existing Season 1 for show '{show.title}'")


def reverse_migration(apps, schema_editor):
    """
    Reverse the migration by unassigning episodes from auto-created Season 1.
    This does NOT delete the Season 1 records, as they may have been manually created.
    """
    # We don't reverse this migration as it would break data integrity
    # If needed, manual cleanup can be done
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('contents', '0037_trailerlike'),
    ]

    operations = [
        migrations.RunPython(
            assign_episodes_to_default_season,
            reverse_migration
        ),
    ]
