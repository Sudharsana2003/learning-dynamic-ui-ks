from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("otp", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="otpsettings",
            name="supported_country_codes",
            field=models.TextField(
                default="254,233,91,27",
                help_text=(
                    "Comma-separated country codes used to parse E.164 phone numbers "
                    "(e.g. '91,254,233,27'). Longer codes must come first to match correctly. "
                    "Only applies when the phone number starts with '+'."
                ),
            ),
        ),
    ]
