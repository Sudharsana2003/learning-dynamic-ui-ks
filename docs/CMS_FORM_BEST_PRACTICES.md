# CMS Form Best Practices (Django Templates)

> **Last Updated:** 2026-01-30
> **Purpose:** Define standards for implementing consistent, user-friendly forms in the Django CMS

---

## Table of Contents

1. [Form Modes](#form-modes)
2. [Form Layout Structure](#form-layout-structure)
3. [Change Tracking](#change-tracking)
4. [Save Operations](#save-operations)
5. [Validation](#validation)
6. [Error Handling](#error-handling)
7. [Navigation & Discard](#navigation--discard)
8. [Form Action Buttons](#form-action-buttons)
9. [Implementation Checklist](#implementation-checklist)

---

## Form Modes

### Create Mode
- **Purpose**: Create a new entity
- **URL Pattern**: `/admin/entity/create/`
- **Characteristics**:
  - No existing data to load
  - All fields start empty or with defaults
  - Submit creates a new record (POST)
  - After success: redirect to list or edit page

```django
{% if is_edit %}Edit{% else %}Create{% endif %} Entity
```

### Edit Mode
- **Purpose**: Modify an existing entity
- **URL Pattern**: `/admin/entity/<oid>/edit/`
- **Characteristics**:
  - Loads existing data from context
  - Shows "Discard" option when changes detected
  - Submit updates existing record
  - After success: redirect to list or stay on page

```python
# In views.py
def entity_edit(request, oid):
    entity = get_object_or_404(Entity, oid=oid)
    is_edit = True
    # ...
    return render(request, 'entity_form.html', {
        'entity': entity,
        'is_edit': is_edit,
    })
```

---

## Form Layout Structure

Every form should follow this consistent layout:

```
┌─────────────────────────────────────────────┐
│ Breadcrumbs                                 │
│ Page Title (with mode indicator)            │
├─────────────────────────────────────────────┤
│ Main Content (col-md-8)  │ Help Sidebar     │
│ ┌─────────────────────┐  │ (col-md-4)       │
│ │ Card Header         │  │ ┌──────────────┐ │
│ │ - Language Tabs     │  │ │ Tips Card    │ │
│ ├─────────────────────┤  │ │              │ │
│ │ Card Body           │  │ │              │ │
│ │ - Form Fields       │  │ └──────────────┘ │
│ │ - Action Buttons    │  │                  │
│ └─────────────────────┘  │                  │
└─────────────────────────────────────────────┘
```

### Template Structure

```django
{% extends 'admin_dashboard/base.html' %}
{% load static %}

{% block title %}
    {% if is_edit %}Edit Entity{% else %}Create Entity{% endif %} - CMS Admin
{% endblock %}

{% block content %}
<!-- Breadcrumbs -->
<div class="mb-4">
    <nav aria-label="breadcrumb">
        <ol class="breadcrumb">
            <li class="breadcrumb-item">
                <a href="{% url 'admin_dashboard:dashboard_home' %}">Dashboard</a>
            </li>
            <li class="breadcrumb-item">
                <a href="{% url 'admin_dashboard:entity_list' %}">Entities</a>
            </li>
            <li class="breadcrumb-item active">
                {% if is_edit %}Edit Entity{% else %}Create Entity{% endif %}
            </li>
        </ol>
    </nav>
    <h2>
        <i class="fas fa-{% if is_edit %}edit{% else %}plus{% endif %} me-2"></i>
        {% if is_edit %}Edit Entity{% else %}Create New Entity{% endif %}
    </h2>
</div>

<!-- Two-Column Layout -->
<div class="row">
    <!-- Main Form Column -->
    <div class="col-md-8">
        <div class="card">
            <div class="card-header d-flex justify-content-between align-items-center">
                <h5 class="mb-0">Entity Information</h5>
                <!-- Optional: Language Tabs -->
                {% include 'admin_dashboard/partials/_language_tabs.html' %}
            </div>
            <div class="card-body">
                <form method="post"
                      enctype="multipart/form-data"
                      id="entityForm"
                      data-unsaved-guard>
                    {% csrf_token %}

                    <!-- Form fields here -->

                    <!-- Action Buttons -->
                    {% include 'admin_dashboard/partials/_form_actions.html' %}
                </form>
            </div>
        </div>
    </div>

    <!-- Help Sidebar -->
    <div class="col-md-4">
        {% include 'admin_dashboard/partials/_tips_card.html' %}
    </div>
</div>
{% endblock %}
```

---

## Change Tracking

The CMS uses `unsaved_changes.js` to automatically track form changes and prevent accidental data loss.

### How It Works

1. **Automatic State Capture**: On page load, captures all form field values
2. **Change Detection**: Monitors `input` and `change` events
3. **Smart Comparison**: Compares current values to original state
4. **Auto-Revert Detection**: If user reverts to original values, dirty flag clears

### Enabling Change Tracking

Add the `data-unsaved-guard` attribute to your form:

```django
<form method="post" id="entityForm" data-unsaved-guard>
    {% csrf_token %}
    <!-- fields -->
</form>
```

**CRITICAL**: Every form that edits data MUST have `data-unsaved-guard`.

### How Change Detection Works

```javascript
// From unsaved_changes.js - automatic detection
function hasUnsavedChanges() {
    const currentFormData = new FormData(guardedForm);

    for (let [key, originalValue] of originalFormData.entries()) {
        const currentValue = currentFormData.get(key);
        if (String(currentValue) !== String(originalValue)) {
            return true;
        }
    }
    return false;
}
```

### Modal Behavior

When user tries to navigate away with unsaved changes:

```
┌─────────────────────────────────────────┐
│  Unsaved Changes                    [X] │
├─────────────────────────────────────────┤
│                                         │
│  You have unsaved changes. What would   │
│  you like to do?                        │
│                                         │
│  [Save]  [Discard]  [Cancel]            │
│                                         │
└─────────────────────────────────────────┘
```

- **Save**: Submits the form, then navigates
- **Discard**: Reverts fields to original values, then navigates
- **Cancel**: Stays on page, closes modal

### Required Modal Template

Ensure your base template includes the unsaved changes modal:

```django
<!-- In base.html -->
<div class="modal fade" id="unsavedChangesModal" tabindex="-1">
    <div class="modal-dialog">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title">Unsaved Changes</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body">
                <p>You have unsaved changes. What would you like to do?</p>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-primary" data-action="save">
                    <i class="fas fa-save me-1"></i>Save
                </button>
                <button type="button" class="btn btn-danger" data-action="discard">
                    <i class="fas fa-trash me-1"></i>Discard
                </button>
                <button type="button" class="btn btn-secondary" data-action="cancel">
                    Cancel
                </button>
            </div>
        </div>
    </div>
</div>

<script src="{% static 'admin_dashboard/js/unsaved_changes.js' %}"></script>
```

---

## Save Operations

### View Pattern

```python
def entity_edit(request, oid):
    entity = get_object_or_404(Entity, oid=oid)

    if request.method == 'POST':
        # Validate and save
        name = request.POST.get('name', '').strip()

        if not name:
            messages.error(request, 'Name is required.')
            return render(request, 'entity_form.html', {
                'entity': entity,
                'is_edit': True,
                'form_data': request.POST,  # Preserve user input
            })

        # Update only changed fields
        entity.name = name
        entity.save(update_fields=['name', 'updated_at'])

        messages.success(request, 'Entity updated successfully.')
        return redirect('admin_dashboard:entity_list')

    return render(request, 'entity_form.html', {
        'entity': entity,
        'is_edit': True,
    })
```

### Save & Continue Pattern

For forms where users need to save and keep editing:

```python
def entity_edit(request, oid):
    entity = get_object_or_404(Entity, oid=oid)

    if request.method == 'POST':
        # ... validation and save logic ...

        entity.save()

        # Check which button was clicked
        if 'save_continue' in request.POST:
            messages.success(request, 'Entity saved successfully.')
            return redirect('admin_dashboard:entity_edit', oid=oid)  # Stay on page
        else:
            messages.success(request, 'Entity updated successfully.')
            return redirect('admin_dashboard:entity_list')  # Go to list
```

```django
<!-- In template -->
<div class="d-flex gap-2">
    <button type="submit" name="save_exit" class="btn btn-primary">
        <i class="fas fa-save me-2"></i>
        {% if is_edit %}Save & Exit{% else %}Create & Exit{% endif %}
    </button>
    {% if is_edit %}
    <button type="submit" name="save_continue" class="btn btn-outline-primary">
        <i class="fas fa-check me-2"></i>Save & Continue
    </button>
    {% endif %}
    <a href="{% url 'admin_dashboard:entity_list' %}" class="btn btn-secondary">
        <i class="fas fa-times me-2"></i>Cancel
    </a>
</div>
```

### Optimizing Updates with update_fields

Always specify which fields changed to reduce database overhead:

```python
# Good - only updates specified fields
entity.name = new_name
entity.description = new_description
entity.save(update_fields=['name', 'description', 'updated_at'])

# Bad - updates all fields
entity.name = new_name
entity.save()
```

---

## Validation

### Server-Side Validation (Required)

Always validate on the server:

```python
def entity_create(request):
    if request.method == 'POST':
        errors = {}

        # Required field
        name = request.POST.get('name', '').strip()
        if not name:
            errors['name'] = 'Name is required.'
        elif len(name) > 100:
            errors['name'] = 'Name must be 100 characters or less.'

        # Format validation
        email = request.POST.get('email', '').strip()
        if email and not re.match(r'^[^\s@]+@[^\s@]+\.[^\s@]+$', email):
            errors['email'] = 'Invalid email format.'

        # Business rule validation
        if Entity.objects.filter(name__iexact=name).exists():
            errors['name'] = 'An entity with this name already exists.'

        if errors:
            return render(request, 'entity_form.html', {
                'is_edit': False,
                'form_data': request.POST,
                'errors': errors,
            })

        # Create entity...
```

### Client-Side Validation (Optional Enhancement)

Add client-side validation for immediate feedback:

```django
{% block extra_js %}
<script>
document.addEventListener('DOMContentLoaded', function() {
    const form = document.getElementById('entityForm');

    form.addEventListener('submit', function(e) {
        const errors = validateForm();

        if (Object.keys(errors).length > 0) {
            e.preventDefault();
            displayErrors(errors);
            focusFirstError();
            return;
        }
    });

    function validateForm() {
        const errors = {};

        // Required field
        const nameField = document.querySelector('[name="name"]');
        if (!nameField.value.trim()) {
            errors.name = 'Name is required.';
        }

        // Format validation
        const emailField = document.querySelector('[name="email"]');
        if (emailField && emailField.value) {
            const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailPattern.test(emailField.value)) {
                errors.email = 'Invalid email format.';
            }
        }

        return errors;
    }

    function displayErrors(errors) {
        // Clear previous errors
        document.querySelectorAll('.is-invalid').forEach(el => {
            el.classList.remove('is-invalid');
        });
        document.querySelectorAll('.invalid-feedback').forEach(el => {
            el.remove();
        });

        // Show new errors
        for (const [field, message] of Object.entries(errors)) {
            const input = document.querySelector(`[name="${field}"]`);
            if (input) {
                input.classList.add('is-invalid');
                const feedback = document.createElement('div');
                feedback.className = 'invalid-feedback';
                feedback.textContent = message;
                input.parentNode.appendChild(feedback);
            }
        }
    }

    function focusFirstError() {
        const firstError = document.querySelector('.is-invalid');
        if (firstError) {
            // Switch to correct language tab if needed
            const tabPane = firstError.closest('.tab-pane');
            if (tabPane && !tabPane.classList.contains('active')) {
                const tabId = tabPane.id.replace('-content', '-tab');
                const tab = document.getElementById(tabId);
                if (tab) {
                    const bsTab = new bootstrap.Tab(tab);
                    bsTab.show();
                }
            }
            firstError.focus();
        }
    }
});
</script>
{% endblock %}
```

### Common Validation Patterns

```python
# Required field
if not value.strip():
    errors['field'] = 'This field is required.'

# Max length
if len(value) > 100:
    errors['field'] = 'Maximum 100 characters allowed.'

# Numeric range
if not (0 <= int(value) <= 100):
    errors['field'] = 'Must be between 0 and 100.'

# Time format (HH:MM:SS)
if not re.match(r'^([0-1]?[0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$', value):
    errors['field'] = 'Format must be HH:MM:SS'

# Unique constraint
if Entity.objects.filter(name__iexact=name).exclude(oid=oid).exists():
    errors['name'] = 'This name is already in use.'
```

---

## Error Handling

### Error Display Pattern

```django
<!-- Field with potential error -->
<div class="mb-3">
    <label for="name" class="form-label">
        Name <span class="text-danger">*</span>
    </label>
    <input type="text"
           class="form-control {% if errors.name %}is-invalid{% endif %}"
           id="name"
           name="name"
           value="{{ form_data.name|default:entity.name|default:'' }}"
           required>
    {% if errors.name %}
    <div class="invalid-feedback">{{ errors.name }}</div>
    {% endif %}
    <div class="form-text">Enter a unique name for this entity.</div>
</div>
```

### Django Messages Integration

```python
# In view
from django.contrib import messages

# Success
messages.success(request, 'Entity created successfully.')

# Error
messages.error(request, 'Failed to save. Please fix the errors below.')

# Warning
messages.warning(request, 'Entity saved, but image upload failed.')

# Info
messages.info(request, 'This entity is currently inactive.')
```

```django
<!-- In base.html or template -->
{% if messages %}
<div class="messages-container mb-4">
    {% for message in messages %}
    <div class="alert alert-{{ message.tags }} alert-dismissible fade show" role="alert">
        {% if message.tags == 'success' %}
            <i class="fas fa-check-circle me-2"></i>
        {% elif message.tags == 'error' %}
            <i class="fas fa-exclamation-circle me-2"></i>
        {% elif message.tags == 'warning' %}
            <i class="fas fa-exclamation-triangle me-2"></i>
        {% else %}
            <i class="fas fa-info-circle me-2"></i>
        {% endif %}
        {{ message }}
        <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
    </div>
    {% endfor %}
</div>
{% endif %}
```

### Error Priority

1. **Field-level validation** - Show inline below field with `.is-invalid` class
2. **Form-level errors** - Show via Django messages at top of page
3. **API/System errors** - Show via Django messages with clear user guidance

---

## Navigation & Discard

### How It Works

The `unsaved_changes.js` script automatically:
1. Intercepts link clicks when form is dirty
2. Intercepts browser back/forward buttons
3. Shows warning on page refresh/close (beforeunload)
4. Provides Save/Discard/Cancel options via modal

### Discard Behavior

When user clicks "Discard" in the modal:
1. All form fields revert to their original values
2. Dirty flag is cleared
3. Pending navigation proceeds

```javascript
// From unsaved_changes.js
function revertFormChanges() {
    const inputs = guardedForm.querySelectorAll('input, textarea, select');
    inputs.forEach(input => {
        const key = input.name || input.id;
        if (originalFormData.has(key)) {
            if (input.type === 'checkbox' || input.type === 'radio') {
                input.checked = originalFormData.get(key);
            } else {
                input.value = originalFormData.get(key);
            }
        }
    });
}
```

### Cancel Button Behavior

The Cancel button should link directly to the list page. Navigation interception handles the "are you sure" logic:

```django
<a href="{% url 'admin_dashboard:entity_list' %}" class="btn btn-secondary">
    <i class="fas fa-times me-2"></i>Cancel
</a>
```

No need for `onclick="return confirm(...)"` - the guard handles it.

---

## Form Action Buttons

All forms use a common reusable partial: `templates/admin_dashboard/partials/_form_actions.html`

### Basic Usage

```django
<!-- Simple case: same cancel URL for create/edit -->
{% include 'admin_dashboard/partials/_form_actions.html' with
    cancel_url="admin_dashboard:genre_list"
    is_edit=is_edit
    entity_name="Genre"
%}
```

### With Permissions

```django
{% include 'admin_dashboard/partials/_form_actions.html' with
    cancel_url="admin_dashboard:language_list"
    is_edit=is_edit
    entity_name="Language"
    can_update=user_permissions.content.can_update
    can_create=user_permissions.content.can_create
%}
```

### With Dynamic Cancel URL

```django
<!-- When cancel URL depends on entity ID -->
{% if mode == 'edit' %}
    {% url 'admin_dashboard:show_detail' show.id as cancel_href %}
{% else %}
    {% url 'admin_dashboard:show_list' as cancel_href %}
{% endif %}
{% include 'admin_dashboard/partials/_form_actions.html' with
    cancel_href=cancel_href
    mode=mode
    entity_name="Show"
%}
```

### Partial Parameters

| Parameter | Required | Description |
|-----------|----------|-------------|
| `entity_name` | Yes | Name of entity (e.g., "Genre", "Show") |
| `cancel_url` | One of | URL name to resolve (e.g., "admin_dashboard:genre_list") |
| `cancel_href` | One of | Pre-built URL string (when URL needs args) |
| `is_edit` | One of | Boolean - True for edit mode |
| `mode` | One of | String - 'edit' or 'create' (alternative to is_edit) |
| `can_update` | No | Boolean - User can update (default: True) |
| `can_create` | No | Boolean - User can create (default: True) |
| `show_save_continue` | No | Show Save & Continue button (default: True) |
| `save_text` | No | Custom save button text (e.g., "Save" instead of "Update") |
| `cancel_text` | No | Custom cancel button text (default: "Cancel") |

### Button States

| Mode | Permission | Buttons Shown |
|------|------------|---------------|
| Create | can_create | `[Cancel] [Create Entity]` |
| Create | no permission | `[Cancel] [Create Entity (disabled)] + warning` |
| Edit | can_update | `[Cancel] [Save & Continue] [Update Entity]` |
| Edit | no permission | `[Cancel] [disabled buttons] + warning` |

### Forms Using the Partial

All 9 main CMS forms use `_form_actions.html`:

| Form | Entity Name |
|------|-------------|
| `genre_form.html` | Genre |
| `show_form.html` | Show |
| `episode_form.html` | Episode |
| `feature_flag_form.html` | Flag |
| `config_rule_form.html` | Config |
| `language_form.html` | Language |
| `app_version_form.html` | Config |
| `trailer_edit.html` | Trailer |
| `cms_user_edit.html` | User |

---

## Implementation Checklist

### New Form Setup

- [ ] Extend `base.html` with proper `{% block %}` structure
- [ ] Add breadcrumb navigation with correct hierarchy
- [ ] Use `is_edit` context variable to distinguish create/edit modes
- [ ] Set page title with mode indicator
- [ ] Use two-column layout (col-md-8 form + col-md-4 tips)

### Change Tracking

- [ ] Add `data-unsaved-guard` attribute to `<form>` element
- [ ] Give form a unique `id` attribute
- [ ] Ensure base template includes unsaved changes modal
- [ ] Ensure `unsaved_changes.js` is loaded in base template

### Form Fields

- [ ] Add `{% csrf_token %}` inside form
- [ ] Use proper `name` attributes matching model fields
- [ ] Add `required` attribute to required fields
- [ ] Add `.is-invalid` class conditionally for error state
- [ ] Include `.invalid-feedback` divs for error messages
- [ ] Add `.form-text` for help text
- [ ] Pre-populate values: `value="{{ form_data.field|default:entity.field|default:'' }}"`

### Multi-Language Support

- [ ] Include language tab navigation in card header
- [ ] Use language-specific field names (e.g., `name_ta`, `title_te`)
- [ ] Add translation status indicators (checkmarks)
- [ ] Focus first error field and switch to its tab on validation failure

### Save Operations

- [ ] Handle both create and edit in same view or separate views
- [ ] Validate all required fields server-side
- [ ] Use `update_fields` on `.save()` for efficiency
- [ ] Support "Save & Continue" via button `name` attribute
- [ ] Preserve `form_data` on validation errors
- [ ] Use Django messages for success/error feedback
- [ ] Redirect appropriately after save

### Permissions

- [ ] Check `can_create` permission for create mode
- [ ] Check `can_update` permission for edit mode
- [ ] Disable form fields when user lacks permission
- [ ] Show "View-only mode" indicator
- [ ] Disable submit buttons when lacking permission

### Validation & Errors

- [ ] Validate required fields
- [ ] Validate field formats (email, URL, etc.)
- [ ] Validate business rules (unique names, etc.)
- [ ] Return `errors` dict to template on failure
- [ ] Show inline errors with Bootstrap `.is-invalid` pattern
- [ ] Use `messages.error()` for form-level errors

### Final Checks

- [ ] Test create flow end-to-end
- [ ] Test edit flow end-to-end
- [ ] Test validation errors display correctly
- [ ] Test unsaved changes modal appears on navigation
- [ ] Test "Discard" reverts all fields
- [ ] Test "Save" in modal saves and navigates
- [ ] Test "Cancel" in modal stays on page
- [ ] Test Save & Continue stays on page with success message
- [ ] Test permissions work correctly
- [ ] Test multi-language fields save correctly

---

## Reference Files

| Purpose | Path |
|---------|------|
| **Form Action Bar Partial** | `backend/admin_dashboard/templates/admin_dashboard/partials/_form_actions.html` |
| Change tracking JS | `backend/admin_dashboard/static/admin_dashboard/js/unsaved_changes.js` |
| Base template | `backend/admin_dashboard/templates/admin_dashboard/base.html` |
| Reference form (Genre) | `backend/admin_dashboard/templates/admin_dashboard/genre_form.html` |
| Reference form (Show) | `backend/admin_dashboard/templates/admin_dashboard/show_form.html` |
| View handlers | `backend/admin_dashboard/views.py` |
| Access/permissions | `backend/admin_dashboard/permissions.py` |

---

## Anti-Patterns to Avoid

### Don't: Forget data-unsaved-guard

```django
{# Bad - no change tracking, user can lose work #}
<form method="post" id="entityForm">

{# Good - change tracking enabled #}
<form method="post" id="entityForm" data-unsaved-guard>
```

### Don't: Use window.confirm for navigation

```django
{# Bad - bypasses the unified UX #}
<a href="{% url 'list' %}" onclick="return confirm('Discard changes?')">Cancel</a>

{# Good - let unsaved_changes.js handle it #}
<a href="{% url 'list' %}">Cancel</a>
```

### Don't: Forget to preserve form_data on error

```python
# Bad - user loses all their input
if errors:
    return render(request, 'form.html', {'errors': errors})

# Good - user input is preserved
if errors:
    return render(request, 'form.html', {
        'errors': errors,
        'form_data': request.POST,  # Preserve input
    })
```

### Don't: Update entire model on edit

```python
# Bad - updates all fields, wastes DB resources
entity.name = request.POST.get('name')
entity.save()

# Good - only update what changed
entity.name = request.POST.get('name')
entity.save(update_fields=['name', 'updated_at'])
```

### Don't: Skip server-side validation

```python
# Bad - trusting client-side validation only
def create(request):
    Entity.objects.create(name=request.POST['name'])  # No validation!

# Good - always validate server-side
def create(request):
    name = request.POST.get('name', '').strip()
    if not name:
        messages.error(request, 'Name is required.')
        return render(request, 'form.html', {'form_data': request.POST})
    Entity.objects.create(name=name)
```

### Don't: Disable form without explanation

```django
{# Bad - user doesn't know why form is disabled #}
<input type="text" name="name" {% if not can_update %}disabled{% endif %}>

{# Good - clear explanation provided #}
<input type="text" name="name" {% if not can_update %}disabled readonly{% endif %}>
{% if not can_update %}
<span class="text-muted"><i class="fas fa-info-circle"></i> View-only mode</span>
{% endif %}
```

---

## Known Issues to Fix

Based on the CMS audit, these forms need attention:

| Form | Issue | Priority |
|------|-------|----------|
| `trailer_edit.html` | Missing `data-unsaved-guard` | **CRITICAL** |
| All forms | No "Save & Continue" button | HIGH |
| All forms | No PATCH/update_fields optimization | MEDIUM |
| `user_role_edit.html` | AJAX bypasses unsaved guard | MEDIUM |

---

## Changelog

- **2026-01-30**: Initial version adapted for Django templates from React best practices
