from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("otp", "0002_otpsettings_supported_country_codes"),
    ]

    operations = [
        migrations.AlterField(
            model_name="otpsettings",
            name="provider",
            field=models.CharField(
                choices=[
                    ("message_central", "Message Central"),
                    ("twilio_verify", "Twilio Verify"),
                ],
                default="message_central",
                help_text="SMS provider used for the initial OTP send",
                max_length=50,
            ),
        ),
        migrations.AddField(
            model_name="otpsettings",
            name="resend_provider",
            field=models.CharField(
                choices=[
                    ("message_central", "Message Central"),
                    ("twilio_verify", "Twilio Verify"),
                ],
                default="message_central",
                help_text="SMS provider used when the user requests an OTP resend",
                max_length=50,
            ),
        ),
    ]
