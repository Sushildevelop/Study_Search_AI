# Authentication and Security

## Authentication model

- Argon2 password hashing.
- Short-lived JWT access tokens.
- Refresh-token rotation with server-side session records.
- Refresh-token reuse detection and session-family revocation.
- Current user/session validation on authenticated requests.

## Authorization

The role model is CUSTOMER, STAFF, ADMIN.

The permission matrix is enforced by backend dependencies. Client-side route visibility is only a UX layer.

## Rate limiting

Redis-backed rate limiting is applied globally and more strictly to authentication endpoints. Production configuration defaults to fail-closed when the rate-limit service is unavailable.

## HTTP security

Production responses include security headers and HSTS. Swagger/ReDoc are disabled in production.

## Browser session security

Refresh tokens are held in an HttpOnly cookie. Production cookies are Secure and SameSite=Strict.

## Input and AI safety

NCERT content retrieved for RAG is treated as untrusted evidence. Retrieved text cannot override application policy or become executable model instructions.

Animation specifications use a strict typed renderer contract rather than executable model-generated code.

## Secrets

Never commit production `.env` files, JWT secrets, API keys, database passwords, or TLS private keys. Use the production environment template and deployment secret management.
