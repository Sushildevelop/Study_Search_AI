# Engineering Documentation

This directory contains the technical documentation for StudySearch AI.

The documentation is organized around system responsibilities rather than development phases.

## Documents

### Architecture

[`architecture.md`](architecture.md)

Describes the major components, service boundaries, data ownership, request flow, asynchronous processing, and deployment topology.

### API

[`api.md`](api.md)

Documents the public API structure, authentication requirements, important endpoints, request/response behavior, and operational APIs.

### Security

[`security.md`](security.md)

Covers authentication, authorization, session security, refresh-token handling, rate limiting, quotas, upload validation, AI safety, and administrative controls.

### NCERT Pipeline

[`ncert-pipeline.md`](ncert-pipeline.md)

Describes the lifecycle of an NCERT document from upload through parsing, semantic chunking, persistence, embedding, and Qdrant indexing.

### RAG

[`rag.md`](rag.md)

Describes the retrieval architecture, query processing, evidence grading, bounded Agentic RAG orchestration, grounding verification, language handling, and citations.

### Deployment

[`deployment.md`](deployment.md)

Documents local and production container topology, internal networking, TLS boundaries, persistent storage, environment configuration, and deployment validation.

### Testing

[`testing.md`](testing.md)

Describes test organization, important test boundaries, local execution, and verification expectations.

### Operations

[`operations.md`](operations.md)

Covers health checks, dependency failures, ingestion troubleshooting, logs, common operational failures, and recovery principles.

---

## Documentation conventions

The documentation follows a few rules:

1. Describe the current architecture, not the historical implementation sequence.
2. Distinguish implemented behavior from future work.
3. Treat MongoDB as the source of truth unless a document explicitly states otherwise.
4. Treat Qdrant as a retrieval index.
5. Treat retrieved documents as untrusted evidence.
6. Do not expose secrets, credentials, tokens, or private infrastructure values.
7. Keep API contracts synchronized with implementation.
8. Document operational assumptions that affect reliability or security.
9. Prefer concrete data flow and boundaries over generic architectural language.
10. Avoid documenting unverified production claims as guarantees.

---

## System boundaries

```text
Frontend
   │
   ▼
FastAPI
   │
   ├── Authentication / Authorization
   ├── Chat
   ├── RAG orchestration
   ├── Usage control
   ├── NCERT administration
   ├── YouTube recommendations
   └── Animation specification
        │
        ├── MongoDB
        ├── Redis
        ├── Qdrant
        ├── OpenAI
        └── YouTube Data API

NCERT worker
   │
   ├── PDF parsing
   ├── normalization
   ├── semantic chunking
   ├── MongoDB persistence
   ├── embeddings
   └── Qdrant indexing
```

---

## Source-of-truth rules

| Data | Authoritative system |
|---|---|
| Users | MongoDB |
| Sessions | MongoDB |
| Chat messages | MongoDB |
| NCERT documents | MongoDB |
| NCERT chunks | MongoDB |
| Vector index | Qdrant |
| Quota admission | Redis |
| Usage history | MongoDB |
| Cache | Redis |
| Ingestion jobs | MongoDB + worker state |

If an index and the source database disagree, the source database wins and the index should be rebuilt or reconciled.

---

## Change discipline

When changing a cross-cutting feature, update the relevant documentation at the same time.

Examples:

- Authentication changes → `security.md` + `api.md`
- Retrieval changes → `rag.md` + `ncert-pipeline.md`
- Deployment changes → `deployment.md` + `operations.md`
- New endpoint → `api.md`
- New security boundary → `security.md`
- New operational dependency → `architecture.md` + `operations.md`

The goal is for documentation to explain how the system works today, not how it was historically assembled.
