from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="OTPSettings",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                (
                    "provider",
                    models.CharField(
                        choices=[
                            ("message_central", "Message Central"),
                            ("twilio_verify", "Twilio Verify"),
                        ],
                        default="message_central",
                        help_text="Active OTP provider for all SMS send/verify operations",
                        max_length=50,
                    ),
                ),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={
                "verbose_name": "OTP Settings",
                "verbose_name_plural": "OTP Settings",
            },
        ),
    ]
