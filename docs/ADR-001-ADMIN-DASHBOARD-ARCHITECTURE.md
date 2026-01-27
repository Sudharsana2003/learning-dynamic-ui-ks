# ADR-001: Admin Dashboard Architecture Decision

**Status:** Accepted
**Date:** 2026-01-27
**Decision:** Stay with Django Templates

## Context

The admin dashboard is a server-side rendered Django application used as an internal CMS tool. We evaluated whether to migrate to Vite for modern frontend tooling.

### Current State

| Metric | Value |
|--------|-------|
| Templates | 55 Django templates |
| CSS | Bootstrap 5 (CDN) + inline CSS |
| JavaScript | Vanilla JS, ~800 lines total |
| Routes | 122+ URL patterns |
| Build Process | None (static files via Django) |

**Key characteristics:**
- Internal CMS tool (not customer-facing)
- High interactivity already working (AJAX, modals, video uploads)
- Multi-language content management
- RBAC with 13 roles
- CDN-loaded dependencies (Bootstrap, HLS.js, TUS.js)

## Options Considered

### Option 1: Stay with Django Templates (Selected)

**Pros:**
- Already working well
- Zero migration effort
- Simpler deployment (no build step)
- Django ecosystem integration (forms, CSRF, auth)
- Internal tool - doesn't need cutting-edge UX

**Cons:**
- No HMR during development
- Inline CSS harder to maintain long-term
- No TypeScript

### Option 2: Add Vite (django-vite integration)

**Effort Estimate:** 2-4 days

**Pros:**
- HMR for faster development
- CSS modules/Sass support
- TypeScript ready
- Better code splitting

**Cons:**
- Adds build complexity
- Need to update deployment pipeline
- Learning curve for team
- Overkill for current needs

### Option 3: Hybrid Approach (Pilot)

Create one new feature page with Vite while keeping existing pages on Django templates to evaluate developer experience.

## Decision

**Stay with Django Templates** because:

1. **No concrete expansion plans** - Migration effort not justified
2. **Internal tool** - User experience bar is lower than customer-facing
3. **Current setup works** - No reported pain points
4. **Low JS complexity** - Only ~800 lines, vanilla JS is fine

## Incremental Improvements Implemented

To improve maintainability without a full migration:

1. **Extracted inline CSS** to external stylesheet (`static/admin_dashboard/css/dashboard.css`)
2. **Split JS into ES6 modules** (`static/admin_dashboard/js/modules/`)

## Revisit Criteria

Consider migrating to Vite if:
- Planning to add complex dashboards with charts/real-time data
- Team struggles with current CSS/JS organization
- Adding significant new interactive features

## Migration Path (If Needed Later)

Key files to modify:
- `backend/admin_dashboard/templates/admin_dashboard/base.html` - Asset loading
- `backend/requirements.txt` - Add django-vite
- New: `backend/vite.config.js`
- New: `backend/admin_dashboard/static/src/` - Source files
- `azure-pipelines-pr.yml` - Add build step

## References

- [django-vite](https://github.com/MrBin99/django-vite) - Vite integration for Django
- `backend/admin_dashboard/` - Admin dashboard app
