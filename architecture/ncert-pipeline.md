# NCERT Ingestion Pipeline

NCERT is the authoritative educational content source for grounded tutoring.

## Lifecycle

```text
PDF
 │
 ▼
Validate
 │
 ▼
Hash
 │
 ▼
Deduplicate
 │
 ▼
Extract text
 │
 ▼
Normalize
 │
 ▼
Detect structure
 │
 ▼
Create hierarchical chunks
 │
 ▼
Persist to MongoDB
 │
 ▼
Generate embeddings
 │
 ▼
Index in Qdrant
```

## Validation

The ingestion service validates:

- MIME type
- file extension
- configurable maximum size

The document receives a SHA-256 hash used for deterministic deduplication.

## Structure extraction

The parser attempts to identify:

- book
- chapter
- section
- headings
- pages
- sequence

The resulting hierarchy is preserved in chunk metadata.

## Chunking

Chunks are semantic rather than arbitrary fixed-size slices.

Parent/child relationships allow the retrieval layer to recover broader context when a small chunk is insufficient.

Chunk metadata includes:

```text
book
class
subject
language
chapter
section
page
heading
sequence
parent_id
version
source
```

Chunk sizes and overlap are bounded through configuration.

## Persistence

MongoDB stores the canonical chunks.

Qdrant stores their vector representations and retrieval metadata.

This distinction allows the vector index to be rebuilt without treating the vector database as the source of truth.

## Embeddings

The embedding provider is abstracted behind an application service.

Embedding requests are batched and retried with bounded exponential backoff.

The configured model determines vector dimensions; Qdrant collection initialization uses the detected dimension rather than assuming a hard-coded size.

## Indexing

Qdrant payloads support retrieval filters for:

- class
- subject
- language
- book
- chapter
- active content

The retrieval layer also applies similarity thresholds and result limits.

## Failure handling

Ingestion jobs persist status and progress.

Supported job behavior includes:

- pending
- processing
- completed
- failed
- cancelled

Retries are bounded and failures are surfaced through job state rather than hidden inside request logs.
