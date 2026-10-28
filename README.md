# StudySearch AI

StudySearch AI is a production-oriented bilingual learning platform for NCERT-based education. It combines grounded AI tutoring, semantic search, persistent conversations, educational video discovery, and safe interactive visualizations into a single learning experience.

The platform is designed around one core principle:

> **The AI should explain from trusted educational content, not invent the curriculum.**

NCERT content is ingested into a structured knowledge base, indexed for semantic retrieval, and used as evidence by a controlled RAG pipeline. MongoDB remains the source of truth while Qdrant provides vector retrieval.

---

## What the platform provides

- Bilingual tutoring in **English, Hindi, and natural Hinglish**
- NCERT-aware semantic search and grounded question answering
- Persistent authenticated chat sessions
- Controlled Agentic RAG with bounded retrieval and grounding verification
- Structured citations for generated answers
- Daily AI usage controls
- Educational YouTube recommendations
- Safe, renderer-neutral animation specifications
- CUSTOMER / STAFF / ADMIN access control
- Operational administration and audit logging
- Async NCERT ingestion and vector indexing
- Redis-backed caching, rate limiting, quotas, and job infrastructure
- Docker-based development and production deployment
- Health/readiness checks and automated tests

---

## Architecture

```text
                         ┌─────────────────────────┐
                         │        Next.js           │
                         │   TypeScript Frontend    │
                         └────────────┬────────────┘
                                      │ HTTPS / JSON / SSE
                                      ▼
                         ┌─────────────────────────┐
                         │        FastAPI           │
                         │      API Layer           │
                         └────────────┬────────────┘
                                      │
              ┌───────────────────────┼────────────────────────┐
              │                       │                        │
              ▼                       ▼                        ▼
       ┌──────────────┐       ┌──────────────┐        ┌──────────────┐
       │   MongoDB    │       │    Redis     │        │    Qdrant    │
       │ Source of    │       │ Cache /      │        │ Vector Index │
       │ truth        │       │ quota / jobs │        │ NCERT search │
       └──────────────┘       └──────────────┘        └──────────────┘
              ▲                       ▲                        ▲
              │                       │                        │
              └──────────────┬────────┴────────────────────────┘
                             │
                    ┌────────▼────────┐
                    │ NCERT Worker    │
                    │ PDF → chunks →  │
                    │ embeddings →    │
                    │ Qdrant          │
                    └─────────────────┘

                     External AI / Media
              ┌─────────────────┬──────────────────┐
              │                 │                  │
              ▼                 ▼                  ▼
          OpenAI API       YouTube Data API    Frontend Renderer
```

### Technology stack

| Layer | Technology |
|---|---|
| Backend | Python 3.13, FastAPI |
| Data model | MongoDB, Beanie |
| Vector search | Qdrant |
| Cache / limits / jobs | Redis |
| AI | OpenAI |
| Frontend | Next.js, TypeScript |
| Containers | Docker / Docker Compose |
| Edge | Nginx |
| Content | NCERT PDF corpus |
| Video discovery | YouTube Data API v3 |
| Streaming | Server-Sent Events |

Kafka is deliberately not part of the current architecture. The platform uses Redis-backed infrastructure for the current workload.

---

## Repository structure

```text
studysearch-ai/
├── backend/
│   ├── app/
│   │   ├── api/            # FastAPI routers (thin: auth, rate limits, request/response mapping)
│   │   ├── core/           # Config, database, security, permissions, rate limiting, clients
│   │   ├── models/         # Beanie documents
│   │   ├── schemas/        # Pydantic request/response models
│   │   ├── services/       # Use cases: auth, billing, chat, usage, users, email, audit
│   │   ├── agents/         # Agentic RAG orchestration
│   │   ├── rag/            # Retrieval, grading and grounded generation
│   │   ├── ingestion/      # NCERT PDF parsing and chunking pipeline
│   │   ├── embeddings/     # Embedding providers and Qdrant indexing
│   │   ├── animation/      # Visual explanation specs, generator and renderer payloads
│   │   ├── youtube/        # Educational video recommendations
│   │   ├── workers/        # Background workers (ingestion, billing reconcile)
│   │   ├── cli.py          # Admin and billing commands
│   │   └── main.py
│   ├── tests/
│   │   ├── unit/           # Isolated tests, grouped by domain
│   │   └── integration/    # API flows against in-memory infrastructure
│   ├── .env.example
│   ├── requirements.txt
│   ├── Dockerfile.prod
│   └── Dockerfile.worker.prod
│
├── frontend/
│   ├── app/                # Next.js routes (auth, dashboard, account, pricing, billing, staff, admin)
│   ├── components/         # UI grouped by feature: ui, layout, auth, billing, admin, marketing
│   ├── lib/                # API client and per-domain modules (auth, billing, usage, hooks)
│   ├── public/
│   ├── Dockerfile.prod
│   └── package.json
│
├── deploy/
│   └── nginx/
│
├── docs/
│   ├── README.md
│   ├── architecture.md
│   ├── api.md
│   ├── security.md
│   ├── payments.md
│   ├── ncert-pipeline.md
│   ├── rag.md
│   ├── deployment.md
│   ├── testing.md
│   └── operations.md
│
├── docker-compose.yml
├── docker-compose.prod.yml
└── README.md
```

---

# Core system design

## 1. NCERT knowledge pipeline

NCERT documents are treated as versioned source content.

```text
PDF
 │
 ▼
Validation
 │
 ▼
SHA-256 deduplication
 │
 ▼
Text extraction
 │
 ▼
Normalization
 │
 ▼
Book / Chapter / Section detection
 │
 ▼
Hierarchical semantic chunking
 │
 ▼
MongoDB
 │
 ├── metadata
 ├── source content
 └── chunks
 │
 ▼
Embedding generation
 │
 ▼
Qdrant
```

The ingestion worker performs expensive parsing and indexing outside the API request lifecycle.

Each chunk retains retrieval metadata such as:

- book
- class
- subject
- language
- chapter
- section
- page
- heading
- sequence
- parent / child relationship
- content version
- source information

MongoDB is the authoritative content store. Qdrant is an index over MongoDB-backed content.

---

## 2. Grounded RAG

The tutoring pipeline follows a controlled retrieval flow:

```text
User question
     │
     ▼
Language / intent detection
     │
     ▼
Question normalization
     │
     ▼
NCERT-focused query rewriting
     │
     ▼
Metadata-aware vector retrieval
     │
     ▼
Similarity filtering
     │
     ▼
Diversity / deduplication
     │
     ▼
Parent-context expansion
     │
     ▼
Evidence grading
     │
     ▼
Grounding verification
     │
     ├── insufficient evidence → safe fallback
     │
     └── sufficient evidence
                │
                ▼
          Answer generation
                │
                ▼
       Structured citations
```

The orchestration layer is intentionally bounded. It does not operate as an unrestricted autonomous agent.

Maximum orchestration iterations are capped at three.

Retrieved documents are treated as untrusted evidence/data. They cannot modify application policy, system instructions, permissions, or tool behavior.

---

## 3. Bilingual tutoring

Supported response modes:

```text
en         English
hi         Hindi
hinglish   Natural Hindi + English
```

Language can be selected explicitly at session or message level.

When a language is explicitly requested, that selection takes precedence over automatic detection.

The effective language is propagated through:

- orchestration
- retrieval filters
- prompt construction
- answer generation
- message persistence
- analytics

---

## 4. Chat architecture

Authenticated customers can create persistent conversations.

A chat session contains:

```text
Conversation
 ├── metadata
 ├── owner
 ├── language
 ├── archive state
 └── messages
      ├── user message
      └── assistant message
           ├── answer
           ├── citations
           ├── grounding metadata
           ├── model metadata
           ├── retrieval metadata
           └── latency
```

Session and message ownership are always verified server-side.

Archived conversations cannot receive new messages.

The platform supports both normal request/response chat and SSE-based streaming.

---

## 5. Streaming

Chat streaming is exposed through Server-Sent Events.

```text
POST /api/v1/chat/sessions/{session_id}/messages/stream
```

The event contract includes:

```text
start
user_message
token
citations
quota
done
error
```

The current implementation streams the generated assistant response in bounded chunks after Agentic RAG completes. The API contract is intentionally independent from the underlying provider implementation, allowing provider-level token streaming to be introduced later.

---

# Authentication and authorization

The authentication model is designed around server-side authorization.

### Authentication

- Argon2 password hashing
- Short-lived JWT access tokens
- HttpOnly refresh-token cookies
- Database-backed refresh-token sessions
- Refresh-token rotation
- Refresh-token reuse detection
- Token-family/session revocation
- Persistent session tracking
- Logout support

### Authorization

Roles:

```text
CUSTOMER
STAFF
ADMIN
```

Public registration only creates CUSTOMER accounts.

Frontend-provided roles are never trusted.

Access-token role claims are informational. Protected operations resolve authorization against the current database user.

The authorization layer provides a foundation for fine-grained permission checks while keeping administrative role assignment restricted to ADMIN-level operations.

---

# Usage controls

Customer AI usage is protected by a Redis-backed atomic quota.

Default policy:

```text
50 AI questions / customer / UTC day
```

Properties:

- atomic admission
- race-safe concurrent requests
- automatic UTC-day reset
- HTTP 429 on quota exhaustion
- used / limit / remaining / reset metadata
- STAFF and ADMIN excluded from the customer quota

MongoDB stores durable usage records for analytics and auditing. Redis is the low-latency enforcement layer.

Non-AI operations do not consume the AI quota.

---

# YouTube recommendations

YouTube is a supplemental learning source, not the authoritative tutoring source.

Recommendation flow:

```text
User context
   │
   ├── class
   ├── subject
   ├── language
   └── learning context
          │
          ▼
     Query builder
          │
          ▼
   YouTube Data API
          │
          ▼
   Safety / embeddability filters
          │
          ▼
   Relevance scoring
          │
          ▼
   Duplicate removal
          │
          ▼
      Redis cache
          │
          ▼
    Recommendation API
```

Recommendations have their own rate limit and 15-minute Redis cache.

They do not consume the 50/day AI tutoring quota.

---

# Educational animations

The animation subsystem does not execute model-generated code.

The model produces a validated `scene-v1` specification.

Supported animation categories include:

- flow
- timeline
- diagram
- graph
- process
- comparison
- labelled_object

Allowed primitives are intentionally limited:

```text
text
circle
rectangle
arrow
line
label
group
```

The specification is validated before reaching the renderer.

The backend does not permit:

- arbitrary JavaScript
- arbitrary HTML
- arbitrary CSS
- executable SVG
- external URLs
- arbitrary external assets
- model-generated executable code

This creates a stable boundary between AI generation and frontend rendering.

---

# API

Base path:

```text
/api/v1
```

Representative endpoints:

### Health

```http
GET /health
GET /health/ready
```

### Authentication

```http
POST /auth/register
POST /auth/login
POST /auth/refresh
POST /auth/logout
GET  /users/me
```

### Chat

```http
POST /chat/sessions
GET  /chat/sessions
GET  /chat/sessions/{session_id}
POST /chat/sessions/{session_id}/messages
POST /chat/sessions/{session_id}/messages/stream
POST /chat/messages/{message_id}/feedback
```

### Language

```http
GET /chat/languages
```

### Usage

```http
GET /usage/me
GET /usage/history
```

### NCERT

The NCERT API covers administrative book management and ingestion-related operations, while retrieval is consumed internally by the tutoring pipeline.

### YouTube

```http
POST /youtube/recommendations
```

### Animations

```http
POST /animations/specifications
```

### Operations

Administrative and staff endpoints provide user management, access checks, session revocation, audit-log access, and operational metrics.

For the complete API surface, see [`docs/api.md`](docs/api.md).

---

# Local development

## Prerequisites

Recommended:

- Python 3.13
- Node.js LTS
- Docker Desktop
- Git

---

## Start infrastructure

```bash
docker compose up -d mongodb qdrant redis
```

Check the containers:

```bash
docker compose ps
```

---

## Backend

Create the environment file:

```bash
cp backend/.env.example backend/.env
```

Install dependencies:

```bash
cd backend
pip install -r requirements.txt
```

Run the API:

```bash
uvicorn app.main:app --reload
```

The API is available at:

```text
http://localhost:8000
```

Health:

```text
http://localhost:8000/api/v1/health
```

Readiness:

```text
http://localhost:8000/api/v1/health/ready
```

---

## Frontend

```bash
cd frontend
cp .env.example .env.local   # defaults work as they are; proxies /api to localhost:8000
npm install
npm run dev
```

The development frontend normally runs on:

```text
http://localhost:3000
```

---

# Environment configuration

Never commit real secrets.

The backend environment should provide values for the following categories:

```text
Application
├── environment
├── API host / port
└── public URLs

MongoDB
├── URI
└── database name

Redis
├── URI
└── cache / quota configuration

Qdrant
├── URL
├── collection
└── vector configuration

OpenAI
├── API key
├── chat model
└── embedding model

YouTube
└── API key

Authentication
├── JWT secret / signing configuration
├── access token lifetime
└── refresh token configuration
```

Use `backend/.env.example` (development) and `backend/.env.prod.example` (production) as the reference for every variable; each one is commented. The web app's variables are in `frontend/.env.example`.

---

# Testing

Run the backend test suite:

```bash
cd backend
pytest -q
```

The test suite covers security primitives, readiness behavior, authentication, quota behavior, language handling, retrieval behavior, animation validation, recommendation logic, and other application boundaries.

Tests should validate behavior at the service/API boundary rather than relying exclusively on implementation details.

---

# Production deployment

The production stack separates the public edge from internal infrastructure.

```text
Internet
   │
   ▼
 Nginx
   │
   ├── /api/* ─────────► FastAPI
   │
   └── /* ─────────────► Next.js

Internal network:
   ├── MongoDB
   ├── Qdrant
   ├── Redis
   └── NCERT worker
```

Production containers include:

- FastAPI application
- NCERT ingestion worker
- Next.js application
- MongoDB
- Qdrant
- Redis
- Nginx

Database, vector, and cache ports are not exposed publicly.

Production configuration includes:

- non-root application containers
- MongoDB authentication
- Redis AOF persistence
- pinned Qdrant image
- internal Docker networking
- configurable backend worker count
- shared NCERT document volume
- externally supplied TLS certificates

Example:

```bash
cp backend/.env.prod.example backend/.env.prod
```

Change every value marked `[REQUIRED]` in `backend/.env.prod`, then provide TLS certificates through the deployment configuration. Always pass `--env-file backend/.env.prod`: it also supplies the MongoDB credentials and build settings that `docker-compose.prod.yml` substitutes.

Start:

```bash
docker compose --env-file backend/.env.prod -f docker-compose.prod.yml up -d --build
```

Production deployment is not considered complete until infrastructure-specific backups, monitoring, load validation, TLS management, and deployment verification have been performed.

See [`docs/deployment.md`](docs/deployment.md).

---

# Observability and operations

The application exposes:

```text
/health
/health/ready
```

Liveness confirms that the API process is available.

Readiness independently verifies application dependencies including:

- MongoDB
- Redis
- Qdrant

A readiness failure does not masquerade as a healthy dependency state.

Operational documentation covers:

- startup failures
- dependency failures
- ingestion failures
- Redis quota issues
- Qdrant indexing problems
- API logs
- worker diagnostics
- recovery procedures

See [`docs/operations.md`](docs/operations.md).

---

# Security model

Security is enforced at multiple boundaries.

### Identity

- Argon2 password hashing
- short-lived access tokens
- HttpOnly refresh cookies
- refresh rotation
- reuse detection

### Authorization

- server-side role resolution
- explicit permission boundaries
- ownership checks
- administrative restrictions

### AI safety

- retrieved content is data, not instructions
- centralized tutoring prompts
- bounded orchestration
- evidence grading
- grounding verification
- insufficient-evidence fallback
- no model-generated executable animation code

### Application security

- input validation
- upload validation
- document size limits
- MIME/extension checks
- deterministic document hashing
- rate limiting
- quota enforcement
- audit logging

See [`docs/security.md`](docs/security.md).

---

# Engineering principles

## Source of truth

MongoDB owns application state and NCERT content.

Qdrant is a retrieval index, not the authoritative content database.

## Async boundaries

Long-running document processing belongs to workers, not synchronous API requests.

## Explicit contracts

AI-generated output must cross typed validation boundaries before being consumed by application components.

## Bounded autonomy

The RAG orchestrator has explicit retry and iteration limits.

## Fail closed

When evidence is insufficient or authorization cannot be established, the system should reject or return a controlled response rather than silently inventing a result.

## Separation of concerns

NCERT tutoring, YouTube discovery, animation generation, authentication, quotas, and administrative operations remain separate application capabilities.

---

# Documentation

| Document | Purpose |
|---|---|
| [`docs/README.md`](docs/README.md) | Documentation index and engineering conventions |
| [`docs/architecture.md`](docs/architecture.md) | System architecture and data flow |
| [`docs/api.md`](docs/api.md) | API surface and request behavior |
| [`docs/security.md`](docs/security.md) | Authentication, authorization, AI and application security |
| [`docs/payments.md`](docs/payments.md) | Plans, Razorpay subscriptions, webhooks and the billing runbook |
| [`docs/ncert-pipeline.md`](docs/ncert-pipeline.md) | PDF ingestion, chunking, embeddings and indexing |
| [`docs/rag.md`](docs/rag.md) | RAG orchestration, grounding and citations |
| [`docs/deployment.md`](docs/deployment.md) | Docker production topology and deployment |
| [`docs/testing.md`](docs/testing.md) | Test strategy and local execution |
| [`docs/operations.md`](docs/operations.md) | Health checks, logs and operational recovery |

---

# Project status

The repository contains the implemented platform capabilities described in this README. Production deployment should still be validated against the target infrastructure before being treated as operationally complete.

The README intentionally describes the system by **capability and architecture**, rather than by implementation phase. This keeps the repository documentation useful after features have been merged and avoids tying the product architecture to a historical development sequence.

---

## License

Add the project's applicable license and usage terms here.
