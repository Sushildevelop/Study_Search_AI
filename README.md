# StudySearch AI

StudySearch AI is a production-oriented bilingual NCERT learning platform built around grounded AI tutoring, semantic retrieval, educational recommendations, and interactive visual explanations.

## Architecture direction
- FastAPI + Python 3.13 backend
- MongoDB + Beanie for application data
- Qdrant for NCERT vector retrieval
- Redis for caching, quotas, and background-job infrastructure
- OpenAI for chat and embeddings
- Next.js + TypeScript frontend
- Docker Compose for local infrastructure
- No Kafka

## Phase 1 — Foundation
Completed and merged into `main`: repository structure, FastAPI foundation, configuration, frontend foundation, Docker Compose baseline, and health endpoint.

## Phase 2 — Infrastructure
Implemented on `feature/phase-2-infrastructure`:
- Async MongoDB, Redis, and Qdrant client lifecycle modules
- FastAPI shutdown cleanup
- `GET /api/v1/health` liveness endpoint
- `GET /api/v1/health/ready` dependency readiness endpoint
- Docker healthchecks for MongoDB, Qdrant, and Redis
- Backend startup dependency ordering through Compose health conditions
- Readiness success/failure tests

### Local infrastructure

Create `backend/.env` from `backend/.env.example`, then start the infrastructure:

```bash
docker compose up -d mongodb qdrant redis
```

Start the backend locally:

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Health endpoints:
- `GET http://localhost:8000/api/v1/health`
- `GET http://localhost:8000/api/v1/health/ready`

Run backend tests:

```bash
cd backend
pytest -q
```

The readiness endpoint reports MongoDB, Redis, and Qdrant independently and returns `not_ready` when any dependency check fails.

## Planned product capabilities
- CUSTOMER, STAFF, and ADMIN RBAC
- Secure authentication and session management
- NCERT ingestion and hierarchical semantic chunking
- OpenAI embeddings and Qdrant retrieval
- Controlled Agentic RAG
- Bilingual Hindi/English tutoring
- Persistent AI chat sessions
- 50 AI questions per customer per day
- YouTube educational recommendations
- Trusted animation specifications rendered by the frontend
- Admin and staff operational dashboards
- Security, observability, testing, and 20,000+ user scalability planning

## Status

Features are only marked complete after implementation and verification. Phase 2 code is currently on the feature branch and has not yet been merged into `main`.
