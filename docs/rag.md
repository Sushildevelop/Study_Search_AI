# Agentic RAG

## Retrieval contract

The RAG layer combines:

- semantic query embeddings,
- Qdrant similarity search,
- metadata filters,
- score thresholds,
- bounded result counts,
- duplicate/diversity handling,
- parent-context expansion,
- MongoDB-backed source content.

## Controlled orchestration

The agentic layer is a bounded state machine.

Typical flow:

1. Detect language and intent.
2. Normalize the question.
3. Rewrite the retrieval query.
4. Retrieve NCERT evidence.
5. Grade evidence.
6. Accept only when evidence meets the grounding threshold.
7. Retry with bounded retrieval adjustments when evidence is insufficient.

The configured orchestration ceiling is bounded and cannot become an unrestricted autonomous loop.

## Grounding

An answer is marked grounded only when retrieval found evidence and the evidence grading stage verifies sufficiency.

When adequate evidence is unavailable, the system returns an explicit insufficient-evidence response instead of inventing a citation.

## Language

Explicit language selection takes precedence over automatic detection. Supported application-level choices include English, Hindi, Hinglish, and auto-detection.

## Citation behavior

Assistant messages persist structured citation metadata so the frontend can show the NCERT evidence associated with an answer.
