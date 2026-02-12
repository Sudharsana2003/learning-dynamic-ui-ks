# Kadhai Shorts Documentation

This directory contains detailed documentation for specific features and systems.

## Frontend Documentation

| Document                                             | Description                                              |
| ---------------------------------------------------- | -------------------------------------------------------- |
| [Live Notification](./frontend/LIVE_NOTIFICATION.md) | "Now Playing" notification (iOS Live Activity / Android) |

## Shared Documentation

| Document                                                          | Description                                            |
| ----------------------------------------------------------------- | ------------------------------------------------------ |
| [Performance Optimization](./PERFORMANCE_OPTIMIZATION_GUIDE.md)   | Performance best practices and optimization strategies |
| [PostHog Implementation](./POSTHOG_IMPLEMENTATION_SUMMARY.md)     | Analytics events (40 events, 27 properties)            |
| [PostHog Dashboard Setup](./POSTHOG_DASHBOARD_SETUP_GUIDE.md)     | Creating analytics dashboards                          |
| [Translation System](./TRANSLATION_SYSTEM_README.md)              | Multi-language content management                      |
| [FCM Implementation](./FCM_Implementation_Guide.md)               | Firebase Cloud Messaging setup                         |
| [iOS Rich Notifications](./IOS_RICH_NOTIFICATIONS.md)             | iOS timestamp and thumbnail support                    |
| [Cloudflare Upload](./CLOUDFLARE_HYBRID_UPLOAD_IMPLEMENTATION.md) | Hybrid upload architecture                             |
| [TUS Upload](./TUS_UPLOAD_IMPLEMENTATION_PLAN.md)                 | Resumable file upload system                           |
| [URL Upload](./URL_UPLOAD_GUIDE.md)                               | URL-based video import                                 |
| [App Integrity](./APP_INTEGRITY_QUICKSTART.md)                    | App integrity verification                             |

## Backend-Specific Documentation

These docs live alongside their code for better context:

| Document          | Location                                                                                                        | Description                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Deployment        | [`backend/DEPLOY_EXPLAINED.md`](../backend/DEPLOY_EXPLAINED.md)                                                 | Azure deployment process       |
| Access Management | [`backend/admin_dashboard/ACCESS_MANAGEMENT_README.md`](../backend/admin_dashboard/ACCESS_MANAGEMENT_README.md) | RBAC system (13 roles)         |
| Admin Dashboard   | [`backend/admin_dashboard/README.md`](../backend/admin_dashboard/README.md)                                     | CMS overview                   |
| Testing           | [`backend/tests/README.md`](../backend/tests/README.md)                                                         | Test organization and coverage |
| Scripts           | [`backend/scripts/README.md`](../backend/scripts/README.md)                                                     | Utility scripts                |

## AI Coding Instructions

- [`.github/copilot-instructions.md`](../.github/copilot-instructions.md) - Comprehensive AI coding instructions (1100+ lines)
- [`CLAUDE.md`](../CLAUDE.md) - Claude Code quick reference
- [`.cursorrules`](../.cursorrules) - Cursor AI rules

## Getting Started

For quick start instructions, see the main [README.md](../README.md).
