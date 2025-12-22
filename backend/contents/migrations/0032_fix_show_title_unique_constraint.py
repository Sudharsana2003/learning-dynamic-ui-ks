# Generated manually on 2025-12-19
# Fixes unique constraint on Show.title - only main field should be unique,
# translation fields (title_en, title_ta, etc.) should NOT be unique to allow
# NULL/empty translations without conflicts.

from django.db import migrations, models


def convert_empty_strings_to_null(apps, schema_editor):
    """
    Converts empty string translations to NULL before removing UNIQUE constraint.
    This prevents duplicate empty string conflicts during SQLite table rebuild.
    """
    Show = apps.get_model('contents', 'Show')
    for lang in ['en', 'ta', 'te', 'kn', 'ml']:
        field_name = f'title_{lang}'
        Show.objects.filter(**{field_name: ''}).update(**{field_name: None})


def convert_null_to_empty_strings(apps, schema_editor):
    """Reverse operation: convert NULLs back to empty strings."""
    Show = apps.get_model('contents', 'Show')
    for lang in ['en', 'ta', 'te', 'kn', 'ml']:
        field_name = f'title_{lang}'
        Show.objects.filter(**{f'{field_name}__isnull': True}).update(**{field_name: ''})


class Migration(migrations.Migration):

    dependencies = [
        ('contents', '0031_episode_bunny_processing_status_en_and_more'),
    ]

    operations = [
        # Step 1: Convert empty strings to NULL to avoid duplicate conflicts
        migrations.RunPython(
            convert_empty_strings_to_null,
            convert_null_to_empty_strings,
        ),
        # Step 2: Main title field - keep unique=True (enforces unique show names)
        migrations.AlterField(
            model_name='show',
            name='title',
            field=models.CharField(max_length=255, unique=True),
        ),
        # Step 3: Translation fields - NO unique constraint (allows NULL/empty)
        migrations.AlterField(
            model_name='show',
            name='title_en',
            field=models.CharField(max_length=255, null=True),
        ),
        migrations.AlterField(
            model_name='show',
            name='title_ta',
            field=models.CharField(max_length=255, null=True),
        ),
        migrations.AlterField(
            model_name='show',
            name='title_te',
            field=models.CharField(max_length=255, null=True),
        ),
        migrations.AlterField(
            model_name='show',
            name='title_kn',
            field=models.CharField(max_length=255, null=True),
        ),
        migrations.AlterField(
            model_name='show',
            name='title_ml',
            field=models.CharField(max_length=255, null=True),
        ),
    ]
