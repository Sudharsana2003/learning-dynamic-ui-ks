#!/usr/bin/env python
"""
Test script for URL-based video upload to Cloudflare Stream.
Tests the upload_from_url functionality without requiring a Django server.
"""

from contents.models import Episode
from contents.cloudflare_utils import CloudflareStreamClient
import os
import sys
import django
import argparse

# Setup Django
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
django.setup()


def test_url_upload(video_url: str, episode_id: int):
    """
    Test uploading a video from a public URL.

    Args:
        video_url: Public URL to the video file
        episode_id: Episode ID to associate with the video
    """
    print(f"\n{'='*70}")
    print(f"Testing URL Upload for Episode {episode_id}")
    print(f"{'='*70}\n")

    # Get episode
    try:
        episode = Episode.objects.get(id=episode_id)
        print(f"✓ Found episode: {episode.title} (Episode {episode.episode_number})")
    except Episode.DoesNotExist:
        print(f"✗ Episode {episode_id} not found!")
        return False

    # Initialize Cloudflare client
    print("\n→ Initializing Cloudflare Stream client...")
    client = CloudflareStreamClient()
    print("✓ Client initialized")

    # Prepare metadata
    metadata = {
        'episode_id': str(episode.id),
        'episode_number': str(episode.episode_number),
        'source': 'url_upload_test',
        'source_url': video_url
    }

    if episode.show:
        metadata['show_id'] = str(episode.show.id)
        metadata['show_title'] = episode.show.title
        print(f"✓ Associated with show: {episode.show.title}")

    # Upload from URL
    print(f"\n→ Uploading from URL: {video_url}")
    print("   (Cloudflare will download the video from this URL)")

    response = client.upload_from_url(
        video_url=video_url,
        metadata=metadata,
        require_signed_urls=True
    )

    if response.success:
        video_id = response.data['video_id']
        status = response.data.get('status', 'queued')

        print(f"\n{'='*70}")
        print(f"✓ Upload Initiated Successfully!")
        print(f"{'='*70}")
        print(f"Video ID: {video_id}")
        print(f"Status: {status}")
        print(f"\n→ Updating episode with video ID...")

        # Update episode
        episode.cloudflare_video_id = video_id
        episode.processing_status = 'queued'
        episode.save(update_fields=['cloudflare_video_id', 'processing_status'])

        print(f"✓ Episode updated successfully")
        print(f"\n{'='*70}")
        print(f"Next Steps:")
        print(f"{'='*70}")
        print(f"1. Cloudflare is now downloading the video from the URL")
        print(f"2. Check processing status in admin dashboard or use:")
        print(f"   python manage.py check_video_status {episode_id}")
        print(f"3. Video will be available when status changes to 'ready'")
        print(f"{'='*70}\n")

        return True
    else:
        print(f"\n{'='*70}")
        print(f"✗ Upload Failed!")
        print(f"{'='*70}")
        print(f"Error: {response.error}")
        print(f"{'='*70}\n")
        return False


def main():
    parser = argparse.ArgumentParser(
        description='Test URL-based video upload to Cloudflare Stream',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Test with a public video URL
  python test_url_upload.py --url "https://example.com/video.mp4" --episode-id 123
  
  # Test with Google Drive URL (must be public)
  python test_url_upload.py --url "https://drive.google.com/uc?id=FILE_ID" --episode-id 123

Notes:
  - URL must be publicly accessible (no authentication required)
  - Google Drive links must be converted to direct download URLs
  - Cloudflare handles the download asynchronously
  - Video processing starts automatically after download completes
        """
    )

    parser.add_argument('--url', required=True, help='Public URL to the video file')
    parser.add_argument('--episode-id', type=int, required=True,
                        help='Episode ID to update')

    args = parser.parse_args()

    # Run the test
    success = test_url_upload(args.url, args.episode_id)

    sys.exit(0 if success else 1)


if __name__ == '__main__':
    main()
