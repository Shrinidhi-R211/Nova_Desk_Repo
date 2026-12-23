# Nova Desk Server — Users and Authentication Foundation

## 1. Install

```bash
npm install
```

Copy `.env.example` to `.env`, then set a real MongoDB connection string and a randomly generated `JWT_SECRET` (at least 32 characters). Never commit `.env`.

## 2. Create the first Admin

Set `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and optionally `ADMIN_DESIGNATION` in `.env`. Use a unique password of at least 12 characters.

```bash
npm run create:admin
```

The script refuses to overwrite an existing account. Remove the temporary `ADMIN_*` values from `.env` after the initial Admin has been created.

## 3. Start the API

```bash
npm run dev
```

## 4. User/authentication endpoints

### Create an invitation (Admin only)

`POST /api/users/invitations`

Header: `Authorization: Bearer <admin-jwt>`

```json
{
  "firstName": "Alex",
  "lastName": "Morgan",
  "email": "alex@example.com",
  "designation": "Developer",
  "department": "Engineering",
  "systemRole": "Employee"
}
```

In development only, the response includes `developmentOnly.activationToken` so the activation flow can be tested before an email provider is connected. In production, the token is never returned; connect an email provider to send the activation link.

### Activate an invited account

`POST /api/auth/activate`

```json
{
  "token": "<activation-token-from-development-invitation-response>",
  "password": "A-unique-password-at-least-12-chars"
}
```

Invitation tokens expire after 24 hours and only their SHA-256 hashes are stored.

### Sign in

`POST /api/auth/login`

```json
{
  "email": "alex@example.com",
  "password": "A-unique-password-at-least-12-chars"
}
```

The response returns a short-lived JWT and a safe user profile. Send the token on protected requests as `Authorization: Bearer <token>`.

### Sign out

`POST /api/auth/logout`

Requires a valid Bearer token. It records `user_lastLogoutAt`; the client must discard its token. Since JWTs are stateless, this endpoint does not revoke a copied token before expiry. Server-side revocation will be implemented with the planned `authSessions` collection.

## 5. Security and implementation notes

- Passwords are hashed with bcryptjs (12 salt rounds) before saving. Plaintext passwords are never stored.
- `user_passwordHash` and invitation token hashes are excluded from normal Mongoose queries.
- Only Admins can create invitations; users cannot self-register or choose their own role.
- The backend checks account status and role. Deactivated/suspended accounts cannot authenticate.
- `user_id` is a Mongoose virtual exposing MongoDB's `_id` as a string; it is not a second stored identifier.
- Attendance clock-in/clock-out records belong in a separate future `attendance` collection, not inside the user document.
- `user_lastLoginAt` and `user_lastLogoutAt` are account activity summaries, not a complete session history.
- Email delivery is not configured yet. Production invitation delivery must be connected before enabling production invitations.
- Add rate limiting, audit logging, and refresh-token/session revocation before production launch.

# Nova Desk Server — Users and Authentication Foundation

## 1. Install

```bash
npm install
```

Copy `.env.example` to `.env`, then set a real MongoDB connection string and a randomly generated `JWT_SECRET` (at least 32 characters). Never commit `.env`.

## 2. Create the first Admin

Set `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and optionally `ADMIN_DESIGNATION` in `.env`. Use a unique password of at least 8 characters.

```bash
npm run create:admin
```

The script refuses to overwrite an existing account. Remove the temporary `ADMIN_*` values from `.env` after the initial Admin has been created.

## 3. Start the API

```bash
npm run dev
```

## 4. User/authentication endpoints

### Create an invitation (Admin: any role, Manager: Employee only)

`POST /api/users/invitations`

Header: `Authorization: Bearer <admin-jwt>`

```json
{
  "firstName": "Alex",
  "lastName": "Morgan",
  "email": "alex@example.com",
  "designation": "Developer",
  "department": "Engineering",
  "systemRole": "Employee"
}
```

The activation link is emailed. If `RETURN_DEV_TOKENS=true` and `NODE_ENV` is not `production`, the response also includes `developmentOnly.activationToken`.

### Resend an invitation

`POST /api/users/invitations/resend` with `{ "email": "alex@example.com" }`

For a link that expired or an email that failed. The earlier link stops working. Managers can only resend Employee invitations they created.

### Activate an invited account

`POST /api/auth/activate`

```json
{
  "token": "<activation-token-from-development-invitation-response>",
  "password": "A-unique-password"
}
```

Invitation tokens expire after 24 hours and only their SHA-256 hashes are stored.

### Sign in

`POST /api/auth/login`

```json
{
  "user_email": "alex@example.com",
  "password": "A-unique-password"
}
```

The response returns a short-lived JWT and a safe user profile. Send the token on protected requests as `Authorization: Bearer <token>`.

### Sign out

`POST /api/auth/logout`

Requires a valid Bearer token. It records `user_lastLogoutAt`; the client must discard its token. Since JWTs are stateless, this endpoint does not revoke a copied token before expiry. Server-side revocation will be implemented with the planned `authSessions` collection.

### Forgot and reset password

- `POST /api/auth/forgot-password` with `{ "user_email": "..." }`
- `POST /api/auth/reset-password` with `{ "token": "...", "password": "..." }`

Reset links expire after 30 minutes and work once.

### Other endpoints

All need a Bearer token.

| Path | Methods | Who |
| --- | --- | --- |
| `/api/customers`, `/api/customers/:id` | GET | Everyone (Employees: customers linked to their tasks) |
| `/api/customers`, `/api/customers/:id` | POST, PATCH | Admin, Manager |
| `/api/tasks`, `/api/tasks/:id` | GET, PATCH | Everyone (Employees: own tasks, status only) |
| `/api/tasks` | POST | Admin, Manager |
| `/api/reporting-relationships`, `/:id` | GET | Admin, Manager (own links) |
| `/api/reporting-relationships`, `/:id`, `/:id/deactivate` | POST, PATCH | Admin |

## 5. Security and implementation notes

- Passwords are hashed with bcryptjs (12 salt rounds) before saving. Plaintext passwords are never stored.
- `user_passwordHash` and invitation token hashes are excluded from normal Mongoose queries.
- Admins and Managers can create invitations; users cannot self-register or choose their own role.
- The backend checks account status and role. Deactivated/suspended accounts cannot authenticate.
- `user_id` is a Mongoose virtual exposing MongoDB's `_id` as a string; it is not a second stored identifier.
- Attendance clock-in/clock-out records belong in a separate future `attendance` collection, not inside the user document.
- `user_lastLoginAt` and `user_lastLogoutAt` are account activity summaries, not a complete session history.
- Email goes through the SMTP settings in `.env`.
- Add audit logging and refresh-token/session revocation before production launch.
