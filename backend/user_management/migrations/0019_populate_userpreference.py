from django.db import migrations


def copy_preferences_forward(apps, schema_editor):
    """Copy preference values from CustomUser to UserPreference for all existing users."""
    CustomUser = apps.get_model("user_management", "CustomUser")
    UserPreference = apps.get_model("user_management", "UserPreference")

    batch = []
    for user in CustomUser.objects.all().iterator(chunk_size=1000):
        batch.append(
            UserPreference(
                user_id=user.pk,
                audio_language_id=user.audio_language_id,
                app_language_id=user.app_language_id,
                theme_preference=user.theme_preference,
                notifications_enabled=user.notifications_enabled,
                auto_unlock_enabled=user.auto_unlock_enabled,
            )
        )
        if len(batch) >= 1000:
            UserPreference.objects.bulk_create(batch, ignore_conflicts=True)
            batch = []
    if batch:
        UserPreference.objects.bulk_create(batch, ignore_conflicts=True)


def copy_preferences_reverse(apps, schema_editor):
    """Reverse: copy from UserPreference back to CustomUser."""
    UserPreference = apps.get_model("user_management", "UserPreference")
    CustomUser = apps.get_model("user_management", "CustomUser")

    for pref in UserPreference.objects.all().iterator(chunk_size=1000):
        CustomUser.objects.filter(pk=pref.user_id).update(
            audio_language_id=pref.audio_language_id,
            app_language_id=pref.app_language_id,
            theme_preference=pref.theme_preference,
            notifications_enabled=pref.notifications_enabled,
            auto_unlock_enabled=pref.auto_unlock_enabled,
        )


class Migration(migrations.Migration):
    dependencies = [
        ("user_management", "0018_userpreference"),
    ]

    operations = [
        migrations.RunPython(copy_preferences_forward, copy_preferences_reverse),
    ]
