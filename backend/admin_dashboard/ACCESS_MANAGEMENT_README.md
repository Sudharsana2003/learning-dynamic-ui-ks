# CMS Access Management System

## Overview

The **Access Management** page provides a comprehensive interface for managing user access to the CMS and assigning role-based permissions. This page is accessible to users with **User Reader** role or higher.

## Features

### 🎯 **Matrix View**
- Visual grid showing all CMS users and their assigned roles
- Quick toggle switches for CMS access
- Dropdown selectors for role assignment by category
- Real-time updates with auto-save indicators

### 🔐 **Access Control**
- **Who can access**: User Readers, User Managers, User Admins, and Super Admins
- **Who can modify**: User Managers and User Admins can toggle access and assign roles
- **Protection**: Super Admin access cannot be removed

### 🎨 **Role Categories**

Roles are organized into four categories with three permission levels each:

1. **Content Management**
   - Content Admin (Full CRUD)
   - Content Manager (Create + Read)
   - Content Reader (Read only)

2. **User Management**
   - User Admin (Full CRUD)
   - User Manager (Create + Read)
   - User Reader (Read only)

3. **Coin Management**
   - Coin Admin (Full CRUD)
   - Coin Manager (Create + Read)
   - Coin Reader (Read only)

4. **Revenue & Analytics**
   - Revenue Admin (Full CRUD)
   - Revenue Manager (Create + Read)
   - Revenue Reader (Read only)

## Usage Guide

### Accessing the Page

Navigate to **Dashboard** → **Access Management** (requires User Reader+ role)

URL: `/dashboard/access-management/`

### Adding Users to CMS

1. Click **"Add User to CMS"** button (top right)
2. Search for user by email or phone number
3. Select the user from search results
4. Click **"Enable CMS Access"**
5. The user will appear in the matrix with CMS access enabled
6. Assign roles using the dropdown menus

### Managing CMS Access

#### Toggle CMS Access
- Use the **green/red toggle switch** to enable/disable CMS access
- When disabled, all roles are automatically removed
- Dropdowns become disabled when CMS access is off

#### Assigning Roles
- Each column has a dropdown for a role category
- Select the appropriate permission level (Admin/Manager/Reader)
- Changes are saved automatically
- A green "Changes saved" indicator appears bottom-right

#### Removing Access
- Click the **red X button** in the Actions column
- Confirms before removing all CMS access and roles
- Cannot be used on Super Admins (shows crown icon instead)

### Filtering Users

Use the filter section to find specific users:

- **Search**: Filter by name, email, or phone
- **CMS Access**: Show all users, only CMS enabled, or only disabled
- **Role Category**: Filter by specific role categories
- Click **Filter** to apply

## Permission Matrix

| Action | User Reader | User Manager | User Admin | Super Admin |
|--------|------------|--------------|------------|-------------|
| View Access Management | ✅ | ✅ | ✅ | ✅ |
| Toggle CMS Access | ❌ | ✅ | ✅ | ✅ |
| Assign Roles | ❌ | ✅ | ✅ | ✅ |
| Remove Access | ❌ | ❌ | ✅ | ✅ |
| Add Users to CMS | ❌ | ✅ | ✅ | ✅ |

## Technical Details

### API Endpoints

- `POST /dashboard/access-management/toggle-cms-access/` - Toggle user CMS access
- `POST /dashboard/access-management/assign-role/` - Assign role to user
- `POST /dashboard/access-management/remove-cms-access/` - Remove all access
- `GET /dashboard/access-management/search-users/` - Search non-CMS users
- `POST /dashboard/access-management/add-user/` - Add user to CMS

### Database Operations

- Updates `CustomUser.allow_cms_login` field
- Creates/deletes `UserCMSRole` records
- Maintains referential integrity with roles

### Frontend Features

- **Auto-save**: Changes are saved immediately with visual feedback
- **Optimistic UI**: Interface updates before server confirms
- **Error handling**: Reverts changes if server returns error
- **Search debouncing**: Reduces API calls during user search

## Best Practices

### For User Readers
- Monitor CMS user activity
- Report unauthorized access
- Review role assignments

### For User Managers/Admins
- Assign minimal necessary permissions (principle of least privilege)
- Remove CMS access for inactive users
- Use Content Reader role for view-only access
- Regularly audit role assignments

### For Super Admins
- Create at least one backup Super Admin
- Use Role Management page for Super Admin assignments
- Monitor all role changes via audit logs (if enabled)

## Troubleshooting

### User not appearing in matrix
- Check if **CMS Access** filter is set to "CMS Enabled"
- User may not have `allow_cms_login` enabled yet
- Use "Add User to CMS" to enable access

### Cannot modify roles
- Verify you have User Manager or User Admin role
- Cannot modify Super Admin roles from this page
- Use Role Management page for Super Admin changes

### Changes not saving
- Check browser console for errors
- Verify CSRF token is valid
- Ensure you have proper permissions

### Dropdown disabled
- CMS Access must be enabled first
- Toggle the switch to green before assigning roles

## Screenshots

### Main Interface
- Matrix view with user rows
- Toggle switches for CMS access
- Dropdown menus for role selection
- Filter controls at top

### Add User Modal
- Search functionality
- User selection
- Confirmation button

### Actions Column
- Remove access button for regular users
- Crown icon for Super Admins (protected)

## Related Pages

- **Role Management** (`/dashboard/roles/users/`) - Super Admin only, manages all roles including Super Admin
- **User List** (`/dashboard/users/`) - General user management (not CMS-specific)
- **User Detail** (`/dashboard/users/<id>/`) - Individual user details and history

## Security Notes

- All endpoints require authentication
- Role checks are performed server-side
- CSRF protection enabled on all POST requests
- Super Admin role cannot be removed via this interface
- Changes are logged (if audit logging is enabled)

## Future Enhancements

Potential improvements:
- [ ] Bulk role assignment
- [ ] Role templates (presets)
- [ ] Audit log viewer
- [ ] Email notifications on access changes
- [ ] Temporary access with expiration
- [ ] IP-based access restrictions
