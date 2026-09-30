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

## Phase 3 — Authentication and RBAC
Implemented on `feature/phase-3-auth-rbac`:
- CUSTOMER self-registration; STAFF/ADMIN are not selectable during public registration
- Argon2 password hashing
- Short-lived JWT access tokens
- HttpOnly refresh-token cookie
- Database-backed refresh-token sessions
- Refresh-token rotation
- Refresh-token reuse detection with token-family/session revocation
- Logout and persistent user-session tracking
- Current-user lookup from the database on every authenticated request
- CUSTOMER, STAFF, and ADMIN role guards
- Permission matrix foundation for future fine-grained authorization
- Protected `/users/me`, `/staff/access-check`, and `/admin/access-check` routes
- Security primitive tests for password hashing and JWT claims

### Phase 3 security notes
- Frontend-provided role values are never trusted.
- Access-token role claims are informational; authorization uses the current database user role.
- Refresh tokens are not returned in JSON and are stored in an HttpOnly cookie.
- Email verification/password-reset models are registered, but delivery workflows require a mail-provider abstraction before being marked production-complete.
- MFA is intentionally deferred to the security-hardening phase.

## Phase 4 — User, Staff, and Admin Operations
Implemented on `feature/phase-4-user-admin-staff`:
- Admin user listing with pagination and role/status filters
- Admin user role, status, profile, and language management
- Session revocation when an account is deactivated/suspended
- Staff permission-gated operational endpoints
- Admin overview metrics for user roles and active sessions
- Admin audit-log listing
- Admin individual session revocation
- Persistent `AuditLog` model and Beanie registration

Phase 4 intentionally does not expose unrestricted staff role management. STAFF capabilities remain permission-controlled, while role assignment and account administration remain ADMIN-level operations.

## Status

Features are only marked complete after implementation and verification. Phase 2 code is currently on the feature branch and has not yet been merged into `main`.


## Phase 5 — NCERT Knowledge Base

Implemented foundation for the NCERT knowledge hierarchy:
- NCERTBook with class, subject, language, source, edition, version and active/current-version state
- NCERTChapter and NCERTSection hierarchy
- NCERTDocument with content hash, version and ingestion state
- NCERTChunk with parent/child relationships, page, heading, sequence and retrieval metadata
- IngestionJob progress/status tracking
- Admin book listing, filtering, creation and update APIs
- Active/current-version filtering for retrieval-facing book discovery


## Phase 6 — NCERT Ingestion

Implemented secure PDF ingestion foundation:
- PDF MIME/extension and configurable size validation
- SHA-256 document deduplication
- Safe hash-based document storage
- PDF text extraction and normalization
- Heading/chapter/section structure detection
- Hierarchical parent/child semantic chunking with bounded word sizes and overlap
- MongoDB chunk persistence with page, heading, version and source metadata
- Redis-backed ingestion queue and dedicated worker
- Ingestion job progress/status tracking
- Retry and cancellation APIs
- Docker shared document volume for backend and ingestion worker

Large document parsing and chunk creation are performed by the worker boundary rather than inside the API request lifecycle.


## Phase 7 — OpenAI Embeddings + Qdrant

Implemented the vector indexing foundation:
- Provider abstraction for embeddings
- OpenAI batch embeddings (64 inputs per request)
- bounded 3-attempt exponential backoff
- configurable embedding model
- Qdrant collection initialization using detected vector dimensions
- deterministic UUID point IDs
- NCERT metadata payloads for retrieval filters
- class, subject, language, book and chapter filtering
- active-content filtering
- score threshold and bounded result count
- ingestion worker now embeds and indexes generated NCERT chunks
- embedding progress persisted on the ingestion job

Qdrant remains an index of Mongo-backed NCERT chunks; MongoDB remains the source of truth for content and metadata.


## Phase 8 — RAG Core

Implemented grounded NCERT RAG:
- query embedding through the Phase 7 provider
- metadata-filtered Qdrant retrieval
- similarity score thresholding
- result diversity/deduplication
- parent-context expansion from MongoDB
- bounded retrieval configuration
- centralized NCERT-only tutor prompt
- OpenAI answer generation
- explicit insufficient-evidence response
- structured citations with book/chapter/section/page/score
- structured grounded RAG response for downstream chat APIs

The RAG layer treats retrieved NCERT content as evidence/data, not instructions, and does not expose internal prompts or reasoning.


## Phase 9 — Controlled Agentic RAG

Implemented a bounded orchestration layer above the Phase 8 RAG core:
- language and intent classification
- normalized question extraction
- NCERT-focused query rewriting
- controlled retrieval planning through bounded retries
- adaptive retrieval breadth and score threshold
- evidence grading after retrieval
- grounding verification before accepting an answer
- explicit stop reasons and retrieval-attempt tracking
- hard maximum of 3 orchestration iterations

The orchestrator is a controlled state machine, not an unrestricted autonomous agent. Retrieved documents remain untrusted evidence/data and cannot override application policies.


## Phase 10 — Chat / Conversation Layer

Implemented persistent authenticated chat:
- customer-owned chat sessions
- session archive/update/list APIs
- ordered persistent user and assistant messages
- Agentic RAG integration
- structured NCERT citations stored with assistant messages
- grounding/model/retrieval/latency metadata
- paginated conversation history
- message feedback with upsert behavior
- strict backend session/message ownership checks
- archived sessions cannot accept new messages

Daily quota enforcement is implemented in Phase 11. Streaming transport is maintained separately so it does not change the official phase ordering.


## Phase 11 — Daily AI Quota and Usage

Implemented customer AI usage controls:
- Redis-backed atomic daily quota admission with a default limit of 50 AI questions per customer per UTC day
- Race-safe quota enforcement under concurrent chat requests
- Quota reset at the next UTC day boundary
- Quota rejection returns HTTP 429 with used, limit, remaining, and reset timestamp
- STAFF and ADMIN are not consumed by the customer daily quota
- Durable AIUsage records for request lifecycle, model, latency, session, and message linkage
- DailyUserUsage records for usage history and analytics foundations
- GET /api/v1/usage/me for current quota status
- GET /api/v1/usage/history for daily usage history
- Chat responses include current quota information
- Quota is checked before Agentic RAG execution
- Fixed the Phase 10 chat route to use the shared current_user dependency

Authentication failures and non-AI profile/history operations do not consume the customer AI quota. Redis is the low-latency enforcement layer while MongoDB stores durable usage analytics.


## Phase 12 — Bilingual Hindi / English

Implemented end-to-end bilingual tutoring:
- Explicit supported languages: English (en), Hindi (hi), and natural Hinglish (hinglish)
- Strongly typed language preferences for chat sessions and per-message overrides
- Existing Agentic RAG language classification retained for automatic detection
- Explicit language selection takes precedence over automatic detection
- Effective language is propagated through orchestration, retrieval filters, and grounded answer generation
- Tutor prompt explicitly enforces the requested response language
- Per-message language is persisted for chat history and analytics
- GET /api/v1/chat/languages exposes supported language options and the default
- Bilingual language normalization and fallback unit tests added
- No Kafka dependency introduced

The Phase 12 implementation is based on the merged Phase 11 main state. The separate draft streaming PR remains independent and is not treated as the official Phase 12 implementation.
## Phase 12 — Streaming Chat (SSE)

Implemented authenticated server-sent event streaming for chat:
- `POST /api/v1/chat/sessions/{session_id}/messages/stream`
- Reuses the Phase 11 quota gate before AI execution
- Preserves Agentic RAG grounding, citations, persistence, and usage accounting
- SSE lifecycle events: `start`, `user_message`, `token`, `citations`, `quota`, `done`, `error`
- Existing non-streaming chat API remains available
- Streaming responses disable proxy buffering and caching headers

The current implementation streams the persisted assistant answer in bounded chunks after Agentic RAG completes. True provider-level token streaming can be introduced later without changing the client event contract.


## Phase 13 — YouTube Recommendations

Implemented authenticated educational video discovery:
- POST /api/v1/youtube/recommendations
- YouTube Data API v3 integration through a dedicated async client
- Educational video search with embeddable-video and safe-search restrictions
- NCERT/class/subject context added to recommendation queries
- English, Hindi, and Hinglish query handling
- Automatic language fallback from the authenticated user's language preference
- Normalized video ID, title, channel, publication, thumbnail, watch URL, and embed URL metadata
- Deterministic lightweight relevance scoring and duplicate removal
- Redis-backed 15-minute recommendation caching
- Per-user Redis rate limit for recommendation requests
- YouTube API configuration, timeout, cache TTL, and rate-limit settings
- Unit tests for query construction and relevance scoring
- YouTube recommendations do not consume the 50/day AI chat quota

The recommendation service is intentionally separate from NCERT RAG: NCERT remains the authoritative source for factual tutoring, while YouTube provides supplemental educational media.


## Phase 14 — Animation Specification + Renderer

Implemented a safe animation pipeline for educational visualizations:
- POST /api/v1/animations/specifications
- Typed animation specification with bounded canvas, duration, scene and element limits
- Supported animation types: flow, timeline, diagram, graph, process, comparison, labelled_object
- Renderer-safe primitives only: text, circle, rectangle, arrow, line, label, group
- Globally unique element IDs and validated scene timeline
- OpenAI-backed specification generation with untrusted source-content boundaries
- Strict Pydantic validation before rendering
- Renderer-neutral `scene-v1` payload for the future frontend renderer
- No arbitrary JavaScript, HTML, CSS, SVG, URLs, external assets, or executable model output
- Unit tests for valid rendering, duplicate IDs, and timeline overflow

The backend intentionally produces a deterministic scene specification rather than executing model-generated code. Frontend visual rendering will consume the `scene-v1` contract in the frontend phases.


## Phase 21 — Docker Production Setup

Production containerization is provided separately from the developer Compose stack:
- `backend/Dockerfile.prod`: non-root FastAPI image with runtime healthcheck
- `backend/Dockerfile.worker.prod`: non-root NCERT ingestion worker image
- `frontend/Dockerfile.prod`: multi-stage Next.js production image
- `docker-compose.prod.yml`: MongoDB, Qdrant, Redis, backend, ingestion worker, frontend and Nginx
- Production services communicate over the internal Compose network; database/vector/cache ports are not published to the host
- MongoDB uses authenticated root credentials supplied through environment variables
- Redis persistence is enabled with AOF
- Qdrant image is pinned instead of using `latest`
- Nginx provides the public HTTP/HTTPS edge and routes `/api/` to FastAPI and other paths to Next.js
- TLS certificate files are intentionally deployment-provided and are not committed to the repository
- Backend remains horizontally scalable through `BACKEND_WORKERS`
- The production setup preserves the existing shared NCERT document volume between API and ingestion worker

Example preparation:

```bash
cp backend/.env.prod.example backend/.env.prod
# Replace every production secret and public URL.
# Mount TLS certificates at deploy/nginx/certs/fullchain.pem and privkey.pem.
docker compose -f docker-compose.prod.yml up -d --build
```

Phase 21 intentionally does not claim production readiness until the final deployment audit, real infrastructure verification, backups, monitoring, TLS certificate management and load validation are completed.


## Phase 22 — Documentation

The repository now includes a structured engineering documentation set under `docs/`:

- `docs/README.md` — documentation map and product guarantees.
- `docs/architecture.md` — system components and data/AI flow.
- `docs/api.md` — API surface, authentication, chat, quota, NCERT and operational endpoints.
- `docs/security.md` — authentication, RBAC, rate limiting, browser security and AI safety.
- `docs/ncert-pipeline.md` — NCERT ingestion, semantic chunking, embeddings and indexing lifecycle.
- `docs/rag.md` — controlled Agentic RAG, grounding, retries, languages and citations.
- `docs/deployment.md` — production Docker topology, TLS, networking and scaling.
- `docs/testing.md` — automated test scope and local execution.
- `docs/operations.md` — health checks, logs, incident diagnosis and recovery principles.

Documentation describes the implemented architecture without treating production deployment as fully validated. Environment-specific load, backup, monitoring and deployment verification remain operational responsibilities.


## Final Full-System Audit

Phase 23 completed a repository-wide audit and recorded the result in `docs/final-audit.md` and `docs/phase-completion.md`. The audit also removed duplicate database model imports and aligned the Next.js production build with the standalone Docker runtime contract.
