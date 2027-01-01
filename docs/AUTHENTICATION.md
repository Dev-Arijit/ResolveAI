# Authentication and access control

## First administrator

Configure a dedicated MongoDB database and a random signing secret as described in the [README](../README.md). From the repository root, run this in an interactive PowerShell terminal.

```powershell
npm.cmd run admin:create
```

Enter a name, work email and password twice. The password prompts hide input. Use a new email. Existing accounts are never promoted or overwritten. The CLI exits without changes once an administrator exists. Run one bootstrap process at a time. Protect access to the machine and database.

Sign in at /login, open User Management and select Create user. Choose Employee or Support Agent. Share initial credentials privately and ask the person to change the password. There is no automatic first-login reset. Details shows role, status, department, creation date and last login. Review and confirm changes before they take effect.

## Follow one sign-in

1. **Registration.** The browser checks required fields and password confirmation. Express uses a strict Zod schema as the authoritative check. It trims and lowercases email, rejects unexpected fields including role and creates an Employee. A MongoDB unique index handles concurrent duplicate registrations. The user then signs in separately.
2. **Password storage.** Passwords are 12–128 characters with at least 12 after trimming outer whitespace. The original value, including spaces, is hashed. Argon2id uses a fresh random salt per password and parameters of 19 MiB, two iterations and parallelism one. The encoded hash contains the salt and settings for verification. Login verifies a guess against the stored hash. The application never needs to recover the original password. See [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
3. **Login.** Express normalizes the email and explicitly selects the usually hidden hash. Unknown emails still perform a verification against a dummy hash. Wrong passwords, unknown addresses and inactive accounts get the same 401 message. A successful login records lastLoginAt and sets a signed cookie.
4. **JWT.** A JSON Web Token carries claims. Here the subject is the user ID. Other claims include the session version, issuer, audience and expiration. The server signs with HS256 and verifies that exact algorithm. Signing detects changes. The payload can be read, so it contains no password or confidential profile data.
5. **Refresh.** The browser automatically includes the cookie when Axios uses withCredentials. AuthProvider asks GET /api/auth/me for a safe profile, waits for the result and chooses /employee, /support or /admin. It checks again when the window gains focus. JavaScript stores the profile in memory. No token goes to localStorage.
6. **Protected request.** Express verifies the JWT, then queries MongoDB for an active user with that ID and version. The users router requires the Administrator role from this fresh record. A role claim from a browser is never trusted.
7. **Revocation.** Logout increments sessionVersion and expires the cookie. A password change first verifies the current password, replaces the hash and increments the version. A role or status change also increments the version. Old cookies no longer match even after reactivation. Sensitive writes check the current version or allowed target role in the database update itself.

## Authentication vs authorization

Authentication answers “Who is making this request?” Authorization answers “May that person perform this action?” Missing or expired credentials return 401. An authenticated employee requesting the user list gets 403. Hiding the link in React improves navigation. Express enforces the decision even for a direct HTTP request.

| Role          | Working access                                                                    | Planned workspace links   |
| ------------- | --------------------------------------------------------------------------------- | ------------------------- |
| Employee      | Overview, profile, password, Settings, My Tickets                                 | AI Support                |
| Support Agent | Overview, profile, password, My Tickets, Assigned Tickets, Support Queue          | Knowledge Base            |
| Administrator | Overview, profile, password, Settings, User Management, My Tickets, Support Queue | Knowledge Base, Analytics |

The administrator API accepts only Employee and Support Agent as new roles and filters updates to those two existing roles. This protects every administrator, including the last active one. No account deletion endpoint exists.

## Cookies and cross-site request forgery

A browser can attach cookies automatically, so a malicious website might try to trigger a change on a signed-in user’s behalf. Every account write requires the exact configured Origin, Content-Type application/json and X-ResolveAI set to 1. This custom header forces a preflight for cross-origin browser requests. Express allows credentials for one configured origin. The header is public. Protection depends on browser origin rules and the server checks. See [OWASP CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).

The host-only cookie uses HttpOnly, SameSite=Strict and path /. Local HTTP uses the same localhost hostname across ports. Cookies are shared across ports on that host. In production use NODE_ENV=production, HTTPS on the same site for both apps and an exact HTTPS CLIENT_ORIGIN. Production sets Secure and the __Host- prefix. The API listens on localhost, so a production reverse proxy would terminate TLS. Review proxy and rate-limit configuration before deploying. HttpOnly restricts script access to cookie contents. An injected script could still issue requests, so XSS prevention remains important.

## API reference

[Ticket management](TICKET_MANAGEMENT.md) describes the additional authenticated ticket endpoints and per-request permissions.

Paths include the /api prefix. Success uses `{success:true,data:...}`. Failure uses `{success:false,error:{message:...}}`. Writes require the headers described above. Send an empty JSON object on logout.

| Method and path          | Access        | Body or query                                                                                                                   |
| ------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| GET /api/health          | Public        | Live API and database state                                                                                                     |
| POST /api/auth/register  | Public        | fullName, email, password, optional department                                                                                  |
| POST /api/auth/login     | Public        | email, password                                                                                                                 |
| GET /api/auth/me         | Signed in     | Current user                                                                                                                    |
| POST /api/auth/logout    | Signed in     | {}                                                                                                                              |
| PATCH /api/auth/profile  | Signed in     | fullName, optional department and avatar (blue, teal, violet or empty initials style)                                           |
| PATCH /api/auth/password | Signed in     | currentPassword, password (new)                                                                                                 |
| GET /api/users           | Administrator | Optional q, role, status and page. Returns items, total, page and pages with 10 per page. Details use the returned user record. |
| POST /api/users          | Administrator | Registration fields plus role                                                                                                   |
| PATCH /api/users/:id     | Administrator | role, status or both. Status is Active or Inactive.                                                                             |

Creates return 201. Other successes return 200. Invalid data returns 400, duplicate email 409, unsupported content 415, rate limit 429 and unavailable account configuration 503. Search uses escaped literal text. Validated strings and explicit update fields keep client-provided query operators out of database commands.

## Design trade-offs and interview questions

- **Why read MongoDB when a JWT already exists?** Each request costs a database read, but disabled accounts and changed permissions take effect on the next protected request. An already displayed page may remain visible until a request or focus check.
- **How long does access last?** Eight hours from sign-in. There is no refresh token. Logout signs out every device. Per-device logout would need separate session records.
- **What stops repeated guesses?** Login, registration and password changes share a 15-request budget per IP per 15 minutes. The limiter is process-local, resets on restart and can affect users behind a shared IP.
- **What remains before wider use?** Public signup does not verify email ownership. Duplicate registration reveals that an address exists. There is no MFA, recovery flow, audit log or forced password reset. Initial admin recovery requires trusted operator intervention. The avatar is a colored monogram, with no file uploads.
- **How do I verify it?** Run `npm.cmd test` with local MongoDB running. The test process chooses a fresh random local database and removes only that database afterward. Follow the three-role walkthrough in the README for browser checks.
