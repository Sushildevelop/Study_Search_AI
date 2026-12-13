# API Guide

Base prefix: `/api/v1`

## Health

- `GET /health` — liveness.
- `GET /health/ready` — dependency readiness.

## Authentication

Customers sign up themselves; staff and admin accounts are created by an administrator.

| Endpoint | Purpose |
| --- | --- |
| `POST /auth/register` | Create a customer account (status `pending_verification`) and email a 6-digit code. |
| `POST /auth/email/verify` | Verify the email with the code; signs the user in. |
| `POST /auth/otp/send` | (Re)send a code. `purpose`: `email_verification` or `password_reset`. Always `202`. |
| `POST /auth/login` | Sign in. Returns the access token and sets the refresh cookie. |
| `POST /auth/refresh` | Rotate the refresh cookie and return a new access token and the user. |
| `POST /auth/logout` | Revoke the current session. |
| `POST /auth/logout-all` | Revoke every session of the current user. |
| `GET /auth/me` | Current user. |
| `GET /auth/sessions`, `DELETE /auth/sessions/{id}` | List and revoke signed-in devices. |
| `POST /auth/password/forgot` | Email a password reset code. Always `202`. |
| `POST /auth/password/verify-code` | Exchange the code for a short-lived, single-use `reset_token`. |
| `POST /auth/password/reset` | Set a new password with the `reset_token`; signs out all devices. |
| `POST /auth/password/change` | Change password (signed in); signs out other devices. |
| `PATCH /users/me` | Update name and language. |

Admin: `POST /admin/staff` (create staff/admin with a temporary password), `GET /admin/users?q=&role=&status=`,
`PATCH /admin/users/{id}`, `POST /admin/users/{id}/sessions/revoke`, `DELETE /admin/sessions/{id}`,
`GET /admin/dashboard?range=7d|30d|90d` (see [admin-dashboard.md](admin-dashboard.md)),
`GET /admin/audit-logs?action=&actor_user_id=&target_id=` (`action` matches a prefix such as `billing.`).
`GET /admin/billing/subscriptions` also accepts `q` (customer email, name or Razorpay subscription id) and returns
`user_name` / `user_email`.

Access tokens are short-lived. Refresh tokens use an HttpOnly cookie scoped to `/api/v1/auth` and server-side session tracking.

Errors are returned as `{"detail": "<message>", "code": "<code>"}`. Codes clients act on include
`email_not_verified`, `password_change_required`, `account_locked`, `account_inactive`, `invalid_credentials`,
`invalid_otp`, `otp_expired`, `otp_attempts_exceeded`, `email_taken`, `session_expired`, `token_expired` and
`refresh_conflict`. Validation errors keep FastAPI's `422` shape.

Create the first administrator with `python -m app.cli create-admin --email admin@example.com --name "Site Admin"`
(the password is prompted for, or read from `ADMIN_PASSWORD`).

## Chat

- Create, list, update, archive, and retrieve chat sessions.
- Send a normal chat message.
- Stream a chat response through the SSE contract.
- Submit assistant-message feedback.
- Retrieve supported chat languages.

Chat answers carry persisted NCERT citations and grounding metadata.

## Usage

- `GET /usage/me` — current daily quota.
- `GET /usage/history` — durable usage history.

Default customer quota: 50 AI questions per UTC day.

## NCERT and ingestion

Admin/content operations expose NCERT book discovery and ingestion lifecycle operations. Ingestion is queued so large PDF processing does not run inside the API request.

## Learning media

- YouTube educational recommendations are supplemental learning media.
- Animation endpoints produce validated renderer-safe scene specifications.

## Admin and staff

Administrative and staff routes remain permission protected. A frontend role or route does not grant access by itself.

## Error behavior

Authentication, authorization, rate-limit, validation, quota, and dependency failures are surfaced as API errors rather than silently converted into successful responses.

## Mistake detector

`/mistakes/*`: upload answer photos or a PDF, poll the check, read the pinned report. See
[mistake-detector.md](mistake-detector.md).

## Dashboards and animated explanations

* Learner: `GET /usage/insights` (streak, 12-week activity, chapters explored, recent chats).
* Staff (`reports:read`): `GET /staff/overview?range=7d|30d`, `GET /staff/reviews?status=open|resolved|dismissed|all`;
  `POST /staff/reviews/{feedback_id}` with `{resolution: resolved|dismissed, note?}` (`reviews:manage`);
  `GET /staff/learners?q=&sort=recent|active` (`users:read`). Re-rating an answer reopens its review.
* Chat: `POST /chat/messages/{id}/explainer` (generate once, one AI question) and `GET` (free replay). See
  [explainers.md](explainers.md).
