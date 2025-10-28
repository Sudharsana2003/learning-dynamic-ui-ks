#!/bin/bash
# Setup PostHog Monitoring Tool
# Run this once to configure the monitoring script

set -e

echo "🚀 Setting up PostHog Monitoring Tool..."
echo ""

# Get project root
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$PROJECT_ROOT/backend"

# Make monitoring script executable
chmod +x "$BACKEND_DIR/monitor_posthog_metrics.py"
echo "✅ Made monitoring script executable"

# Check for PostHog project ID
if [ -z "$POSTHOG_PROJECT_ID" ]; then
    echo ""
    echo "⚠️  POSTHOG_PROJECT_ID environment variable not set"
    echo ""
    echo "To set it up:"
    echo "  1. Go to https://us.posthog.com"
    echo "  2. Navigate to your Kadhai Shorts project"
    echo "  3. Copy the project ID from the URL:"
    echo "     https://us.posthog.com/project/YOUR_PROJECT_ID/..."
    echo ""
    echo "  4. Add to your shell profile (~/.zshrc or ~/.bashrc):"
    echo "     export POSTHOG_PROJECT_ID='your_project_id_here'"
    echo ""
    read -p "Enter your PostHog Project ID now (or press Enter to skip): " PROJECT_ID
    
    if [ -n "$PROJECT_ID" ]; then
        export POSTHOG_PROJECT_ID="$PROJECT_ID"
        echo "✅ Project ID set for this session"
        echo ""
        echo "💡 To make it permanent, add this to ~/.zshrc:"
        echo "   export POSTHOG_PROJECT_ID='$PROJECT_ID'"
    fi
else
    echo "✅ PostHog Project ID already configured"
fi

echo ""
echo "🎉 Setup complete!"
echo ""
echo "📊 Run the monitoring tool:"
echo "   cd $BACKEND_DIR"
echo "   python monitor_posthog_metrics.py"
echo ""
echo "📚 For dashboard setup guide, see:"
echo "   $PROJECT_ROOT/POSTHOG_DASHBOARD_SETUP_GUIDE.md"
echo ""
