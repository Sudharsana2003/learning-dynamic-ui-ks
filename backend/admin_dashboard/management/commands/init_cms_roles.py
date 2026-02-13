"""
Management command to initialize CMS roles
Creates all 13 default roles with proper permissions
"""

from django.core.management.base import BaseCommand

from admin_dashboard.models import CMSRole


class Command(BaseCommand):
    help = "Initialize CMS roles with default permissions"

    def handle(self, *args, **kwargs):
        """Create all default CMS roles"""

        roles_to_create = [
            {
                "name": CMSRole.SUPER_ADMIN,
                "description": "Full access to all CMS features and modules",
            },
            {
                "name": CMSRole.CONTENT_ADMIN,
                "description": "Full CRUD access to content management (shows, episodes)",
            },
            {
                "name": CMSRole.CONTENT_MANAGER,
                "description": "Create and Read access to content management",
            },
            {
                "name": CMSRole.CONTENT_READER,
                "description": "Read-only access to content management",
            },
            {
                "name": CMSRole.USER_ADMIN,
                "description": "Full CRUD access to user management",
            },
            {
                "name": CMSRole.USER_MANAGER,
                "description": "Create and Read access to user management",
            },
            {
                "name": CMSRole.USER_READER,
                "description": "Read-only access to user management",
            },
            {
                "name": CMSRole.COIN_ADMIN,
                "description": "Full CRUD access to coin package management",
            },
            {
                "name": CMSRole.COIN_MANAGER,
                "description": "Create and Read access to coin package management",
            },
            {
                "name": CMSRole.COIN_READER,
                "description": "Read-only access to coin package management",
            },
            {
                "name": CMSRole.REVENUE_ADMIN,
                "description": "Full CRUD access to revenue and analytics",
            },
            {
                "name": CMSRole.REVENUE_MANAGER,
                "description": "Create and Read access to revenue and analytics",
            },
            {
                "name": CMSRole.REVENUE_READER,
                "description": "Read-only access to revenue and analytics",
            },
            {
                "name": CMSRole.SUPPORT_ADMIN,
                "description": "Full CRUD access to support ticket management",
            },
            {
                "name": CMSRole.SUPPORT_MANAGER,
                "description": "Create and Read access to support ticket management",
            },
            {
                "name": CMSRole.SUPPORT_READER,
                "description": "Read-only access to support tickets",
            },
        ]

        created_count = 0
        existing_count = 0

        for role_data in roles_to_create:
            role, created = CMSRole.objects.get_or_create(
                name=role_data["name"],
                defaults={"description": role_data["description"]},
            )

            if created:
                created_count += 1
                self.stdout.write(
                    self.style.SUCCESS(f"✓ Created role: {role.get_name_display()}")
                )
            else:
                existing_count += 1
                self.stdout.write(
                    self.style.WARNING(
                        f"- Role already exists: {role.get_name_display()}"
                    )
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"\n✅ Summary: {created_count} roles created, {existing_count} already existed"
            )
        )
        self.stdout.write(
            self.style.SUCCESS("All CMS roles are now ready for assignment!")
        )
