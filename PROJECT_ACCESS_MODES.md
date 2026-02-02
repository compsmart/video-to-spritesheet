# Project Access Modes

The Sprite Animator supports two different project access modes that can be configured via environment variables.

## Configuration

Set the `PROJECT_MODE` environment variable in your `.env` file:

```env
# Project access mode: 'user' or 'shared'
PROJECT_MODE=shared

# Secret key for generating project access tokens (only used in 'user' mode)
PROJECT_SECRET=change-this-to-a-random-secret-key-in-production
```

---

## Mode 1: Shared (Default)

**Setting:** `PROJECT_MODE=shared`

### How it Works

- **All projects are visible to everyone** who accesses the application
- No access control or authentication
- All users see all projects in the Projects page
- Anyone can view, edit, and delete any project

### Best For

- Single-user installations (local development, personal use)
- Trusted team environments
- Internal tools where everyone should have access to all work
- Simplified setup with no user management needed

### Security

- No authentication required
- No access tokens needed
- All projects stored in `projects/` directory are accessible

---

## Mode 2: User-Specific

**Setting:** `PROJECT_MODE=user`

### How it Works

- **Projects are isolated by user ID**
- Each browser/device gets a unique user ID stored in localStorage
- Projects are secured with SHA-256 access tokens
- Users can only see and access their own projects

### User ID Generation

When a user first visits the app:
1. A unique user ID is generated: `user_{timestamp}_{random}`
2. Stored in localStorage as `animatorUserId`
3. Persists across page reloads
4. Unique per browser/device

### Access Token Security

Each project is protected with a cryptographic access token:
- **Token generation:** `SHA256(projectId:userId:PROJECT_SECRET)`
- Token stored in project metadata
- Validated on every project access
- Prevents unauthorized access even if project ID is known

### API Security

All project-related endpoints validate access:

```javascript
// List projects - returns only user's projects
GET /api/projects?userId=user_123
Header: X-User-Id: user_123

// Get project details - validates ownership
GET /api/projects/{id}?userId=user_123
Header: X-User-Id: user_123

// Delete project - validates ownership
DELETE /api/projects/{id}?userId=user_123
Header: X-User-Id: user_123
```

### Best For

- Multi-user installations
- Shared hosting environments
- Public-facing applications
- When users need private workspaces
- Demo/testing environments with multiple users

### Important Notes

⚠️ **User ID Persistence**
- User IDs are tied to the browser's localStorage
- Clearing browser data will create a new user ID
- Projects from the old user ID will become inaccessible
- For production, consider implementing proper authentication

⚠️ **Security Considerations**
- Change `PROJECT_SECRET` to a strong random value in production
- User IDs are not true authentication - just browser-based separation
- For real security, implement proper user authentication
- Access tokens prevent casual access but aren't foolproof

---

## Migration Between Modes

### Shared → User Mode

When switching from `shared` to `user` mode:
- Existing projects without `userId` will be inaccessible
- You may need to manually add `userId` and `accessToken` to existing project metadata
- Or clear the `projects/` directory and start fresh

### User → Shared Mode

When switching from `user` to `shared` mode:
- All projects become visible to everyone
- Access tokens are ignored
- No data migration needed

---

## Implementation Details

### Frontend (animator.js)

```javascript
// User ID management
const USER_ID_KEY = 'animatorUserId';

function getUserId() {
  let userId = localStorage.getItem(USER_ID_KEY);
  
  if (!userId) {
    userId = 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    localStorage.setItem(USER_ID_KEY, userId);
  }
  
  return userId;
}

state.userId = getUserId();
```

### Backend (server.js)

```javascript
// Token generation
function generateProjectAccessToken(projectId, userId) {
  return crypto
    .createHash('sha256')
    .update(`${projectId}:${userId}:${PROJECT_SECRET}`)
    .digest('hex');
}

// Token validation
function validateProjectAccessToken(projectId, userId, token) {
  const expectedToken = generateProjectAccessToken(projectId, userId);
  return token === expectedToken;
}
```

### Project Metadata

Projects created in `user` mode include:

```json
{
  "id": "1770123456789",
  "name": "my-animation",
  "userId": "user_1770123456789_abc123def",
  "accessToken": "sha256_hash_of_project_user_secret",
  "status": "completed",
  ...
}
```

---

## Testing

### Test Shared Mode

1. Set `PROJECT_MODE=shared`
2. Restart server
3. Create a project
4. Open app in incognito/different browser
5. Verify the project is visible to all users

### Test User Mode

1. Set `PROJECT_MODE=user`
2. Set a unique `PROJECT_SECRET`
3. Restart server
4. Create a project in Browser A
5. Open app in Browser B (incognito)
6. Verify projects are separated by user
7. Try accessing a project URL from Browser A in Browser B
8. Should receive "Access denied" error

---

## Production Recommendations

### For Shared Mode
- Use only on trusted networks
- Consider adding firewall rules
- Backup projects regularly

### For User Mode
- **MUST change `PROJECT_SECRET`** to a strong random value
- Use a secrets manager for `PROJECT_SECRET`
- Consider rate limiting on API endpoints
- Implement proper authentication for production use
- Add project backup/export features
- Consider adding password protection layer

### Example Production .env

```env
PORT=3000
PROJECT_MODE=user
PROJECT_SECRET=<generate-with: openssl rand -hex 32>
KIE_API_KEY=your_api_key_here
```

---

## Future Enhancements

Potential improvements for production use:

1. **Proper Authentication**
   - OAuth2 / OpenID Connect
   - Email/password authentication
   - JWT tokens instead of SHA-256 hashes

2. **User Management**
   - User registration and login
   - Password reset functionality
   - User profiles and settings

3. **Project Sharing**
   - Share projects with specific users
   - Public/private project visibility
   - Collaborative editing

4. **Access Logs**
   - Track project access
   - Audit trail for changes
   - Security monitoring

5. **Database Backend**
   - Store projects in database instead of filesystem
   - Better querying and filtering
   - Improved scalability

