# Authentication

POST_WOMAN uses [Better Auth](https://www.better-auth.com) for identity and sessions
(ADR-005). Authorization is handled by POST_WOMAN itself; see `workspaces.md`.

## Where things live

| Concern                                 | File                                          |
| --------------------------------------- | --------------------------------------------- |
| Better Auth server config               | `apps/web/src/server/auth.ts`                 |
| Auth HTTP endpoints (`/api/auth/*`)     | `apps/web/src/app/api/auth/[...all]/route.ts` |
| Browser client                          | `apps/web/src/lib/auth-client.ts`             |
| Session helpers for pages / routes      | `apps/web/src/server/session.ts`              |
| Optimistic route guard                  | `apps/web/src/proxy.ts`                       |
| Email provider + templates              | `apps/web/src/server/email/`                  |
| Shared validation (password rules etc.) | `packages/shared/src/auth.ts`                 |

## Flows

| Flow            | UI                              | Endpoint                                                   | Notes                                                                                                                                             |
| --------------- | ------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Register        | `/register`                     | `POST /api/auth/sign-up/email`                             | Creates the user, then the `user.create.after` hook provisions the default personal workspace (ADR-014). A verification email is sent on sign-up. |
| Sign in         | `/login`                        | `POST /api/auth/sign-in/email`                             | `?next=` is honored only for same-origin relative paths.                                                                                          |
| Sign out        | account menu                    | `POST /api/auth/sign-out`                                  |                                                                                                                                                   |
| Verify email    | link in email → `/verify-email` | `GET /api/auth/verify-email`                               | Signs the user in after verification. Resend from the login error or `/settings/profile`.                                                         |
| Forgot password | `/forgot-password`              | `POST /api/auth/request-password-reset`                    | Same response whether or not the account exists (no account enumeration).                                                                         |
| Reset password  | link → `/reset-password?token=` | `POST /api/auth/reset-password`                            | Token valid for 1 hour, single use. **All sessions are revoked** on reset.                                                                        |
| Change password | `/settings/security`            | `POST /api/auth/change-password`                           | Requires the current password and signs out all other sessions.                                                                                   |
| Sessions        | `/settings/security`            | `list-sessions`, `revoke-session`, `revoke-other-sessions` |                                                                                                                                                   |
| Profile         | `/settings/profile`             | `POST /api/auth/update-user`                               | Display name. Changing email is not offered yet.                                                                                                  |

## Security settings

- **Password hashing:** Better Auth default (scrypt). Length 10–128 characters.
- **Sessions:** database-backed, 7-day expiry, renewed at most once a day. Cookie prefix
  `post_woman`, `HttpOnly`, `SameSite=Lax`, `Secure` when `BETTER_AUTH_URL` is https.
- **CSRF:** Better Auth checks `Origin` against `trustedOrigins` (= `BETTER_AUTH_URL`).
  POST_WOMAN's own mutating routes also require a same-origin `Origin` header
  (`assertSameOrigin` in `server/http.ts`).
- **Rate limits** (per IP, in memory): sign-in 10/min, sign-up 5/min, password-reset
  request 5/5 min, verification email 5/5 min, change password 5/min, everything else
  100/min. In-memory limits apply per process; a multi-instance deployment needs shared
  storage (Stage 6).
- **Email verification enforcement:** `AUTH_REQUIRE_EMAIL_VERIFICATION=true` blocks sign-in
  for unverified accounts and resends the verification link when they try to sign in.

## Email delivery honesty

With `EMAIL_PROVIDER=console`, no email leaves the server. The UI says so explicitly
("Email delivery is not configured on this server, so no email was sent") instead of
claiming an email was sent.
