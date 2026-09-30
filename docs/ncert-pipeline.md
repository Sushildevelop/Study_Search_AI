# NCERT Knowledge Pipeline

## Source of truth

MongoDB stores the authoritative NCERT documents, structures, chunks, metadata, and ingestion state. Qdrant is the retrieval index.

## Lifecycle

1. Admin submits or manages an NCERT document.
2. File validation checks type/size and content identity.
3. Document storage uses safe hash-based paths.
4. PDF text is extracted and normalized.
5. Headings, chapters, sections, and page context are detected.
6. Hierarchical semantic chunking creates parent and child chunks.
7. Embeddings are generated in bounded batches.
8. Qdrant points are indexed with NCERT metadata.
9. Ingestion progress/status is persisted.
10. Retrieval later filters to active/valid NCERT content.

## Chunking

Parent chunks preserve broader context. Child chunks are smaller retrieval units and use bounded overlap. Page number and heading path are retained for citation quality.

## Worker boundary

Large parsing and indexing workloads run in the NCERT worker rather than the interactive API process.

## Deduplication

Document identity uses content hashing so duplicate uploads can be recognized before creating a second knowledge copy.
