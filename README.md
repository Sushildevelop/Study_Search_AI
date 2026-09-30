# StudySearch AI

StudySearch AI is a production-oriented bilingual NCERT learning platform built around grounded AI tutoring, semantic retrieval, educational recommendations, and interactive visual explanations.

## Current implementation

Phase 0 repository audit and Phase 1 foundation are being implemented on the `feature/phase-1-foundation` branch.

### Architecture direction
- FastAPI + Python 3.13 backend
- MongoDB + Beanie for application data
- Qdrant for NCERT vector retrieval
- Redis for caching, quotas, and background-job infrastructure
- OpenAI for chat and embeddings
- Next.js + TypeScript frontend
- Docker Compose for local infrastructure
- No Kafka

### Planned product capabilities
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

## Development

Copy `backend/.env.example` to `backend/.env` for local configuration. Start MongoDB, Qdrant, and Redis with Docker Compose, then run the FastAPI and Next.js applications.

## Status

This repository is under active phased implementation. Features are only marked complete after implementation and verification.
