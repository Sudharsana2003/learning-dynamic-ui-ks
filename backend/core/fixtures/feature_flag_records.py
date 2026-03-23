"""
Default feature flags that will be auto-created in the database.

Add your feature flags here and run migrations to seed them:
    python manage.py migrate

Format:
    {
        "key": "feature_flag_key",           # Unique identifier
        "enabled": True/False,                # Whether feature is enabled
        "description": "What this controls",  # Human-readable description
        "scope": "global",                    # "global", "demo_only", or "non_demo"
        "allow_posthog_override": True/False  # Allow PostHog A/B testing
    }
"""

feature_flag_records = [
    {
        "key": "app_integrity_strict_mode",
        "enabled": False,
        "description": "When enabled, requires valid app integrity verification for OTP login.",
        "scope": "demo_only",
        "allow_posthog_override": True,
    },
    {
        "key": "enable_coin_system",
        "enabled": True,
        "description": (
            "Enable coin-based episode unlocking and purchases. "
            "When disabled, subscription-only model. "
            "Existing coin balances and unlocks are preserved."
        ),
        "scope": "global",
        "allow_posthog_override": False,
    },
    {
        "key": "enable_screenshot_protection",
        "enabled": False,
        "description": "Enable screenshot protection during video playback to prevent content piracy.",
        "scope": "global",
        "allow_posthog_override": True,
    },
    {
        "key": "enable_screenrecord_protection",
        "enabled": True,
        "description": "Enable screen recording protection during video playback to prevent content piracy.",
        "scope": "global",
        "allow_posthog_override": True,
    },
    {
        "key": "referral_system",
        "enabled": True,
        "description": "Enable or disable the referral system. When disabled, new referrals cannot be processed.",
        "scope": "global",
        "allow_posthog_override": False,
    },
    {
        "key": "enable_auto_reserved_show_notifications",
        "enabled": True,
        "description": (
            "Automatically send notifications to users when reserved shows are released. "
        ),
        "scope": "global",
        "allow_posthog_override": False,
    },
    {
        "key": "enable_auto_new_season_notifications",
        "enabled": True,
        "description": (
            "Automatically send notifications to users who are following a show when a new season is activated. "
            "Triggered only when a season's status changes from inactive to active (not during creation)."
        ),
        "scope": "global",
        "allow_posthog_override": False,
    },
    {
        "key": "enable_weekend_pass",
        "enabled": False,
        "description": (
            "Enable the weekend pass offering feature. "
            "When enabled, eligible non-subscribed users see the weekend pass offer "
            "on the home screen (Friday-Sunday). When disabled, the entire feature "
            "is hidden and purchase APIs return feature_disabled error."
        ),
        "scope": "global",
        "allow_posthog_override": False,
    },
    {
        "key": "enable_checkin_reminder_notifications",
        "enabled": False,
        "description": (
            "Enable daily check-in reminder push notifications. "
            "When enabled, users who haven't claimed their daily check-in "
            "receive a reminder at 6 PM IST via the active notification provider."
        ),
        "scope": "global",
        "allow_posthog_override": False,
    },
    {
        "key": "enable_hd_quality",
        "enabled": False,
        "description": (
            "Allow normal (non-subscribed) users to access 720p quality. "
            "When enabled, free users can select and stream at 720p without a subscription. "
            "When disabled, free users are capped at 480p and 720p/1080p require a membership."
        ),
        "scope": "global",
        "allow_posthog_override": False,
    },
]
