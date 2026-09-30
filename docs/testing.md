# Testing

## Test categories

Phase 20 established automated coverage for:

- password hashing and JWT claims,
- token-type enforcement,
- CUSTOMER/STAFF/ADMIN permission boundaries,
- Redis rate limiting,
- daily customer quota behavior,
- language normalization,
- NCERT semantic chunking,
- Agentic RAG grounding and retry behavior,
- grounded-answer safety behavior.

The repository also preserves earlier backend tests.

## Run locally

```bash
cd backend
pytest -q
```

## Principles

Tests should verify business rules and security boundaries, not only successful HTTP responses.

External services can be isolated in tests. Production code should not contain fake/mock implementations.

Live MongoDB/Redis/Qdrant/OpenAI integration and load validation belong in environment-specific validation stages.
