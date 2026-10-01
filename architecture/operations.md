# Operations

## Health

```http
GET /api/v1/health
GET /api/v1/health/ready
```

Liveness answers:

> Is the API process running?

Readiness answers:

> Can the API reach the dependencies required to serve traffic?

## Dependency checks

Readiness covers:

- MongoDB
- Redis
- Qdrant

A dependency failure should be visible as a readiness failure rather than being hidden behind a generic healthy response.

## Common failure areas

### MongoDB unavailable

Check:

```bash
docker compose ps mongodb
docker compose logs mongodb
```

Confirm the configured URI and credentials.

### Redis unavailable

Check:

```bash
docker compose ps redis
docker compose logs redis
```

Quota, cache, rate limiting, and queue-related functionality can be affected.

### Qdrant unavailable

Check:

```bash
docker compose ps qdrant
docker compose logs qdrant
```

Retrieval and indexing operations depend on Qdrant.

### Ingestion failure

Inspect the ingestion job state first.

Useful states:

```text
pending
processing
completed
failed
cancelled
```

Do not repeatedly upload the same document before checking whether SHA-256 deduplication has already identified it.

### Retrieval problems

Check:

1. Is the document active?
2. Does the chunk exist in MongoDB?
3. Was the embedding generated?
4. Does the Qdrant point exist?
5. Are metadata filters too restrictive?
6. Is the similarity threshold too high?
7. Is the configured collection/model correct?

### Quota problems

Check:

- Redis connectivity
- UTC boundary
- user role
- quota key
- atomic admission behavior
- durable MongoDB usage record

## Logs

Application logs should contain enough context to diagnose failures without exposing:

- passwords
- access tokens
- refresh tokens
- API keys
- private document contents
- sensitive user information

## Recovery principle

Prefer restoring from the authoritative source.

For example:

```text
MongoDB content
      │
      ▼
rebuild embeddings
      │
      ▼
recreate Qdrant index
```

Do not treat a stale vector index as the authoritative copy of NCERT content.
