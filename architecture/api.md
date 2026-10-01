# API Reference

Base URL in local development:

```text
http://localhost:8000/api/v1
```

Authentication is required for protected endpoints.

## Authentication

```http
POST /auth/register
POST /auth/login
POST /auth/refresh
POST /auth/logout
GET  /users/me
```

Public registration creates CUSTOMER users only.

Refresh tokens are delivered through HttpOnly cookies rather than JSON responses.

## Chat

```http
POST /chat/sessions
GET  /chat/sessions
GET  /chat/sessions/{session_id}
POST /chat/sessions/{session_id}/messages
POST /chat/sessions/{session_id}/messages/stream
POST /chat/messages/{message_id}/feedback
```

Chat requests enforce session ownership and customer quota rules.

## Streaming events

The SSE endpoint emits a typed event sequence:

```text
start
user_message
token
citations
quota
done
error
```

Clients should tolerate an `error` event and should not assume every stream reaches `done`.

## Languages

```http
GET /chat/languages
```

Supported values:

```text
en
hi
hinglish
```

## Usage

```http
GET /usage/me
GET /usage/history
```

Usage responses expose current quota state and historical daily usage.

## YouTube

```http
POST /youtube/recommendations
```

Recommendations are educational supplements and do not consume the AI tutoring quota.

## Animations

```http
POST /animations/specifications
```

The endpoint returns a validated renderer-neutral scene specification.

The renderer contract is intentionally constrained to safe primitives.

## Health

```http
GET /health
GET /health/ready
```

`/health` checks process liveness.

`/health/ready` checks required dependencies independently and reports failure when a required dependency is unavailable.

## Administrative APIs

Administrative routes cover:

- user listing
- role/status/profile/language management
- session revocation
- audit-log access
- operational metrics
- access checks

Role assignment and account administration remain restricted to ADMIN-level operations.

## API design expectations

- Validate all input at the boundary.
- Resolve authorization server-side.
- Enforce resource ownership.
- Keep error responses structured.
- Do not expose internal prompts or model reasoning.
- Do not expose secrets or provider credentials.
- Preserve backward compatibility when changing streaming event contracts.
