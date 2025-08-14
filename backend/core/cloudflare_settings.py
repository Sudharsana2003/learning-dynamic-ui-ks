# Cloudflare Stream Security Settings
# Add these to your Django settings.py

# Stream Security Configuration
CLOUDFLARE_STREAM_SECURITY = {
    # Signed URL settings
    "default_ttl": 1800,  # 30 minutes in seconds
    "max_ttl": 3600,  # Maximum 1 hour
    # Geographic restrictions
    "allowed_countries": ["US", "CA", "GB", "AU", "IN"],  # Add your target countries
    # IP range restrictions (optional)
    "blocked_ip_ranges": [
        # Add any IP ranges to block
        # Example: '192.168.1.0/24'
    ],
    # WAF-like protection
    "require_referer": True,  # Require valid referer header
    "allowed_referers": ["https://yourdomain.com", "https://www.yourdomain.com"],
    # User agent validation
    "require_user_agent": True,
    "blocked_user_agents": ["bot", "crawler", "spider", "scraper"],
    # Hotlink protection
    "require_signed_urls": True,  # Enforce signed URLs globally
    "log_access_attempts": True,  # Enable audit logging
}

# Stream Upload Configuration
CLOUDFLARE_STREAM_UPLOAD = {
    "max_file_size": 2 * 1024 * 1024 * 1024,  # 2GB
    "allowed_video_formats": ["mp4", "avi", "mov", "wmv", "flv", "webm", "mkv"],
    # Upload security
    "require_authentication": True,
    "watermark_enabled": True,  # Add watermark for copyright protection
    "thumbnail_timestamp": 1,  # Seconds into video for thumbnail
}

# Content Protection Settings
CLOUDFLARE_STREAM_PROTECTION = {
    # DRM settings (for premium content)
    "enable_drm": False,  # Set to True for premium content
    # Download prevention
    "disable_download": True,
    "disable_right_click": True,
    # Access controls
    "concurrent_stream_limit": 3,  # Max simultaneous streams per user
    "device_limit": 5,  # Max registered devices per user
    # Quality controls
    "adaptive_bitrate": True,  # Enable adaptive streaming
    "max_resolution": "1080p",  # Maximum stream quality
}

# Audit and Monitoring
CLOUDFLARE_STREAM_MONITORING = {
    "enable_analytics": True,
    "track_view_duration": True,
    "track_completion_rate": True,
    "enable_error_tracking": True,
    # Alert thresholds
    "failed_requests_threshold": 100,  # Alert after N failed requests
    "unusual_traffic_multiplier": 3,  # Alert if traffic is 3x normal
}
