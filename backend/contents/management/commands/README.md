# Management Commands for Contents App

This README explains the purpose and usage of each custom Django management command in this directory.

| File Name                  | Purpose                                                                 | When to Use                                                                                 |
|----------------------------|------------------------------------------------------------------------|--------------------------------------------------------------------------------------------|
| load_test_media.py         | Loads test media data (shows, episodes, audio tracks, etc.) from fixture| Use for quickly populating the database with standard test/demo data for development/testing |
| manage_cloudflare_videos.py| Manages Cloudflare video uploads and status for episodes                | Use to generate upload URLs or refresh Cloudflare processing status for episodes            |
| populate_db.py             | Populates the database with randomly generated dummy data               | Use to create a fresh set of random test data for development or demo purposes              |
| sync_video_durations.py    | Syncs video durations from Cloudflare Stream to the database            | Use to update episode duration fields from Cloudflare, especially after new uploads         |

## Usage Examples

- To load standard test media data:
  ```bash
  python manage.py load_test_media [--reset]
  ```
- To generate Cloudflare upload URLs or refresh status:
  ```bash
  python manage.py manage_cloudflare_videos --generate-upload-urls
  python manage.py manage_cloudflare_videos --refresh-status
  ```
- To populate the database with random dummy data:
  ```bash
  python manage.py populate_db
  ```
- To sync video durations from Cloudflare:
  ```bash
  python manage.py sync_video_durations [--episode-id=ID] [--force] [--dry-run]
  ```

> Note: Use `--help` with any command for more options and details.
