# Operations Runbook

## Health

Check:

```
GET /api/v1/health
GET /api/v1/health/ready
```

Liveness only confirms the API process. Readiness checks its required dependencies.

## Backend logs

```bash
docker compose --env-file backend/.env.prod -f docker-compose.prod.yml logs -f backend
```

## Ingestion worker

```bash
docker compose --env-file backend/.env.prod -f docker-compose.prod.yml logs -f ncert-ingestion-worker
```

Use the ingestion APIs to inspect job state, progress, failures, retry, and cancellation behavior.

## Redis

Redis supports quota, rate limiting, caching, and queue infrastructure. Quota state is the low-latency enforcement layer; MongoDB keeps durable usage records.

## Qdrant

Qdrant stores the NCERT retrieval index. MongoDB remains the content source of truth. If an index needs repair, reindex from authoritative MongoDB-backed NCERT chunks instead of treating Qdrant as the only source.

## Incident priorities

### AI answers look ungrounded
Check RAG retrieval results, score thresholds, Qdrant health, NCERT document status, and evidence grading.

### Customers receive quota errors unexpectedly
Check Redis health, quota keys, configured daily limit, and durable DailyUserUsage records.

### Authentication failures increase
Check Redis rate limiting, session revocation state, refresh-token records, and JWT configuration.

### Ingestion is stuck
Check worker logs, Redis queue state, MongoDB connectivity, document storage volume, and ingestion job status.

## Recovery principle

Prefer restoring from MongoDB/authoritative documents and replaying deterministic indexing work rather than treating generated/vectorized state as the sole source of truth.
