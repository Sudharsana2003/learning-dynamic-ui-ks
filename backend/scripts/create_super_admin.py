"""
Quick setup script for creating a Super Admin user with CMS access.

Usage:
    python manage.py shell < scripts/create_super_admin.py

Or interactively:
    python manage.py shell
    >>> exec(open('scripts/create_super_admin.py').read())
"""

from user_management.models import CustomUser
from admin_dashboard.models import CMSRole, UserCMSRole


def create_super_admin():
    print("=== CMS Super Admin Setup ===\n")

    # Get email
    email = input("Enter email address for Super Admin: ").strip()

    # Check if user exists
    try:
        user = CustomUser.objects.get(email=email)
        print(f"✅ Found existing user: {user.email}")
    except CustomUser.DoesNotExist:
        print(f"❌ User with email {email} not found.")
        create_new = input("Create new user? (yes/no): ").strip().lower()

        if create_new == 'yes':
            first_name = input("First name: ").strip()
            last_name = input("Last name: ").strip()
            password = input("Password: ").strip()

            user = CustomUser.objects.create_user(
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name
            )
            print(f"✅ Created new user: {user.email}")
        else:
            print("Aborted.")
            return

    # Enable CMS access
    if not user.allow_cms_login:
        user.allow_cms_login = True
        user.save()
        print("✅ Enabled CMS access")
    else:
        print("ℹ️  CMS access already enabled")

    # Assign Super Admin role
    super_admin_role = CMSRole.objects.get(slug='super_admin')
    user_role, created = UserCMSRole.objects.get_or_create(
        user=user,
        role=super_admin_role
    )

    if created:
        print("✅ Assigned Super Admin role")
    else:
        print("ℹ️  Super Admin role already assigned")

    print("\n🎉 Setup complete!")
    print(f"User: {user.email}")
    print(f"Roles: {', '.join([ur.role.display_name for ur in user.cms_roles.all()])}")
    print("\nLogin at: http://localhost:8000/dashboard/login/")


if __name__ == "__main__":
    try:
        create_super_admin()
    except KeyboardInterrupt:
        print("\n\nAborted by user.")
    except Exception as e:
        print(f"\n❌ Error: {e}")
        import traceback
        traceback.print_exc()
