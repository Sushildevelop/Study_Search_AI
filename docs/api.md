# API Guide

Base prefix: `/api/v1`

## Health

- `GET /health` — liveness.
- `GET /health/ready` — dependency readiness.

## Authentication

- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`

Access tokens are short-lived. Refresh tokens use an HttpOnly cookie and server-side session tracking.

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
