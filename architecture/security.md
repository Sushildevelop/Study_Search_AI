# Security

Security is treated as a system property rather than a single authentication feature.

## Authentication

Passwords are hashed with Argon2.

Access tokens are short-lived JWTs.

Refresh tokens are:

- stored in HttpOnly cookies
- persisted as server-side sessions
- rotated
- checked for reuse
- associated with token/session families

Detected refresh-token reuse can trigger session-family revocation.

## Authorization

Supported roles:

```text
CUSTOMER
STAFF
ADMIN
```

Public clients cannot self-select STAFF or ADMIN.

The backend does not trust role values supplied by the frontend.

Authorization uses the current database user state rather than relying solely on a stale token claim.

## Session ownership

Conversation, message, and other user-owned resources must be checked against the authenticated principal before access or mutation.

Archived conversations cannot accept new messages.

## AI security

Retrieved NCERT content is treated as untrusted data.

It cannot:

- change system instructions
- change application policy
- grant permissions
- execute code
- override safety constraints

The RAG pipeline uses evidence grading and grounding verification before accepting an answer.

When evidence is insufficient, the system returns a controlled insufficient-evidence response instead of fabricating support.

## Upload security

NCERT uploads are protected by:

- MIME validation
- extension validation
- configurable size limits
- SHA-256 deduplication
- controlled storage paths
- asynchronous processing

## Animation security

The AI produces a typed scene specification rather than executable frontend code.

Arbitrary:

- JavaScript
- HTML
- CSS
- SVG
- URLs
- external assets

are not accepted as renderer instructions.

## Rate limiting and quotas

Redis provides low-latency enforcement for request limits and customer AI quotas.

Quota admission is atomic to avoid race conditions under concurrent requests.

## Secrets

Production secrets must be injected through environment/deployment configuration.

Never commit:

- API keys
- JWT secrets
- database credentials
- TLS private keys
- refresh tokens
- user credentials
