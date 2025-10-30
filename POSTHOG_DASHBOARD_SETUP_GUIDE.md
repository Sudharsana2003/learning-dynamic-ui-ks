# PostHog Dashboard Setup Guide

## 🎯 Quick Start

This guide walks you through creating 7 production-ready dashboards in PostHog to monitor your Kadhai Shorts app.

**Time Required**: ~30 minutes  
**PostHog Dashboard**: https://us.posthog.com/project/YOUR_PROJECT_ID/dashboard

---

## Dashboard 1: User Engagement 📱

**Purpose**: Monitor daily active users, screen views, and session patterns

### Insights to Create:

1. **Daily Active Users (DAU)**
   - Type: Trends
   - Event: `user_logged_in_mobile`
   - Aggregation: Unique users
   - Interval: Day
   - Visualization: Line chart

2. **Screen Views Breakdown**
   - Type: Trends
   - Events: All screen_view events
   - Filter by property: `screen_name`
   - Aggregation: Total count
   - Visualization: Pie chart
   - Breakdown: `screen_name`

3. **Login Rate Trend**
   - Type: Trends
   - Event: `user_logged_in_mobile`
   - Aggregation: Total count
   - Interval: Day
   - Visualization: Line chart

4. **Most Visited Screens**
   - Type: Trends
   - Event: Custom event with screen_view
   - Aggregation: Total count
   - Breakdown: `screen_name`
   - Visualization: Bar chart
   - Sort: Descending

5. **Platform Distribution**
   - Type: Trends
   - Event: `user_logged_in_mobile`
   - Breakdown: `platform`
   - Visualization: Pie chart

**Dashboard Layout**: 2 columns
- Row 1: DAU (full width)
- Row 2: Screen Views Breakdown (left) + Platform Distribution (right)
- Row 3: Login Rate Trend (left) + Most Visited Screens (right)

---

## Dashboard 2: Video Analytics 🎬

**Purpose**: Track video performance, completion rates, and engagement

### Insights to Create:

1. **Video Completion Rate**
   - Type: Funnel
   - Steps:
     1. `video_play_started`
     2. `video_completed`
   - Interval: Day
   - Show conversion rate
   - Visualization: Funnel

2. **Average Watch Percentage**
   - Type: Trends
   - Event: `video_paused`
   - Aggregation: Average of `watch_percentage`
   - Interval: Day
   - Visualization: Line chart

3. **Videos Started vs Completed**
   - Type: Trends
   - Events:
     - `video_play_started` (count)
     - `video_completed` (count)
   - Aggregation: Total count
   - Interval: Day
   - Visualization: Line chart (multiple series)

4. **Seek Behavior Analysis**
   - Type: Trends
   - Event: `video_seeked`
   - Breakdown: `seek_direction`
   - Aggregation: Total count
   - Visualization: Bar chart

5. **Quality Preferences**
   - Type: Trends
   - Event: `video_quality_changed`
   - Breakdown: `new_quality`
   - Aggregation: Total count
   - Visualization: Pie chart

6. **Video Loading Success Rate**
   - Type: Formula
   - Formula: `(total_plays - video_errors) / total_plays * 100`
   - Events:
     - A: `video_play_started` (count)
     - B: `video_loading_error` (count)
   - Visualization: Number with trend

**Dashboard Layout**: 2 columns
- Row 1: Completion Rate Funnel (full width)
- Row 2: Videos Started vs Completed (full width)
- Row 3: Average Watch % (left) + Loading Success Rate (right)
- Row 4: Seek Behavior (left) + Quality Preferences (right)

---

## Dashboard 3: Monetization 💰

**Purpose**: Track revenue, conversion funnel, and coin economics

### Insights to Create:

1. **Unlock Conversion Funnel**
   - Type: Funnel
   - Steps:
     1. Video screen view (with `is_locked = true`)
     2. `buy_coins_modal_opened`
     3. `episode_unlocked_mobile`
   - Show conversion rate at each step
   - Visualization: Funnel

2. **Daily Unlocks & Revenue**
   - Type: Trends
   - Event: `episode_unlocked_mobile`
   - Aggregation: Sum of `coin_cost`
   - Interval: Day
   - Visualization: Bar chart

3. **Buy Coins Modal Conversion**
   - Type: Funnel
   - Steps:
     1. `buy_coins_modal_opened`
     2. `coins_purchased` (backend event)
   - Show conversion rate
   - Visualization: Funnel

4. **Average Coin Shortage**
   - Type: Trends
   - Event: `buy_coins_modal_opened`
   - Aggregation: Average of `shortage`
   - Interval: Day
   - Visualization: Number with trend

5. **Unlock Method Distribution**
   - Type: Trends
   - Event: `episode_unlocked_mobile`
   - Breakdown: `unlock_method`
   - Visualization: Pie chart

6. **Episode Unlock Rate by Balance**
   - Type: Trends
   - Event: `episode_unlocked_mobile`
   - Breakdown: `remaining_balance` (binned: 0-50, 51-100, 101-200, 200+)
   - Visualization: Bar chart

**Dashboard Layout**: 2 columns
- Row 1: Unlock Conversion Funnel (full width)
- Row 2: Daily Unlocks & Revenue (full width)
- Row 3: Buy Coins Modal Conversion (left) + Average Shortage (right)
- Row 4: Unlock Method Distribution (left) + Unlock by Balance (right)

---

## Dashboard 4: Search & Discovery 🔍

**Purpose**: Monitor search usage, popular queries, and discovery patterns

### Insights to Create:

1. **Daily Search Volume**
   - Type: Trends
   - Event: `search_performed`
   - Aggregation: Total count
   - Interval: Day
   - Visualization: Line chart

2. **Search Success Rate**
   - Type: Formula
   - Formula: `(searches_with_results / total_searches) * 100`
   - Events:
     - A: `search_performed` where `has_results = true`
     - B: `search_performed` (total)
   - Visualization: Number with trend

3. **Top Search Queries**
   - Type: Trends
   - Event: `search_performed`
   - Breakdown: `query`
   - Aggregation: Total count
   - Sort: Descending
   - Limit: Top 10
   - Visualization: Table

4. **Average Results per Search**
   - Type: Trends
   - Event: `search_performed`
   - Aggregation: Average of `results_count`
   - Interval: Day
   - Visualization: Line chart

5. **Deep Link Episode Views**
   - Type: Trends
   - Event: `episode_detail_viewed`
   - Filter: `entry_point = 'deep_link'`
   - Aggregation: Total count
   - Interval: Day
   - Visualization: Bar chart

6. **Search to Video Conversion**
   - Type: Funnel
   - Steps:
     1. `search_performed`
     2. Video screen view
     3. `video_play_started`
   - Visualization: Funnel

**Dashboard Layout**: 2 columns
- Row 1: Daily Search Volume (left) + Search Success Rate (right)
- Row 2: Search to Video Conversion (full width)
- Row 3: Top Search Queries (full width)
- Row 4: Average Results (left) + Deep Link Views (right)

---

## Dashboard 5: Platform Comparison 📊

**Purpose**: Compare iOS vs Android usage, performance, and issues

### Insights to Create:

1. **DAU by Platform**
   - Type: Trends
   - Event: `user_logged_in_mobile`
   - Breakdown: `platform`
   - Aggregation: Unique users
   - Interval: Day
   - Visualization: Stacked area chart

2. **Video Completion Rate by Platform**
   - Type: Funnel
   - Steps:
     1. `video_play_started`
     2. `video_completed`
   - Breakdown: `platform`
   - Visualization: Horizontal funnel (side by side)

3. **Error Rate by Platform**
   - Type: Trends
   - Event: `error_occurred`
   - Breakdown: `platform`
   - Aggregation: Total count
   - Interval: Day
   - Visualization: Line chart (multiple series)

4. **Quality Preferences by Platform**
   - Type: Trends
   - Event: `video_quality_changed`
   - Breakdown: `new_quality` AND `platform`
   - Visualization: Stacked bar chart

5. **Unlock Conversion by Platform**
   - Type: Formula
   - Formula: `(unlocks / video_views) * 100`
   - Events:
     - A: `episode_unlocked_mobile` by platform
     - B: Video screen views by platform
   - Breakdown: `platform`
   - Visualization: Bar chart

6. **Feature Adoption by Platform**
   - Type: Trends
   - Events:
     - `video_quality_changed`
     - `video_language_changed`
     - `video_seeked`
   - Breakdown: `platform`
   - Visualization: Grouped bar chart

**Dashboard Layout**: 2 columns
- Row 1: DAU by Platform (full width)
- Row 2: Video Completion by Platform (left) + Error Rate by Platform (right)
- Row 3: Quality Preferences by Platform (full width)
- Row 4: Unlock Conversion (left) + Feature Adoption (right)

---

## Dashboard 6: App Health 🚨

**Purpose**: Monitor errors, failures, and app stability

### Insights to Create:

1. **Error Rate Trend**
   - Type: Trends
   - Event: `error_occurred`
   - Aggregation: Total count
   - Interval: Hour (for real-time monitoring)
   - Visualization: Line chart
   - Alert: Set threshold for spike detection

2. **Error Breakdown by Type**
   - Type: Trends
   - Event: `error_occurred`
   - Breakdown: `error_type`
   - Aggregation: Total count
   - Visualization: Pie chart

3. **Network Error Frequency**
   - Type: Trends
   - Event: `network_error_occurred`
   - Aggregation: Total count
   - Interval: Hour
   - Visualization: Bar chart

4. **Video Loading Success Rate**
   - Type: Formula
   - Formula: `((total_views - loading_errors) / total_views) * 100`
   - Events:
     - A: Video screen view
     - B: `video_loading_error`
   - Visualization: Number with trend (target: >99%)

5. **Top Error Contexts**
   - Type: Trends
   - Event: `error_occurred`
   - Breakdown: `error_context`
   - Aggregation: Total count
   - Sort: Descending
   - Limit: Top 10
   - Visualization: Table

6. **Error Recovery Rate**
   - Type: Trends
   - Event: `network_error_occurred`
   - Filter: `has_retry = true`
   - Aggregation: Percentage
   - Visualization: Number

7. **Errors per Active User**
   - Type: Formula
   - Formula: `errors / dau`
   - Events:
     - A: `error_occurred` (count)
     - B: `user_logged_in_mobile` (unique users)
   - Visualization: Number (target: <0.1)

**Dashboard Layout**: 2 columns
- Row 1: Error Rate Trend (full width)
- Row 2: Video Loading Success (left) + Errors per User (right)
- Row 3: Error Breakdown by Type (left) + Network Error Frequency (right)
- Row 4: Top Error Contexts (full width)
- Row 5: Error Recovery Rate (centered)

---

## Dashboard 7: User Preferences ⚙️

**Purpose**: Track settings, preferences, and user customization

### Insights to Create:

1. **Notification Opt-in Rate**
   - Type: Formula
   - Formula: `(enabled / total_settings_views) * 100`
   - Events:
     - A: `notification_preference_changed` where `enabled = true`
     - B: Settings screen view
   - Visualization: Number (target: >70%)

2. **Language Distribution**
   - Type: Trends
   - Event: `video_language_changed`
   - Breakdown: `new_language`
   - Aggregation: Total count
   - Visualization: Pie chart

3. **Settings Engagement**
   - Type: Trends
   - Event: Settings screen view
   - Aggregation: Total count
   - Interval: Day
   - Visualization: Bar chart

4. **Cache Clear Frequency**
   - Type: Trends
   - Event: `cache_cleared`
   - Aggregation: Total count
   - Interval: Week
   - Visualization: Line chart

5. **Average Cache Size**
   - Type: Trends
   - Event: `cache_cleared`
   - Aggregation: Average of `previous_size` (converted to MB)
   - Interval: Day
   - Visualization: Number with trend

6. **My List Management**
   - Type: Trends
   - Events:
     - `episodes_removed_from_mylist`
     - `shows_removed_from_reserved`
     - `watch_history_deleted`
   - Aggregation: Total count
   - Interval: Day
   - Visualization: Stacked bar chart

**Dashboard Layout**: 2 columns
- Row 1: Notification Opt-in Rate (left) + Settings Engagement (right)
- Row 2: Language Distribution (left) + Cache Clear Frequency (right)
- Row 3: My List Management (full width)
- Row 4: Average Cache Size (centered)

---

## 🎯 Key Metrics to Monitor Daily

### Critical Metrics (Check Every Day)

1. **Daily Active Users (DAU)**
   - Target: Growing week-over-week
   - Alert if: Drops >20% day-over-day

2. **Video Completion Rate**
   - Target: >60%
   - Alert if: Drops below 50%

3. **Error Rate**
   - Target: <0.05 errors per user
   - Alert if: >0.1 errors per user

4. **Unlock Conversion Rate**
   - Target: >15% (video view → unlock)
   - Alert if: Drops below 10%

### Weekly Review Metrics

1. **Search Success Rate**: Target >85%
2. **Video Loading Success**: Target >99%
3. **Platform Balance**: iOS vs Android within 60/40 ratio
4. **Notification Opt-in**: Target >70%

---

## 📊 Setting Up Alerts

For each critical metric, set up alerts:

1. Go to Insight → Click "..." → "Set Alert"
2. Configure:
   - **Condition**: Value drops/increases by threshold
   - **Threshold**: Based on targets above
   - **Recipients**: Your email/Slack
   - **Frequency**: Immediate for critical, daily digest for others

### Recommended Alerts:

1. **Error Spike Alert**
   - Metric: Total errors
   - Condition: Increases by >50% in 1 hour
   - Action: Immediate notification

2. **Video Loading Failure Alert**
   - Metric: `video_loading_error` count
   - Condition: >10 errors in 1 hour
   - Action: Immediate notification

3. **DAU Drop Alert**
   - Metric: Daily Active Users
   - Condition: Drops >20% day-over-day
   - Action: Daily digest

4. **Completion Rate Alert**
   - Metric: Video completion rate
   - Condition: Drops below 50%
   - Action: Daily digest

---

## 🔧 PostHog Dashboard Creation Steps

### Step 1: Log into PostHog
1. Go to https://us.posthog.com
2. Navigate to your Kadhai Shorts project
3. Click "Dashboards" in sidebar

### Step 2: Create New Dashboard
1. Click "+ New Dashboard"
2. Name it (e.g., "User Engagement")
3. Click "Create"

### Step 3: Add Insights
1. Click "+ New Insight"
2. Select insight type (Trends, Funnel, etc.)
3. Configure using templates above
4. Click "Save & Add to Dashboard"

### Step 4: Arrange Layout
1. Drag insights to rearrange
2. Resize by dragging corners
3. Use 2-column layout for side-by-side comparisons

### Step 5: Set Refresh Interval
1. Dashboard settings → Refresh interval
2. Recommended: Every 5 minutes for real-time monitoring

---

## 📱 Mobile Dashboard App

PostHog has a mobile app for monitoring on the go:
- iOS: Search "PostHog" in App Store
- Android: Search "PostHog" in Play Store

Pin your critical dashboards for quick access.

---

## 🎨 Dashboard Best Practices

1. **Use Consistent Colors**
   - Green: Success metrics (completion rate, success rate)
   - Red: Error metrics (failures, drops)
   - Blue: Neutral metrics (counts, averages)
   - Orange: Warning metrics (approaching thresholds)

2. **Add Context Text**
   - Add descriptions to each insight
   - Explain what "good" looks like
   - Note target values

3. **Order by Priority**
   - Most critical metrics at top
   - Supporting metrics below
   - Context/detail metrics at bottom

4. **Use Filters Effectively**
   - Add date range picker
   - Add platform filter for all dashboards
   - Add episode filter for video metrics

5. **Regular Review Schedule**
   - Daily: Check critical metrics (5 min)
   - Weekly: Review trends and patterns (30 min)
   - Monthly: Deep dive analysis (2 hours)

---

## 🚀 Quick Start Checklist

- [ ] Create "User Engagement" dashboard (5 insights)
- [ ] Create "Video Analytics" dashboard (6 insights)
- [ ] Create "Monetization" dashboard (6 insights)
- [ ] Create "App Health" dashboard (7 insights)
- [ ] Set up 4 critical alerts
- [ ] Test all dashboards with sample data
- [ ] Share dashboards with team
- [ ] Add to bookmarks/home screen
- [ ] Schedule weekly review meeting

---

## 📝 Notes

- All dashboards use events from your 32-event implementation
- Insights update in real-time as events arrive
- Historical data available from implementation date forward
- Export capabilities available for all insights
- API access available for custom integrations

**Estimated Setup Time**: 30-45 minutes total
**Maintenance Time**: 10 minutes daily, 30 minutes weekly

---

**Created**: October 28, 2025  
**For**: Kadhai Shorts PostHog Analytics  
**Total Dashboards**: 7  
**Total Insights**: ~35
