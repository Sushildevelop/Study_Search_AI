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

Change every value marked `[REQUIRED]` (secrets, public URLs, SMTP, OpenAI key; Razorpay live keys when you
sell Pro). The file is used twice: it fills the `${...}` variables in `docker-compose.prod.yml` (MongoDB
credentials, worker count, frontend build URL) and it is the environment of every backend container. That is
why every production compose command below passes `--env-file backend/.env.prod`; without it MongoDB starts
without credentials. `MONGODB_URI`, `QDRANT_URL`, `REDIS_URL` and `APP_ENV` are set by the compose file.

Provide TLS files outside Git:

```
deploy/nginx/certs/fullchain.pem
deploy/nginx/certs/privkey.pem
```

Start:

```bash
docker compose --env-file backend/.env.prod -f docker-compose.prod.yml up -d --build
```

Inspect:

```bash
docker compose --env-file backend/.env.prod -f docker-compose.prod.yml ps
docker compose --env-file backend/.env.prod -f docker-compose.prod.yml logs -f backend
docker compose --env-file backend/.env.prod -f docker-compose.prod.yml logs -f ncert-ingestion-worker
```

## Networking

Production Compose does not publish MongoDB, Redis, or Qdrant ports to the host. They are reachable only through the internal Compose network.

## Scaling

The FastAPI container supports multiple Uvicorn workers. MongoDB, Redis, and the application OpenAI client use bounded connection behavior configured through environment settings.

## Important limitation

The repository contains the production topology and deployment configuration, but production readiness still requires environment-specific verification, backups, monitoring, certificate lifecycle management, and representative load validation.

## Upgrading an existing database

Startup creates new indexes but never drops or changes existing ones, because several processes start at
the same time. When a release changes an index (for example makes it unique), the API stops at startup and
says so. Run the sync once from a single container, then start everything again:

```bash
docker compose --env-file backend/.env.prod -f docker-compose.prod.yml run --rm backend python -m app.cli sync-indexes
```

If it reports duplicate rows, remove the duplicates it names and run it again.
