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
   - [Server-Side Validation (FormValidator)](#server-side-validation-formvalidator)
   - [Client-Side Validation (validation.js)](#client-side-validation-validationjs)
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
                    {% include 'admin_dashboard/partials/_form_actions.html' with cancel_url="admin_dashboard:entity_list" is_edit=is_edit entity_name="Entity" %}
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
5. **Button State Management**: Save buttons are disabled when form is clean

### Enabling Change Tracking

Add the `data-unsaved-guard` attribute to your form:

```django
<form method="post" id="entityForm" data-unsaved-guard>
    {% csrf_token %}
    <!-- fields -->
</form>
```

**CRITICAL**: Every form that edits data MUST have `data-unsaved-guard`.

### Button State Management

Save buttons are automatically enabled/disabled based on dirty state:

- **Clean form**: Save buttons are disabled (nothing to save)
- **Dirty form**: Save buttons are enabled
- **Permission-disabled**: Buttons with `data-permission-disabled` are never re-enabled

```javascript
// From unsaved_changes.js
function updateButtonStates() {
    const saveButton = container.querySelector('button[name="save_continue"]');
    const saveExitButton = container.querySelector('button[name="save_exit"]');

    if (saveButton && !saveButton.hasAttribute('data-permission-disabled')) {
        saveButton.disabled = !isDirty;
    }
    if (saveExitButton && !saveExitButton.hasAttribute('data-permission-disabled')) {
        saveExitButton.disabled = !isDirty;
    }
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

### View Pattern with FormValidator

```python
from admin_dashboard.validators import FormValidator

def entity_edit(request, oid):
    entity = get_object_or_404(Entity, oid=oid)

    if request.method == 'POST':
        validator = FormValidator(request.POST, instance=entity)
        validator.required('name', 'Name')
        validator.max_length('name', 100)
        validator.email('contact_email')
        validator.unique('name', Entity)

        if not validator.is_valid():
            return validator.render_errors(request, f'admin_dashboard:entity_edit', oid=oid)

        # Update only changed fields
        entity.name = validator.cleaned_data['name']
        entity.contact_email = validator.cleaned_data.get('contact_email')
        entity.save(update_fields=['name', 'contact_email', 'updated_at'])

        messages.success(request, 'Entity updated successfully.')

        # Check which button was clicked
        if 'save_continue' in request.POST:
            return redirect('admin_dashboard:entity_edit', oid=oid)
        return redirect('admin_dashboard:entity_list')

    return render(request, 'entity_form.html', {
        'entity': entity,
        'is_edit': True,
    })
```

### Button Behavior

| Button | Name Attribute | Behavior |
|--------|----------------|----------|
| Save | `save_continue` | Saves and stays on current page |
| Save & Exit | `save_exit` | Saves and redirects to list/detail |

```python
# In view - handle button clicks
if 'save_continue' in request.POST:
    messages.success(request, 'Entity saved successfully.')
    return redirect('admin_dashboard:entity_edit', oid=oid)  # Stay on page
else:  # save_exit
    messages.success(request, 'Entity updated successfully.')
    return redirect('admin_dashboard:entity_list')  # Go to list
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

The CMS uses a two-layer validation approach:
1. **Client-side** (`validation.js`) - Instant feedback, reduces server round-trips
2. **Server-side** (`FormValidator`) - Authoritative validation, matches DRF serializer patterns

### Server-Side Validation (FormValidator)

The `FormValidator` class provides DRF serializer-style validation for Django template forms.

#### Basic Usage

```python
from admin_dashboard.validators import FormValidator

def entity_create(request):
    if request.method == 'POST':
        validator = FormValidator(request.POST)

        # Chain validators
        validator.required('name', 'Name')
        validator.max_length('name', 100)
        validator.email('email')
        validator.phone('phone')
        validator.integer('count').min_value('count', 1)

        if not validator.is_valid():
            return validator.render_errors(request, 'admin_dashboard:entity_create')

        # Use cleaned data
        Entity.objects.create(
            name=validator.cleaned_data['name'],
            email=validator.cleaned_data['email'],
        )
```

#### Available Validators

| Validator | Description | Example |
|-----------|-------------|---------|
| `required(field, label)` | Field must not be empty | `validator.required('name', 'Name')` |
| `optional(field, default)` | Field with default value | `validator.optional('notes', default='')` |
| `email(field)` | Valid email format | `validator.email('email')` |
| `phone(field)` | International phone format | `validator.phone('phone')` |
| `url(field)` | Valid URL format | `validator.url('website')` |
| `min_length(field, min)` | Minimum string length | `validator.min_length('password', 8)` |
| `max_length(field, max)` | Maximum string length | `validator.max_length('name', 100)` |
| `pattern(field, regex, msg)` | Regex pattern match | `validator.pattern('code', r'^[A-Z]{3}$', 'Must be 3 uppercase letters')` |
| `integer(field, allow_negative)` | Integer conversion | `validator.integer('count')` |
| `decimal(field)` | Decimal conversion | `validator.decimal('price')` |
| `boolean(field)` | Checkbox/boolean | `validator.boolean('is_active')` |
| `min_value(field, min)` | Minimum numeric value | `validator.min_value('price', 0)` |
| `max_value(field, max)` | Maximum numeric value | `validator.max_value('discount', 100)` |
| `range(field, min, max)` | Value in range | `validator.range('rating', 1, 5)` |
| `choice(field, choices)` | Value in allowed list | `validator.choice('status', ['active', 'inactive'])` |
| `unique(field, Model)` | Unique in database | `validator.unique('email', User)` |
| `custom(field, func)` | Custom validator function | `validator.custom('field', my_validator)` |
| `language_code(field)` | ISO 639 language code | `validator.language_code('lang')` |
| `semver(field)` | Semantic version (X.Y.Z) | `validator.semver('version')` |
| `password(field, min_length, require_strength)` | Password validation | `validator.password('password', min_length=8, require_strength=True)` |
| `json_field(field)` | Valid JSON | `validator.json_field('config')` |

#### Chaining Validators

```python
validator = FormValidator(request.POST, instance=entity)

# Chain multiple validators on same field
validator.required('email', 'Email').email('email').unique('email', User)

# Multiple fields
validator.required('name').max_length('name', 100)
validator.required('email').email('email')
validator.integer('age').range('age', 18, 120)
```

#### Error Handling

```python
# Render errors via Django messages and redirect
if not validator.is_valid():
    return validator.render_errors(request, 'admin_dashboard:form_view')

# Return JSON errors (for AJAX)
if not validator.is_valid():
    return validator.json_errors()  # Returns JsonResponse with status 400

# Manual error handling
if not validator.is_valid():
    first_error = validator.get_first_error()
    all_errors = validator.get_errors()  # Dict[str, List[str]]

# Add custom errors
validator.add_error('field', 'Custom error message')
validator.add_non_field_error('Something went wrong')
```

#### Unique Validation with Instance

```python
# For edit forms, exclude current instance from uniqueness check
validator = FormValidator(request.POST, instance=entity)
validator.unique('email', User)  # Won't fail if email belongs to current instance
```

### Client-Side Validation (validation.js)

The `validation.js` module provides instant client-side validation using HTML5 attributes and custom data attributes.

#### Enabling Client-Side Validation

Include the script in your base template:

```django
<script src="{% static 'admin_dashboard/js/modules/validation.js' %}"></script>
```

#### HTML5 Validation Attributes

```django
<input type="text" name="name" required maxlength="100">
<input type="email" name="email" required>
<input type="number" name="count" min="1" max="100">
<input type="text" name="code" pattern="^[A-Z]{3}$">
```

#### Custom Data Attributes

| Attribute | Validation |
|-----------|------------|
| `data-validate-email` | Email format |
| `data-validate-phone` | Phone number format |
| `data-validate-password` | Password strength |
| `data-validate-url` | URL format |
| `data-validate-semver` | Semantic version |
| `data-validate-json` | Valid JSON |

```django
<input type="email" name="email" data-validate-email>
<input type="tel" name="phone" data-validate-phone>
<input type="password" name="password" data-validate-password minlength="8">
<input type="url" name="website" data-validate-url>
```

#### Real-Time Validation

Fields are validated on blur (when user leaves the field):

```django
<div class="mb-3">
    <label for="email" class="form-label">Email <span class="text-danger">*</span></label>
    <input type="email"
           class="form-control"
           id="email"
           name="email"
           required
           data-validate-email>
    <div class="invalid-feedback"></div>
</div>
```

The `.invalid-feedback` div is automatically populated with error messages.

#### Server Error Integration

Display server-side errors inline after form submission:

```javascript
// In your form submission handler
if (response.errors) {
    window.CMS.validation.showServerErrors(response.errors);
}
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
           required
           maxlength="100">
    <div class="invalid-feedback">{% if errors.name %}{{ errors.name }}{% endif %}</div>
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

### Button Labels

| Button | Label | Behavior |
|--------|-------|----------|
| Save | "Save" | Stays on current page (edit mode only) |
| Save & Exit | "Save & Exit" (edit) / "Create {Entity}" (create) | Redirects to list/detail |
| Cancel | "Cancel" | Returns to previous page |

### Basic Usage

```django
<!-- IMPORTANT: Include must be on a single line -->
{% include 'admin_dashboard/partials/_form_actions.html' with cancel_url="admin_dashboard:genre_list" is_edit=is_edit entity_name="Genre" %}
```

### With Permissions

```django
{% include 'admin_dashboard/partials/_form_actions.html' with cancel_url="admin_dashboard:language_list" is_edit=is_edit entity_name="Language" can_update=user_permissions.content.can_update can_create=user_permissions.content.can_create %}
```

### With Dynamic Cancel URL

```django
<!-- When cancel URL depends on entity ID -->
{% url 'admin_dashboard:show_detail' show.id as cancel_href %}
{% include 'admin_dashboard/partials/_form_actions.html' with cancel_href=cancel_href is_edit=is_edit entity_name="Show" %}
```

### Partial Parameters

| Parameter | Required | Description |
|-----------|----------|-------------|
| `entity_name` | Yes | Name of entity (e.g., "Genre", "Show") |
| `cancel_url` | One of | URL name to resolve (e.g., "admin_dashboard:genre_list") |
| `cancel_href` | One of | Pre-built URL string (when URL needs args) |
| `is_edit` | Yes | Boolean - True for edit mode, False for create |
| `can_update` | No | Boolean - User can update (default: True) |
| `can_create` | No | Boolean - User can create (default: True) |
| `show_save_continue` | No | Show "Save" button in edit mode (default: True) |
| `save_text` | No | Custom save button text |

### Button States

| Mode | State | Buttons |
|------|-------|---------|
| Create | Clean | `[Cancel] [Create Entity (disabled)]` |
| Create | Dirty | `[Cancel] [Create Entity]` |
| Create | No permission | `[Cancel] [Create Entity (disabled)]` |
| Edit | Clean | `[Cancel] [Save (disabled)] [Save & Exit (disabled)]` |
| Edit | Dirty | `[Cancel] [Save] [Save & Exit]` |
| Edit | No permission | `[Cancel] [Save (disabled)] [Save & Exit (disabled)]` |

### Forms Using the Partial

All CMS forms use `_form_actions.html`:

- `genre_form.html`
- `show_form.html`
- `episode_form.html`
- `feature_flag_form.html`
- `config_rule_form.html`
- `language_form.html`
- `app_version_form.html`
- `trailer_edit.html` / `trailer_create.html`
- `cms_user_edit.html`
- `user_edit.html`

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
- [ ] Add validation data attributes (`data-validate-email`, etc.)
- [ ] Add `.invalid-feedback` divs for error messages
- [ ] Add `.form-text` for help text
- [ ] Pre-populate values: `value="{{ form_data.field|default:entity.field|default:'' }}"`

### Validation

- [ ] Use `FormValidator` for server-side validation
- [ ] Add HTML5 validation attributes for client-side
- [ ] Add custom `data-validate-*` attributes as needed
- [ ] Include `.invalid-feedback` div after each input

### Save Operations

- [ ] Handle both create and edit in same view or separate views
- [ ] Use `FormValidator` for all validation
- [ ] Use `update_fields` on `.save()` for efficiency
- [ ] Support "Save" (stay) and "Save & Exit" (redirect) buttons
- [ ] Preserve `form_data` on validation errors
- [ ] Use Django messages for success/error feedback

### Permissions

- [ ] Check `can_create` permission for create mode
- [ ] Check `can_update` permission for edit mode
- [ ] Pass permissions to `_form_actions.html` partial
- [ ] Show "View-only mode" indicator when lacking permission

### Final Checks

- [ ] Test create flow end-to-end
- [ ] Test edit flow end-to-end
- [ ] Test validation errors display inline
- [ ] Test buttons are disabled when form is clean
- [ ] Test buttons enable when form becomes dirty
- [ ] Test unsaved changes modal appears on navigation
- [ ] Test "Discard" reverts all fields
- [ ] Test "Save" in modal saves and navigates
- [ ] Test permissions disable buttons correctly

---

## Reference Files

| Purpose | Path |
|---------|------|
| **FormValidator (Server)** | `backend/admin_dashboard/validators.py` |
| **Validation JS (Client)** | `backend/admin_dashboard/static/admin_dashboard/js/modules/validation.js` |
| **Form Action Bar Partial** | `backend/admin_dashboard/templates/admin_dashboard/partials/_form_actions.html` |
| **Change Tracking JS** | `backend/admin_dashboard/static/admin_dashboard/js/unsaved_changes.js` |
| **Validation CSS** | `backend/admin_dashboard/static/admin_dashboard/css/dashboard.css` |
| **Base Template** | `backend/admin_dashboard/templates/admin_dashboard/base.html` |
| **Validator Tests** | `backend/tests/unit/admin_dashboard/test_validators.py` |
| **View Handlers** | `backend/admin_dashboard/views.py` |
| **Access Views** | `backend/admin_dashboard/access_views.py` |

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
if not validator.is_valid():
    return redirect('admin_dashboard:form')

# Good - use render_errors which preserves context
if not validator.is_valid():
    return validator.render_errors(request, 'admin_dashboard:form')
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

# Good - always use FormValidator
def create(request):
    validator = FormValidator(request.POST)
    validator.required('name', 'Name')
    if not validator.is_valid():
        return validator.render_errors(request, 'form_url')
    Entity.objects.create(name=validator.cleaned_data['name'])
```

### Don't: Put include tags on multiple lines

```django
{# Bad - Django won't parse this correctly #}
{% include 'admin_dashboard/partials/_form_actions.html' with
    cancel_url="admin_dashboard:genre_list"
    is_edit=is_edit
%}

{# Good - single line #}
{% include 'admin_dashboard/partials/_form_actions.html' with cancel_url="admin_dashboard:genre_list" is_edit=is_edit entity_name="Genre" %}
```

---

## Changelog

- **2026-01-30**: Added FormValidator server-side validation module
- **2026-01-30**: Added validation.js client-side validation module
- **2026-01-30**: Updated button labels (Save, Save & Exit)
- **2026-01-30**: Added button dirty state tracking
- **2026-01-30**: Added comprehensive validator tests (62 tests)
- **2026-01-30**: All forms now use update_fields for efficiency
- **2026-01-30**: Initial version adapted for Django templates from React best practices
