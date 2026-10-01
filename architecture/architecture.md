# Architecture

## Overview

StudySearch AI is a modular FastAPI application backed by MongoDB, Redis, and Qdrant, with Next.js providing the user-facing application.

The architecture separates authoritative application state, retrieval indexes, transient infrastructure, AI orchestration, and frontend rendering.

## Runtime components

### FastAPI

Owns:

- HTTP API
- authentication
- authorization
- business rules
- chat orchestration
- RAG execution
- quota admission
- administrative operations

### MongoDB

Owns durable application state.

Primary collections include concepts for:

- users
- sessions
- conversations
- messages
- NCERT books
- chapters
- sections
- documents
- chunks
- ingestion jobs
- usage
- audit logs

### Redis

Used for low-latency infrastructure:

- AI quota admission
- request rate limits
- YouTube recommendation cache
- ingestion queue / worker coordination
- transient state

### Qdrant

Stores vector representations and retrieval payloads for NCERT chunks.

Qdrant is not the canonical content database.

### NCERT worker

Handles expensive ingestion work outside the API request lifecycle.

### Next.js

Provides:

- authentication UI
- learning interface
- chat
- citations
- video recommendations
- animation rendering
- administrative interfaces

## Request flow

```text
Browser
  │
  ▼
Next.js
  │
  ▼
FastAPI
  │
  ├── authenticate
  ├── authorize
  ├── validate request
  ├── enforce quota
  └── execute application service
              │
              ▼
         RAG / service layer
              │
       ┌──────┼────────┐
       ▼      ▼        ▼
    Mongo   Redis    Qdrant
       │               │
       └───────┬───────┘
               ▼
             OpenAI
               │
               ▼
           validated
             result
               │
               ▼
             API
```

## Asynchronous ingestion

Document ingestion is deliberately separated from interactive API traffic.

```text
Upload
  │
  ▼
API validation
  │
  ▼
Ingestion job
  │
  ▼
Redis queue
  │
  ▼
Worker
  │
  ├── parse
  ├── normalize
  ├── chunk
  ├── persist
  ├── embed
  └── index
```

This prevents large PDFs and embedding workloads from blocking normal API requests.

## Scaling model

The FastAPI service can be horizontally scaled because durable state is externalized to MongoDB, Redis, and Qdrant.

The worker can also be scaled independently according to ingestion throughput.

Scaling considerations include:

- MongoDB capacity and indexes
- Redis memory and persistence
- Qdrant collection size
- embedding API throughput
- OpenAI rate limits
- worker concurrency
- API worker count
- Nginx connection handling

Capacity should be validated against the actual deployment environment before making a production scaling claim.
