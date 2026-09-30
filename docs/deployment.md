# Production Deployment

## Production topology

Phase 21 adds:

- MongoDB 8 with authenticated initialization.
- Qdrant with a pinned image version.
- Redis with AOF persistence.
- FastAPI backend running with configurable Uvicorn workers.
- Dedicated NCERT ingestion worker.
- Next.js production container.
- Nginx public edge for HTTP redirect and HTTPS routing.

## Preparation

```bash
cp backend/.env.prod.example backend/.env.prod
```

Replace all placeholder secrets and environment-specific URLs.

Provide TLS files outside Git:

```
deploy/nginx/certs/fullchain.pem
deploy/nginx/certs/privkey.pem
```

Start:

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Inspect:

```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f backend
docker compose -f docker-compose.prod.yml logs -f ncert-ingestion-worker
```

## Networking

Production Compose does not publish MongoDB, Redis, or Qdrant ports to the host. They are reachable only through the internal Compose network.

## Scaling

The FastAPI container supports multiple Uvicorn workers. MongoDB, Redis, and the application OpenAI client use bounded connection behavior configured through environment settings.

## Important limitation

The repository contains the production topology and deployment configuration, but production readiness still requires environment-specific verification, backups, monitoring, certificate lifecycle management, and representative load validation.
