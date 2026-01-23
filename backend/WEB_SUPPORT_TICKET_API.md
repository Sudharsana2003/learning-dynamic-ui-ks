# Web Support Ticket API Implementation

## Overview

A complete backend API implementation for anonymous web form support ticket submissions with rate limiting and IP tracking.

## API Endpoint

```
POST /api/user/support/web/
```

**Authentication:** None required (AllowAny)
**Rate Limit:** 2 requests per 10 minutes per IP address

## Request Format

```json
{
  "name": "John Doe",
  "phone": "+919840015753",
  "email": "user@example.com",
  "ticket_description": "I am having trouble with..."
}
```

### Field Validations

- **name** (required, string, max 255 chars)
  - Cannot be empty
  - Will be trimmed of whitespace

- **phone** (required, string, max 20 chars)
  - Must match pattern: `^\+?1?\d{9,15}$`
  - Spaces and hyphens are removed before validation
  - Examples: `+919840015753`, `9840015753`

- **email** (required, valid email)
  - Standard email validation

- **ticket_description** (required, string, max 1000 chars)
  - Minimum 10 characters
  - Whitespace is trimmed

## Response Format

### Success (201 Created)

```json
{
  "message": "Support ticket created successfully. We will get back to you soon.",
  "ticket_id": "2bc2bcc7-dca7-4bf2-adc2-38d7a63529b6"
}
```

### Validation Error (400 Bad Request)

```json
{
  "message": "Validation failed",
  "errors": {
    "phone": ["Invalid phone number format"],
    "ticket_description": ["Message must be at least 10 characters long"]
  }
}
```

### Rate Limit Exceeded (429 Too Many Requests)

```json
{
  "detail": "Request was throttled. Expected available in 589 seconds."
}
```

### Server Error (500 Internal Server Error)

```json
{
  "message": "An error occurred while submitting your ticket. Please try again later."
}
```

## Implementation Details

### Model Changes (UserTicket)

The existing `UserTicket` model in `user_management/models.py` was updated with:

- **name** - CharField(max_length=255, default="Anonymous")
- **phone** - CharField(max_length=20, blank=True, default="")
- **source** - CharField with choices (WEB, APP) - tracks submission source
- **ip_address** - GenericIPAddressField - for rate limiting and abuse prevention
- **updated_at** - DateTimeField - auto-updated timestamp
- **user** field now nullable (null=True, blank=True) - supports anonymous submissions
- **issue_category** now optional (blank=True) - auto-filled for web submissions

### Files Modified/Created

1. **backend/user_management/models.py**
   - Updated UserTicket model with new fields

2. **backend/user_management/serializers.py**
   - Added `WebSupportTicketSerializer` for web form submissions

3. **backend/user_management/throttles.py** (new file)
   - Created `WebSupportTicketThrottle` with custom 10-minute period support

4. **backend/user_management/views/web_support_views.py** (new file)
   - Implemented `create_web_support_ticket` view

5. **backend/user_management/urls.py**
   - Added route: `support/web/`

6. **backend/user_management/admin.py**
   - Updated UserTicketAdmin to display new fields

7. **backend/core/settings.py**
   - Added throttle rate: `"web_support_ticket": "2/10min"`
   - Added logger: `"user_management"`

8. **backend/user_management/migrations/0012_userticket_ip_address_userticket_name_and_more.py** (generated)
   - Database migration for model changes

## Security Features

1. **Rate Limiting**
   - 2 requests per 10 minutes per IP address
   - Uses Django cache for tracking
   - Prevents spam and abuse

2. **IP Address Tracking**
   - Captures client IP from `HTTP_X_FORWARDED_FOR` or `REMOTE_ADDR`
   - Useful for identifying abuse patterns
   - Logged for security monitoring

3. **Input Validation**
   - Phone number format validation
   - Email format validation
   - Message length constraints (10-1000 chars)
   - XSS protection via Django ORM

4. **CORS**
   - Configure `CORS_ALLOWED_ORIGINS` in settings.py for production
   - Example: `["https://yourdomain.com"]`

## Usage Examples

### cURL

```bash
curl -X POST https://your-domain.com/api/user/support/web/ \
  -H "Content-Type: application/json" \
  -d '{
    "name": "John Doe",
    "phone": "+919840015753",
    "email": "john@example.com",
    "ticket_description": "I am unable to access my account. Please help."
  }'
```

### JavaScript (Fetch API)

```javascript
const submitTicket = async (formData) => {
  try {
    const response = await fetch('https://your-domain.com/api/user/support/web/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: formData.name,
        phone: formData.phone,
        email: formData.email,
        ticket_description: formData.message,
      }),
    });

    const data = await response.json();

    if (response.ok) {
      console.log('Ticket created:', data.ticket_id);
      return { success: true, ticketId: data.ticket_id };
    } else if (response.status === 429) {
      return { success: false, error: 'Too many requests. Please try again later.' };
    } else {
      return { success: false, error: data.message || 'Failed to submit ticket' };
    }
  } catch (error) {
    console.error('Error submitting ticket:', error);
    return { success: false, error: 'Network error. Please try again.' };
  }
};
```

## Django Admin

View and manage support tickets at: `/admin/user_management/userticket/`

**Admin Features:**
- Filter by status, source (WEB/APP), issue category
- Search by name, phone, email, ticket description
- View IP address and timestamps
- Update ticket status (OPEN → IN_PROGRESS → RESOLVED → CLOSED)
- View associated images (if any)

## Database Schema

```sql
-- New/Updated Fields in support_tickets table
ALTER TABLE user_management_userticket
ADD COLUMN name VARCHAR(255) DEFAULT 'Anonymous',
ADD COLUMN phone VARCHAR(20) DEFAULT '',
ADD COLUMN source VARCHAR(10) DEFAULT 'APP',
ADD COLUMN ip_address INET,
ADD COLUMN updated_at TIMESTAMP,
ALTER COLUMN user_id DROP NOT NULL,
ALTER COLUMN issue_category DROP NOT NULL;

-- Indexes
CREATE INDEX user_manage_source_93a404_idx ON user_management_userticket(source);
CREATE INDEX user_manage_email_aeefb6_idx ON user_management_userticket(email);
```

## Testing

The implementation has been tested with:

1. ✅ Successful ticket creation
2. ✅ Field validation (phone, email, message length)
3. ✅ Rate limiting (2 requests per 10 minutes)
4. ✅ IP address capture
5. ✅ Database persistence
6. ✅ Source tracking (WEB)

## Logging

All ticket submissions are logged:

```python
logger.info(f"Web support ticket created: {ticket.id} from {ticket.name} ({ip_address})")
```

Errors are logged with full traceback:

```python
logger.error(f"Error creating web support ticket: {str(e)}", exc_info=True)
```

## Optional Email Notifications

To enable email notifications to admins when tickets are created, add this function in `user_management/utils.py`:

```python
from django.core.mail import send_mail
from django.conf import settings

def send_admin_notification(ticket):
    """Send email notification to admin when new ticket is created"""
    subject = f"New Support Ticket #{ticket.id} from {ticket.name}"
    message = f"""
    New support ticket received:

    Name: {ticket.name}
    Phone: {ticket.phone}
    Email: {ticket.email}
    Source: {ticket.source}

    Message:
    {ticket.ticket_description}

    IP Address: {ticket.ip_address}
    Created: {ticket.created_at}
    """

    send_mail(
        subject,
        message,
        settings.DEFAULT_FROM_EMAIL,
        ['support@kadhaishorts.com'],
        fail_silently=True,
    )
```

Then uncomment the line in `web_support_views.py`:

```python
# from user_management.utils import send_admin_notification
# send_admin_notification(ticket)
```

## Production Checklist

- [ ] Configure CORS allowed origins in settings.py
- [ ] Set up email notifications (optional)
- [ ] Review and adjust rate limits if needed
- [ ] Monitor logs for abuse patterns
- [ ] Set up monitoring/alerts for 500 errors
- [ ] Add HTTPS in production
- [ ] Configure proper cache backend (Redis recommended)
- [ ] Review and update phone number regex for your region

## Support

For issues or questions about this implementation, contact your backend team or refer to the Django REST Framework documentation:
- https://www.django-rest-framework.org/api-guide/throttling/
- https://www.django-rest-framework.org/api-guide/serializers/
