# Testing

## Test categories

Automated coverage includes:

- password hashing and JWT claims,
- token-type enforcement,
- CUSTOMER/STAFF/ADMIN permission boundaries,
- Redis rate limiting,
- daily customer quota behavior,
- language normalization,
- NCERT semantic chunking,
- Agentic RAG grounding and retry behavior,
- grounded-answer safety behavior.

- billing state machine, webhook signatures and subscription flows,
- PDF cleaning, heading detection and sentence-aware chunking (including Hindi),
- ingestion consistency: atomic job claim, hidden writes, vector-count verification, publication,
  cancellation, retries without duplicates, stalled-job recovery and book visibility,
- hybrid retrieval fusion, context selection, citation validation, abstention and the orchestrator flow,
- quota refunds for failed AI calls,
- RAG evaluation metrics (`rag-eval`; see `backend/evaluation/README.md`),
- health and readiness reporting,
- animation specifications and YouTube query building.

## Layout

```text
backend/tests/
├── unit/          # isolated tests grouped by domain: animation, auth, billing, core, ncert,
│                  # quota, rag, security, youtube
└── integration/   # API flows on an in-memory MongoDB with fake email and Razorpay
```

New tests go in the folder for their domain; tests never live inside the `app/` package. Run one group with a
marker, for example `pytest -m billing`.

## Run locally

```bash
cd backend
pytest -q
```

## Principles

Tests should verify business rules and security boundaries, not only successful HTTP responses.

External services can be isolated in tests. Production code should not contain fake/mock implementations.

Live MongoDB/Redis/Qdrant/OpenAI integration and load validation belong in environment-specific validation stages.
