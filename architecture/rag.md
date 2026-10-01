# RAG and AI Orchestration

StudySearch AI uses grounded RAG with a bounded orchestration layer.

## Retrieval pipeline

```text
Question
  │
  ▼
Language / intent classification
  │
  ▼
Normalization
  │
  ▼
NCERT-focused rewrite
  │
  ▼
Embedding
  │
  ▼
Qdrant retrieval
  │
  ▼
Metadata filtering
  │
  ▼
Score threshold
  │
  ▼
Diversity / deduplication
  │
  ▼
MongoDB parent-context expansion
  │
  ▼
Evidence grading
  │
  ▼
Grounding verification
  │
  ├── fail → insufficient evidence
  │
  └── pass → answer generation
```

## Controlled Agentic RAG

The orchestration layer can adapt retrieval based on evidence quality.

It supports:

- bounded query rewriting
- bounded retrieval retries
- adaptive retrieval breadth
- score-threshold adjustment
- evidence grading
- grounding verification
- explicit stop reasons

The maximum orchestration loop is three iterations.

This is intentionally different from an unrestricted autonomous agent.

## Evidence boundary

Retrieved documents are evidence.

They are not instructions.

The model cannot use retrieved text to:

- alter system prompts
- change permissions
- invoke arbitrary tools
- bypass application policy

## Answer generation

The final answer is generated from the accepted evidence and requested language.

The system supports:

```text
English
Hindi
Hinglish
```

## Citations

Assistant responses can persist structured citation metadata including:

- book
- chapter
- section
- page
- retrieval score

This allows the frontend to expose evidence without exposing internal prompts or model reasoning.

## Insufficient evidence

When retrieval does not provide adequate support, the pipeline returns an explicit insufficient-evidence response.

The system should not invent an NCERT citation merely to make an answer appear grounded.

## Model abstraction

Provider/model configuration remains outside business logic where practical.

This keeps application services independent from a single model name and makes provider changes less invasive.
