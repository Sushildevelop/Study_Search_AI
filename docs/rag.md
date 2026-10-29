# NCERT RAG

How StudySearch AI turns NCERT PDFs into grounded, cited answers in English, Hindi and Hinglish.
Paths are relative to `backend/app/`.

## 1. Data flow

```
Upload PDF ─► NCERTDocument + IngestionJob (PENDING) ─► Redis queue
                                                           │
NCERT ingestion worker ◄───────────────────────────────────┘
  claim job (atomic PENDING→PROCESSING)
  extract (pypdf) → clean → detect headings → sentence-aware parent/child chunks
  MongoDB: insert chunks, status INACTIVE
  embed child chunks (book + heading path + text) → Qdrant upsert, payload status "inactive"
  verify: Qdrant point count == child chunks in MongoDB
  publish: Qdrant status "active", then MongoDB chunks ACTIVE → job COMPLETED

Student question
  analyze (1 JSON LLM call): language, intent, standalone question (uses chat history), search query
  retrieve: embed query → dense search (Qdrant, active children)
                        + lexical search (MongoDB text index, active children)
                        → Reciprocal Rank Fusion
  context: child → parent passage, de-duplicate, token budget, number passages [1..n]
  grade evidence (1 JSON LLM call); weak → retry with the other phrasing and a wider search
  generate once from the best evidence, answering the student's original question
  validate citations → store answer, cited sources, grounded flag, diagnostics
```

| Module | Responsibility |
| --- | --- |
| `ingestion/pdf_extractor.py` | Text extraction, Unicode NFC, de-hyphenation, ligatures, running header/footer removal, scanned-PDF detection |
| `ingestion/structure.py` | Heading detection (chapter, numbered sections by depth); numbered list items and decimals stay content |
| `ingestion/chunking.py` | Sentence-aware parent/child chunking with page ranges (`CHUNKING_VERSION`) |
| `ingestion/processor.py` | Job claim, hidden writes, verification, publication, cleanup, stalled-job recovery |
| `ingestion/visibility.py` | Which content is searchable; keeps MongoDB and Qdrant status in step |
| `embeddings/` | OpenAI embeddings: batching, bounded concurrency, retry with jitter, contextual chunk text |
| `rag/qdrant_index.py` | Collection, payload indexes, dimension check, upsert/count/status/delete |
| `rag/retrieval.py` | Dense + lexical search, filters, Reciprocal Rank Fusion |
| `rag/context.py` | Parent expansion, de-duplication, token budget, prompt evidence formatting |
| `rag/generator.py`, `rag/prompts.py` | Grounded generation, abstention, citation validation |
| `agents/orchestrator.py`, `agents/llm.py` | Question analysis, evidence grading, the bounded flow |
| `rag/evaluation.py` | Offline metrics (`python -m app.cli rag-eval`) |

## 2. Storage responsibilities

**MongoDB is the source of truth.** `NCERTChunk` holds every parent and child chunk with its text, heading
path, page range, `chunking_version`, `embedding_model` and `status`. `NCERTDocument` records
`parser_version`, `chunking_version`, `embedding_model`, `chunk_count` and `indexed_at`.

**Qdrant holds one point per child chunk.** The point id is derived from the chunk id, so writes are
idempotent. The payload carries what retrieval filters on (status, chunk type, book, chapter, subject, class)
and what citations need. Payload indexes are created on every filtered field.

Chunk ids are `sha256(document_id:sequence:content)`, unique per uploaded document even when the same PDF is
attached to two books.

### Consistency model

MongoDB and Qdrant share no transaction, so visibility is the commit point:

| Failure | Outcome |
| --- | --- |
| Qdrant upsert fails | Job FAILED; the document's chunks and vectors are removed; it was never searchable |
| Point count does not match | Same as above (`IndexingVerificationError`) |
| Qdrant published, MongoDB status update fails | The vectors are searchable but the job is not COMPLETED; retrying rebuilds both stores |
| Worker crashes mid-job | Job stays PROCESSING; `recover_stalled_jobs` (worker start and every 10 minutes) re-queues it after 30 minutes |
| Two workers / a retry while running | Only one wins the atomic claim; the other skips |
| Job cancelled while running | The worker stops at the next step and removes partial content |
| Book deactivated or superseded | `apply_book_visibility` hides its documents in both stores |
| Embedding model changed | `ensure_collection` refuses mismatched vector sizes; use a new `QDRANT_COLLECTION` and re-ingest |

## 3. Retrieval

* **Dense:** cosine similarity in Qdrant over active child chunks, filtered by class, subject
  (case-insensitive, resolved to stored values), book and chapter.
* **Lexical:** a MongoDB text index with `default_language: "none"` (no stemming), so exact technical terms,
  names and formulas match in Hindi and English.
* **Fusion:** Reciprocal Rank Fusion (`score = Σ 1/(k + rank)`), which needs no score calibration across the
  two retrievers.
* **No language filter.** Embeddings are multilingual: a Hindi question retrieves from English-medium books
  and the reverse. The answer is still written in the student's language.
* **Context:** each child expands to its parent passage. Several children of one parent count once,
  near-duplicates (≥ 80% shared word 3-grams) are dropped, and evidence stays within
  `RAG_MAX_CONTEXT_CHUNKS` and `RAG_CONTEXT_TOKEN_BUDGET`.

There is no reranker yet. A cross-encoder would add a heavy model dependency, and LLM reranking would add
latency and cost per question. Measure the recall gap with `rag-eval` before adding one.

## 4. Generation and grounding

* Retrieved text is placed in the user turn inside `<evidence>` and declared untrusted. It is never part
  of the system prompt.
* The model answers the student's **original** question in the chosen language. For follow-ups it also sees
  the resolved standalone question and the last `RAG_HISTORY_TURNS` turns.
* If the evidence does not answer the question, the model returns `INSUFFICIENT_EVIDENCE`, which becomes a
  localized abstention. With no evidence at all, no generation call is made.
* Citation markers are validated: numbers that do not refer to a supplied passage are removed, and only
  cited passages are returned as sources.
* `grounded = true` only when the evidence grade passed `RAG_GROUNDING_THRESHOLD` **and** the answer cites at
  least one valid passage.
* LLM calls per question: 1 analysis + 1–`RAG_MAX_ITERATIONS` grades + at most 1 generation (previously:
  classification + rewrite + a full generation and a grade on every attempt).
* GPT-5/o-series reasoning models get `max_completion_tokens` with headroom and no `temperature`
  (`core/openai.py:chat_params`).

### Streaming contract (`POST /chat/sessions/{id}/messages/stream`)

Server-Sent Events, all emitted by real pipeline steps:

| Event | Data | When |
| --- | --- | --- |
| `start` | `{session_id}` | Immediately |
| `stage` | `{stage: understanding\|searching\|checking\|writing, attempt?, passages?}` | As each step begins |
| `token` | `{text}` | While the answer is generated (OpenAI streaming); the opening characters are held back until it is clear the model is not abstaining |
| `done` | `{user_message, assistant_message, quota, latency_ms}` | The validated final answer (citations checked), which replaces the streamed draft |
| `error` | `{status_code, detail, code?}` | Quota (429 with `DAILY_AI_QUOTA_EXCEEDED`), rate limits, failures |

Closing the connection (the web app's Stop button) cancels generation and refunds the question. Citations
in messages carry `index` (the `[n]` in the text), `page_end` and `excerpt` (the passage) for source previews.

Diagnostics (queries, candidate ids and scores, passages, timings, token usage, stop reason) are stored on
each assistant `ChatMessage.diagnostics`. They are never returned by the student API and contain no
document text.

A question whose AI call fails is refunded to the daily quota exactly once.

## 5. Configuration

All `RAG_*` and `CHUNK_*` variables are documented in `backend/.env.example`. The defaults are starting points,
not tuned values: calibrate them with the evaluation harness (`backend/evaluation/README.md`).

## 6. Operations

```bash
cd backend
python -m app.cli rag-search --query "..." [--class-level 10] [--subject Science]   # inspect retrieval
python -m app.cli rag-eval --dataset evaluation/ncert.jsonl --mode retrieval          # measure
python -m app.cli ncert-reingest [--book-id ID]                                         # rebuild chunks + vectors
python -m app.cli sync-indexes                                                          # after index changes
```

### Upgrading from chunking v1

1. Deploy, then run `python -m app.cli sync-indexes` once. The new text index and job index are additive
   and created at startup; this is only needed if MongoDB reports an index conflict.
2. Existing documents keep answering. Their v1 parent vectors are excluded from search automatically.
3. Run `python -m app.cli ncert-reingest` to rebuild every document with sentence-aware chunks, page ranges
   and contextual embeddings. Each document is hidden only while it is being re-processed.
4. Run `rag-eval` before and after, and keep the reports.

## 7. Known limitations

* PDF only, and only PDFs with a text layer: scanned PDFs are rejected with a clear error (no OCR).
* Tables and equations are extracted as text lines by `pypdf`; layout is not reconstructed.
* Hindi PDFs with legacy (non-Unicode) fonts extract as garbled text; this cannot be fixed without OCR or
  font mapping.
* Responses are generated in full, then streamed to the client in pieces (no token streaming yet).
* No reranker and no LLM-judge faithfulness score; both should be justified by evaluation results first.
* Token counts are estimated from characters; budgets are approximate by design.
