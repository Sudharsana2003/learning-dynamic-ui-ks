#!/usr/bin/env python3
"""
PostHog Metrics Monitor
Fetches and displays key metrics from PostHog API

Usage:
    python monitor_posthog_metrics.py
    python monitor_posthog_metrics.py --metric completion_rate
    python monitor_posthog_metrics.py --dashboard all
"""

import argparse
import os
import sys
from datetime import datetime, timedelta
from typing import Dict, Optional

import requests

# PostHog Configuration
POSTHOG_API_KEY = os.getenv(
    "POSTHOG_API_KEY", "phc_vHCIpDblReR6000BnvPNS2EeEDsSXSYNWF7WWuR2cPA"
)
POSTHOG_HOST = os.getenv("POSTHOG_HOST", "https://us.i.posthog.com")
PROJECT_ID = os.getenv("POSTHOG_PROJECT_ID", "")  # Get from PostHog dashboard URL


class PostHogMetrics:
    def __init__(self, api_key: str, host: str, project_id: str):
        self.api_key = api_key
        self.host = host.rstrip("/")
        self.project_id = project_id
        self.headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }

    def query_insights(self, params: Dict) -> Dict:
        """Query PostHog insights API"""
        url = f"{self.host}/api/projects/{self.project_id}/insights/trend/"
        response = requests.post(url, headers=self.headers, json=params)
        response.raise_for_status()
        return response.json()

    def get_video_completion_rate(self, days: int = 7) -> float:
        """Calculate video completion rate"""
        date_from = (datetime.now() - timedelta(days=days)).isoformat()

        # Get video starts
        starts_params = {
            "events": [{"id": "video_play_started"}],
            "date_from": date_from,
            "interval": "day",
        }
        starts = self.query_insights(starts_params)
        total_starts = sum(starts.get("result", []))

        # Get video completions
        completions_params = {
            "events": [{"id": "video_completed"}],
            "date_from": date_from,
            "interval": "day",
        }
        completions = self.query_insights(completions_params)
        total_completions = sum(completions.get("result", []))

        if total_starts == 0:
            return 0.0

        return (total_completions / total_starts) * 100

    def get_error_rate(self, days: int = 1) -> Dict:
        """Get error rate per DAU"""
        date_from = (datetime.now() - timedelta(days=days)).isoformat()

        # Get total errors
        errors_params = {
            "events": [{"id": "error_occurred"}],
            "date_from": date_from,
            "interval": "day",
        }
        errors = self.query_insights(errors_params)
        total_errors = sum(errors.get("result", []))

        # Get DAU
        dau_params = {
            "events": [{"id": "user_logged_in_mobile"}],
            "date_from": date_from,
            "interval": "day",
            "aggregate": "unique_users",
        }
        dau = self.query_insights(dau_params)
        total_users = sum(dau.get("result", []))

        if total_users == 0:
            return {"errors": total_errors, "users": 0, "rate": 0}

        return {
            "errors": total_errors,
            "users": total_users,
            "rate": total_errors / total_users,
        }

    def get_monetization_funnel(self, days: int = 7) -> Dict:
        """Get unlock conversion funnel"""
        date_from = (datetime.now() - timedelta(days=days)).isoformat()

        # Video views (locked episodes)
        views_params = {
            "events": [
                {
                    "id": "$pageview",
                    "properties": [{"key": "screen_name", "value": "Video"}],
                }
            ],
            "date_from": date_from,
        }
        views = self.query_insights(views_params)
        total_views = sum(views.get("result", []))

        # Buy modal opens
        modal_params = {
            "events": [{"id": "buy_coins_modal_opened"}],
            "date_from": date_from,
        }
        modals = self.query_insights(modal_params)
        total_modals = sum(modals.get("result", []))

        # Unlocks
        unlocks_params = {
            "events": [{"id": "episode_unlocked_mobile"}],
            "date_from": date_from,
        }
        unlocks = self.query_insights(unlocks_params)
        total_unlocks = sum(unlocks.get("result", []))

        return {
            "views": total_views,
            "modal_opens": total_modals,
            "unlocks": total_unlocks,
            "view_to_modal": (
                (total_modals / total_views * 100) if total_views > 0 else 0
            ),
            "modal_to_unlock": (
                (total_unlocks / total_modals * 100) if total_modals > 0 else 0
            ),
            "view_to_unlock": (
                (total_unlocks / total_views * 100) if total_views > 0 else 0
            ),
        }

    def get_platform_comparison(self, days: int = 7) -> Dict:
        """Compare iOS vs Android metrics"""
        date_from = (datetime.now() - timedelta(days=days)).isoformat()

        # DAU by platform
        dau_params = {
            "events": [{"id": "user_logged_in_mobile"}],
            "date_from": date_from,
            "breakdown": "platform",
            "aggregate": "unique_users",
        }
        dau = self.query_insights(dau_params)

        # Errors by platform
        errors_params = {
            "events": [{"id": "error_occurred"}],
            "date_from": date_from,
            "breakdown": "platform",
        }
        errors = self.query_insights(errors_params)

        return {"dau": dau.get("result", {}), "errors": errors.get("result", {})}


def print_header(title: str):
    """Print formatted header"""
    print("\n" + "=" * 70)
    print(f"  {title}")
    print("=" * 70)


def print_metric(
    name: str,
    value: any,
    unit: str = "",
    target: Optional[float] = None,
    good_above: bool = True,
):
    """Print formatted metric with status indicator"""
    status = "✅"
    if target is not None:
        if good_above:
            status = "✅" if value >= target else "❌"
        else:
            status = "✅" if value <= target else "❌"

    print(
        f"{status} {name}: {value:.2f}{unit}"
        + (f" (target: {target}{unit})" if target else "")
    )


def monitor_key_metrics(api_key: str, host: str, project_id: str):
    """Monitor and display key metrics"""
    if not project_id:
        print("❌ Error: POSTHOG_PROJECT_ID environment variable not set")
        print("   Get your project ID from PostHog dashboard URL:")
        print("   https://us.posthog.com/project/YOUR_PROJECT_ID/...")
        sys.exit(1)

    metrics = PostHogMetrics(api_key, host, project_id)

    print_header("📊 Kadhai Shorts - Key Metrics Dashboard")
    print(f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print("Data from last 7 days")

    # Video Completion Rate
    print_header("🎬 Video Completion Rate")
    try:
        completion_rate = metrics.get_video_completion_rate(days=7)
        print_metric(
            "Completion Rate", completion_rate, "%", target=60.0, good_above=True
        )
    except Exception as e:
        print(f"❌ Error fetching completion rate: {e}")

    # Error Rate
    print_header("🚨 Error Rate")
    try:
        error_data = metrics.get_error_rate(days=1)
        print(f"Total Errors: {error_data['errors']}")
        print(f"Active Users: {error_data['users']}")
        print_metric(
            "Errors per User", error_data["rate"], "", target=0.05, good_above=False
        )
    except Exception as e:
        print(f"❌ Error fetching error rate: {e}")

    # Monetization Funnel
    print_header("💰 Monetization Funnel")
    try:
        funnel = metrics.get_monetization_funnel(days=7)
        print(f"Total Video Views: {funnel['views']}")
        print(f"Buy Modal Opens: {funnel['modal_opens']}")
        print(f"Episode Unlocks: {funnel['unlocks']}")
        print("\nConversion Rates:")
        print_metric("  View → Modal", funnel["view_to_modal"], "%")
        print_metric("  Modal → Unlock", funnel["modal_to_unlock"], "%")
        print_metric(
            "  View → Unlock (Overall)",
            funnel["view_to_unlock"],
            "%",
            target=15.0,
            good_above=True,
        )
    except Exception as e:
        print(f"❌ Error fetching monetization funnel: {e}")

    # Platform Comparison
    print_header("📱 Platform Comparison")
    try:
        platform_data = metrics.get_platform_comparison(days=7)
        print("\nDaily Active Users:")
        for platform, count in platform_data["dau"].items():
            print(f"  {platform}: {count}")

        print("\nErrors:")
        for platform, count in platform_data["errors"].items():
            print(f"  {platform}: {count}")
    except Exception as e:
        print(f"❌ Error fetching platform comparison: {e}")

    print("\n" + "=" * 70)
    print("✅ Metrics fetch complete!")
    print("\n💡 To view detailed dashboards, visit:")
    print(f"   {host}/project/{project_id}/dashboard")
    print("=" * 70 + "\n")


def main():
    parser = argparse.ArgumentParser(
        description="Monitor PostHog metrics for Kadhai Shorts",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python monitor_posthog_metrics.py
  python monitor_posthog_metrics.py --days 30

Environment Variables:
  POSTHOG_PROJECT_ID    Your PostHog project ID (required)
  POSTHOG_API_KEY       Your PostHog API key (optional, uses default)
  POSTHOG_HOST          PostHog host URL (optional, defaults to US region)
""",
    )

    parser.add_argument(
        "--days", type=int, default=7, help="Number of days to analyze (default: 7)"
    )

    parser.add_argument(
        "--project-id", type=str, help="PostHog project ID (overrides env var)"
    )

    args = parser.parse_args()

    # Get configuration
    project_id = args.project_id or os.getenv("POSTHOG_PROJECT_ID", "")

    try:
        monitor_key_metrics(POSTHOG_API_KEY, POSTHOG_HOST, project_id)
    except KeyboardInterrupt:
        print("\n\n⚠️  Monitoring interrupted by user")
        sys.exit(0)
    except Exception as e:
        print(f"\n❌ Error: {e}")
        print("\nTroubleshooting:")
        print("1. Verify POSTHOG_PROJECT_ID is set correctly")
        print("2. Check your PostHog API key permissions")
        print("3. Ensure you have internet connectivity")
        print(f"4. Visit {POSTHOG_HOST} to verify project access")
        sys.exit(1)


if __name__ == "__main__":
    main()
