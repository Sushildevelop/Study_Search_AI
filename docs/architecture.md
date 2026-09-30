# Architecture

## System shape

The platform is split into a customer/admin/staff frontend and an async FastAPI backend.

```
Browser
  |
  v
Nginx
  |----------------------|
  v                      v
Next.js               FastAPI
                         |
          +--------------+--------------+
          |              |              |
       MongoDB         Redis         Qdrant
          |              |              |
   application data   quota/cache   NCERT vector index
          |
          v
   NCERT ingestion worker
          |
          +--> PDF extraction
          +--> structure detection
          +--> hierarchical chunking
          +--> embeddings
          +--> Qdrant indexing

FastAPI AI path:
Question -> language/intent classification -> query rewrite -> bounded retrieval -> evidence grading -> grounded answer
                                      |
                                      +--> NCERT citations
