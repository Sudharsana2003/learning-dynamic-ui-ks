from django.core.management.base import BaseCommand
from django.contrib.auth.models import Group, Permission
from django.contrib.contenttypes.models import ContentType
from contents.models import Show, Episode, Genre, EpisodeAudioTrack
from language.models import Language


class Command(BaseCommand):
    help = 'Setup admin dashboard user groups and permissions'

    def handle(self, *args, **options):
        self.stdout.write('Setting up admin dashboard user groups...')

        # Create Admin group with full permissions
        admin_group, created = Group.objects.get_or_create(name='Admin')
        if created:
            self.stdout.write(self.style.SUCCESS(f'Created group: {admin_group.name}'))

            # Add all permissions for content models
            content_types = ContentType.objects.filter(
                model__in=['show', 'episode', 'genre', 'episodeaudiotrack', 'language']
            )

            for ct in content_types:
                permissions = Permission.objects.filter(content_type=ct)
                admin_group.permissions.add(*permissions)

            self.stdout.write(
                f'Added permissions to Admin group for: {[ct.model for ct in content_types]}')

        # Create ContentManager group with content management permissions
        content_manager_group, created = Group.objects.get_or_create(
            name='ContentManager')
        if created:
            self.stdout.write(self.style.SUCCESS(
                f'Created group: {content_manager_group.name}'))

            # Add specific permissions for content management
            permission_codenames = [
                'add_show', 'change_show', 'view_show',
                'add_episode', 'change_episode', 'view_episode',
                'add_episodeaudiotrack', 'change_episodeaudiotrack', 'view_episodeaudiotrack',
                'view_genre', 'view_language'
            ]

            permissions = Permission.objects.filter(codename__in=permission_codenames)
            content_manager_group.permissions.add(*permissions)

            self.stdout.write(
                'Added content management permissions to ContentManager group')

        # Create ReadOnly group with view-only permissions
        readonly_group, created = Group.objects.get_or_create(name='ReadOnly')
        if created:
            self.stdout.write(self.style.SUCCESS(
                f'Created group: {readonly_group.name}'))

            # Add view-only permissions
            permission_codenames = [
                'view_show', 'view_episode', 'view_episodeaudiotrack', 'view_genre', 'view_language'
            ]

            permissions = Permission.objects.filter(codename__in=permission_codenames)
            readonly_group.permissions.add(*permissions)

            self.stdout.write('Added view-only permissions to ReadOnly group')

        self.stdout.write(self.style.SUCCESS(
            'Admin dashboard setup completed successfully!'))
        self.stdout.write('')
        self.stdout.write('User Role Hierarchy:')
        self.stdout.write('1. Super Admin - Full system access (is_superuser=True)')
        self.stdout.write('2. Admin - Full content management (Admin group)')
        self.stdout.write(
            '3. Content Manager - Create/edit content (ContentManager group)')
        self.stdout.write('4. Read Only - View content only (ReadOnly group)')
        self.stdout.write('')
        self.stdout.write('To assign users to groups:')
        self.stdout.write('  user.groups.add(Group.objects.get(name="Admin"))')
        self.stdout.write('  user.groups.add(Group.objects.get(name="ContentManager"))')
        self.stdout.write('  user.groups.add(Group.objects.get(name="ReadOnly"))')
