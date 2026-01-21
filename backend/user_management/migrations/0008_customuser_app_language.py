import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("language", "0001_initial"),
        ("user_management", "0007_loginhistory_app_build_number_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="customuser",
            name="app_language",
            field=models.ForeignKey(
                blank=True,
                help_text="Preferred app interface (UI) language separate from audio playback language",
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="ui_preferred_by_users",
                to="language.language",
            ),
        ),
    ]
