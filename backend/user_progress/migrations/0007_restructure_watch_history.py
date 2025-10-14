# Generated manually for restructuring watch history models

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('contents', '0019_remove_episodeaudiotrack_track_label_and_more'),
        ('user_progress', '0006_remove_watch_history_unique_constraint'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # Step 1: Drop the old VideoWatchHistory model completely
        migrations.DeleteModel(
            name='VideoWatchHistory',
        ),

        # Step 2: Create the new VideoWatchHistory model for analytics
        migrations.CreateModel(
            name='VideoWatchHistory',
            fields=[
                ('id', models.BigAutoField(auto_created=True,
                 primary_key=True, serialize=False, verbose_name='ID')),
                ('session_start', models.DateTimeField(auto_now_add=True)),
                ('session_end', models.DateTimeField(blank=True, null=True)),
                ('watch_duration_seconds', models.FloatField(default=0)),
                ('position_reached', models.FloatField(default=0)),
                ('total_video_duration', models.FloatField(default=0)),
                ('completion_percentage', models.FloatField(default=0)),
                ('device_type', models.CharField(blank=True, default='mobile', max_length=20)),
                ('device_id', models.CharField(blank=True, max_length=100)),
                ('session_id', models.CharField(blank=True, max_length=100)),
                ('quality_watched', models.CharField(blank=True, max_length=10)),
                ('bandwidth_used_mb', models.FloatField(blank=True, null=True)),
                ('episode', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE,
                 related_name='watch_history', to='contents.episode')),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE,
                 related_name='watch_history', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'ordering': ['-session_start'],
                'indexes': [
                    models.Index(fields=['user', '-session_start'],
                                 name='user_progre_user_id_session_idx'),
                    models.Index(fields=['episode', '-session_start'],
                                 name='user_progre_episode_session_idx'),
                    models.Index(fields=['user', 'episode', '-session_start'],
                                 name='user_progre_user_ep_session_idx'),
                    models.Index(fields=['session_start'],
                                 name='user_progre_session_start_idx'),
                    models.Index(fields=['user', 'session_start'],
                                 name='user_progre_user_session_start_idx'),
                ],
            },
        ),

        # Step 3: Create the new EpisodeResumeState model for continue watching
        migrations.CreateModel(
            name='EpisodeResumeState',
            fields=[
                ('id', models.BigAutoField(auto_created=True,
                 primary_key=True, serialize=False, verbose_name='ID')),
                ('resume_position_seconds', models.FloatField(default=0)),
                ('total_duration_seconds', models.FloatField(default=0)),
                ('watch_percentage', models.FloatField(default=0)),
                ('is_completed', models.BooleanField(default=False)),
                ('last_watched_at', models.DateTimeField(auto_now=True)),
                ('first_watched_at', models.DateTimeField(auto_now_add=True)),
                ('total_watch_count', models.PositiveIntegerField(default=1)),
                ('last_device_type', models.CharField(
                    blank=True, default='mobile', max_length=20)),
                ('last_device_id', models.CharField(blank=True, max_length=100)),
                ('episode', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE,
                 related_name='resume_states', to='contents.episode')),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE,
                 related_name='resume_states', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'ordering': ['-last_watched_at'],
                'indexes': [
                    models.Index(fields=['user', '-last_watched_at'],
                                 name='user_progre_user_last_watched_idx'),
                    models.Index(fields=[
                                 'user', 'watch_percentage', '-last_watched_at'], name='user_progre_user_percentage_idx'),
                    models.Index(fields=[
                                 'user', 'is_completed', '-last_watched_at'], name='user_progre_user_completed_idx'),
                ],
                'unique_together': {('user', 'episode')},
            },
        ),
    ]
