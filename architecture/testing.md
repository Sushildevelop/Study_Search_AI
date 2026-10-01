# Testing

The test strategy focuses on behavior, boundaries, and failure modes.

## Run tests

```bash
cd backend
pytest -q
```

## Important test areas

### Authentication

Validate:

- password hashing
- invalid credentials
- JWT claims
- refresh rotation
- reuse detection
- logout
- session revocation

### Authorization

Validate:

- CUSTOMER restrictions
- STAFF permissions
- ADMIN operations
- resource ownership
- deactivated users

### Readiness

Each infrastructure dependency should be tested independently.

Expected behavior:

```text
all dependencies available → ready
any required dependency down → not_ready
```

### Quota

Test:

- first request
- remaining quota
- quota exhaustion
- UTC reset
- concurrent requests
- staff/admin exemption

### RAG

Test:

- metadata filters
- score threshold
- deduplication
- parent context
- insufficient evidence
- grounding verification
- bounded iteration count

### Language

Test:

- explicit English
- explicit Hindi
- explicit Hinglish
- automatic detection
- per-message override
- persisted language

### Animation

Test:

- valid scene
- duplicate element IDs
- invalid primitives
- timeline overflow
- unsupported executable content

### YouTube

Test:

- query construction
- language handling
- relevance scoring
- duplicate removal
- caching behavior
- rate limiting

## Testing principle

A passing unit test suite is not equivalent to production validation.

Deployment-specific concerns such as load, backups, TLS, external provider limits, and failure recovery must be tested against the target environment.
