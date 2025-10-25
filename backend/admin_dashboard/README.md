# Kadhai Shorts Admin Dashboard

A comprehensive content management dashboard for Kadhai Shorts episodic video platform with Cloudflare Stream integration.

## Features

### 🎬 Content Management
- **Shows Management**: Create, edit, and manage video shows
- **Episode Management**: Add episodes with multi-language support
- **Video Upload**: Direct integration with Cloudflare Stream
- **Audio Tracks**: Multi-language audio track management
- **Real-time Status**: Live video processing status updates

### 🔐 Granular Role-Based Access Control
- **13 Specialized Roles**: Super Admin, User Admin, Content Creator, Revenue Analyst, etc.
- **4 Permission Modules**: User Management, Content, Revenue, Coin Management
- **CRUD Permissions**: Granular create, read, update, delete controls per role
- **Multi-Role Support**: Users can have multiple roles across different modules

### 🚀 Quick Features
- **Drag & Drop Upload**: Easy video file uploads
- **Bulk Operations**: Manage multiple episodes efficiently
- **Search & Filter**: Find content quickly
- **Mobile Responsive**: Works on all devices
- **Real-time Updates**: Live status monitoring

## Installation & Setup

### 1. Database Migration
```bash
cd backend
python manage.py migrate
```

### 2. Initialize CMS Roles
```bash
python manage.py init_cms_roles
```

### 3. Access the Dashboard
Visit: `http://localhost:8000/dashboard/`

## User Management

### Creating Admin Users
```python
# Create a superuser (Super Admin by default)
python manage.py createsuperuser

# Or assign CMS roles programmatically
from admin_dashboard.models import CMSRole, UserCMSRole
from user_management.models import CustomUser

user = CustomUser.objects.get(username='your_user')

# Enable CMS access
user.has_cms_access = True
user.save()

# Assign Super Admin role
super_admin_role = CMSRole.objects.get(name='super_admin')
UserCMSRole.objects.create(user=user, role=super_admin_role)

# Assign Content Creator role
content_creator = CMSRole.objects.get(name='content_creator')
UserCMSRole.objects.create(user=user, role=content_creator, module='content')

# Assign Revenue Reader role
revenue_reader = CMSRole.objects.get(name='revenue_reader')
UserCMSRole.objects.create(user=user, role=revenue_reader, module='revenue')
```

## Role-Based Permissions

### Super Admin (name='super_admin')
- Full system access across all modules
- Can manage all users and roles
- Access to Django admin interface
- All CRUD operations enabled

### User Management Module
- **User Admin**: Full user management (CRUD)
- **User Manager**: Create, read, update users and roles
- **User Reader**: Read-only access to user data

### Content Module
- **Content Admin**: Full content management (CRUD)
- **Content Manager**: Create, read, update content
- **Content Creator**: Create and read content
- **Content Reader**: Read-only content access

### Revenue Module
- **Revenue Admin**: Full revenue operations (CRUD)
- **Revenue Manager**: Create, read, update revenue data
- **Revenue Reader**: Read-only revenue analytics

### Coin Management Module
- **Coin Admin**: Full coin system management (CRUD)
- **Coin Manager**: Create, read, update coin packages
- **Coin Reader**: Read-only coin analytics

## Video Upload Process

### 1. Create Episode
1. Navigate to a show
2. Click "Add Episode"
3. Fill episode details (title, episode number, cost, unlock time)
4. Save episode

### 2. Upload Video
1. Go to episode detail page
2. Click "Generate Upload URL"
3. Copy the secure upload URL
4. Upload video using curl or HTTP client:

```bash
curl -X POST "[UPLOAD_URL]" -F "file=@/path/to/video.mp4"
```

### 3. Add Multiple Audio Tracks
1. **Add Audio Track**: Click "Add Audio Track" button
2. **Select Language**: Choose from available languages
3. **Upload Audio File**: Select MP3, WAV, AAC, or OGG file
4. **Set Default**: Choose if this should be the default audio
5. **Process Upload**: Audio is uploaded and processed automatically

### 4. Manage Audio Tracks
- **Set Default**: Click star icon to set any track as default
- **Remove Track**: Click trash icon to remove unwanted tracks
- **Refresh Status**: Update processing status from Cloudflare
- **View Details**: See processing status, file info, and language details

### 5. Monitor Status
- **Video Status**: Check main video processing status in real-time
- **Audio Status**: Monitor individual audio track processing
- **Refresh All**: Update both video and audio track statuses
- **Metadata Sync**: Automatic synchronization with Cloudflare Stream

## Cloudflare Stream Integration

### Required Environment Variables
```bash
CLOUDFLARE_ACCOUNT_ID=your_account_id
CLOUDFLARE_API_TOKEN=your_api_token
```

### Features
- **Direct Upload**: Secure, time-limited upload URLs
- **Processing Status**: Real-time video processing monitoring
- **Signed URLs**: Secure video streaming with expiration
- **Audio Tracks**: Multi-language audio track support
- **Metadata Sync**: Automatic video metadata synchronization

## Multi-Language Support

### Episode Titles
Episodes support multiple language titles through the existing content model structure.

### Audio Tracks
- Upload audio files for each supported language
- Set default language for episodes
- Automatic audio track management with Cloudflare Stream

### Supported Languages
Manage languages through Django admin at `/admin/language/language/`

## API Endpoints

### Video Management
- `POST /dashboard/episodes/{id}/generate-upload-url/` - Generate Cloudflare upload URL
- `POST /dashboard/episodes/{id}/refresh-status/` - Refresh video processing status

### Enhanced Audio Track Management
- `POST /dashboard/episodes/{id}/add-audio-track/` - Add audio track to episode
- `POST /dashboard/episodes/{id}/audio-tracks/{track_id}/remove/` - Remove audio track
- `POST /dashboard/episodes/{id}/audio-tracks/{track_id}/set-default/` - Set audio track as default
- `POST /dashboard/episodes/{id}/refresh-audio-tracks/` - Refresh all audio track statuses

### API Response Format
All API endpoints return JSON with standardized format:

```json
{
  "success": true,
  "message": "Operation completed successfully",
  "track_id": "12345",
  "cloudflare_track_id": "cf_track_abc123"
}
```

### Error Responses
```json
{
  "success": false,
  "error": "Detailed error message",
  "error_code": "VALIDATION_ERROR"
}
```

## Dashboard URLs

### Main Navigation
- `/dashboard/` - Dashboard home
- `/dashboard/shows/` - Shows list
- `/dashboard/shows/create/` - Create new show
- `/dashboard/shows/{id}/` - Show detail
- `/dashboard/shows/{id}/episodes/create/` - Create episode
- `/dashboard/episodes/{id}/` - Episode detail with upload

## Security Features

### Authentication
- Django authentication required
- Session-based login
- Granular role-based access control (RBAC)

### Upload Security
- Time-limited upload URLs (24 hours)
- Signed URLs for video streaming
- File type validation
- Size limits enforced by Cloudflare

### Permissions
- Decorator-based view protection (@requires_content_reader, @requires_content_manager, @requires_content_admin, etc.)
- View-level permission checks using CMSRole and UserCMSRole models
- Template-level permission rendering via context processors
- Multi-module role support with granular CRUD controls

### Available Permission Decorators
Role-specific decorators:
- `@requires_super_admin` - Super Admin only
- `@requires_content_admin`, `@requires_content_manager`, `@requires_content_reader` - Content module
- `@requires_user_admin`, `@requires_user_manager`, `@requires_user_reader` - User module
- `@requires_coin_admin`, `@requires_coin_manager`, `@requires_coin_reader` - Coin module
- `@requires_revenue_admin`, `@requires_revenue_manager`, `@requires_revenue_reader` - Revenue module

Convenience decorators:
- `@requires_any_cms_role` - Any CMS user
- `@requires_admin_role` - Any admin-level role
- `@requires_manager_role` - Any manager-level role or higher

Low-level decorators:
- `@requires_cms_access` - Basic CMS access check
- `@requires_permission(module, permission_type)` - Custom permission checks
- `@requires_role(role_name)` - Specific role requirement
- `@requires_any_role(role_names)` - Any of specified roles

## Customization

### Adding New Features
1. Extend views in `admin_dashboard/views.py`
2. Add URL patterns in `admin_dashboard/urls.py`
3. Create templates in `admin_dashboard/templates/`
4. Update navigation in `base.html`

### Styling
- Bootstrap 5 for responsive design
- Font Awesome icons
- Custom CSS in `base.html`
- Easy theme customization

## Troubleshooting

### Common Issues

#### 1. Permission Denied
**Problem**: User can't access dashboard
**Solution**: Check user's CMS access and assigned roles
```python
# Check CMS access status
user.has_cms_access

# Check assigned roles
from admin_dashboard.models import UserCMSRole
UserCMSRole.objects.filter(user=user).select_related('role')

# Check specific permission
from admin_dashboard.permissions import check_role_permission
check_role_permission(user, 'content', 'read')
```

#### 2. Upload URL Generation Fails
**Problem**: Cloudflare upload URL not generated
**Solution**: Check environment variables and API credentials

#### 3. Video Processing Stuck
**Problem**: Video status remains "processing"
**Solution**: Check Cloudflare Stream console and refresh status

#### 4. Audio Track Upload Fails
**Problem**: Audio file not uploading
**Solution**: Check file format and size limits

### Debug Mode
Enable debug logging in `settings.py`:
```python
LOGGING = {
    'version': 1,
    'handlers': {
        'file': {
            'level': 'DEBUG',
            'class': 'logging.FileHandler',
            'filename': 'admin_dashboard.log',
        },
    },
    'loggers': {
        'admin_dashboard': {
            'handlers': ['file'],
            'level': 'DEBUG',
            'propagate': True,
        },
    },
}
```

## Performance Optimization

### Database Queries
- Uses `select_related()` and `prefetch_related()`
- Pagination for large datasets
- Efficient filtering and searching

### Frontend Performance
- CDN-hosted Bootstrap and Font Awesome
- Minimal JavaScript
- Responsive images and lazy loading

## Production Deployment

### Security Checklist
- [ ] Change DEBUG to False
- [ ] Set secure ALLOWED_HOSTS
- [ ] Use HTTPS
- [ ] Set secure session cookies
- [ ] Configure CSRF settings
- [ ] Set up proper logging

### Environment Variables
```bash
# Required for Cloudflare Stream
CLOUDFLARE_ACCOUNT_ID=your_account_id
CLOUDFLARE_API_TOKEN=your_api_token

# Optional Cloudflare settings
CLOUDFLARE_WATERMARK_UID=watermark_id
```

## Support

For issues or feature requests, check:
1. Existing Django admin at `/admin/`
2. Application logs
3. Cloudflare Stream console
4. Django debug toolbar (if enabled)

---

**Built with ❤️ for Kadhai Shorts Content Management**