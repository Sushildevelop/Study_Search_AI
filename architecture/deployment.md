# Deployment

## Local stack

Development infrastructure:

```text
MongoDB
Qdrant
Redis
```

Start:

```bash
docker compose up -d mongodb qdrant redis
```

The application can then run locally outside Docker for faster development.

## Production topology

```text
                    Internet
                       │
                       ▼
                    Nginx
                 /          \
                /            \
               ▼              ▼
          FastAPI            Next.js
             │
      ┌──────┼─────────┐
      ▼      ▼         ▼
   MongoDB  Redis    Qdrant
      ▲
      │
      │
 NCERT Worker
```

Production services communicate through an internal Docker network.

MongoDB, Redis, and Qdrant ports are not published to the public host interface.

## Containers

Production images include:

```text
backend/Dockerfile.prod
backend/Dockerfile.worker.prod
frontend/Dockerfile.prod
```

The application images run as non-root users.

## Nginx

Nginx is the public HTTP/HTTPS edge.

Routing:

```text
/api/*  → FastAPI
/*      → Next.js
```

TLS certificates are deployment-provided and should not be committed to source control.

## MongoDB

Production MongoDB uses authenticated credentials supplied through environment variables.

Backups must be configured at the infrastructure level.

## Redis

Redis persistence uses AOF in the production Compose configuration.

Redis is still treated as infrastructure for transient/low-latency state; durable business history remains in MongoDB.

## Qdrant

The production configuration pins the Qdrant image instead of using `latest`.

## Scaling

FastAPI can be horizontally scaled through backend worker configuration.

The NCERT worker can be scaled independently.

Before increasing concurrency, validate:

- MongoDB connection pool sizing
- Redis capacity
- Qdrant throughput
- OpenAI rate limits
- YouTube API limits
- worker memory
- host CPU
- request latency

## Deployment validation

Production should not be considered validated solely because containers start.

Verify:

1. TLS termination
2. database authentication
3. readiness checks
4. API authentication
5. refresh-token rotation
6. RAG retrieval
7. ingestion
8. vector indexing
9. quota enforcement
10. frontend routing
11. logs
12. backups
13. restore procedure
14. load behavior
