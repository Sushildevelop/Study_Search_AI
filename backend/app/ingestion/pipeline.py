from dataclasses import dataclass
from hashlib import sha256

from app.ingestion.chunking import CHUNKING_VERSION, ChunkDraft, ChunkingConfig, semantic_hierarchical_chunk
from app.ingestion.pdf_extractor import PARSER_VERSION, extract_pdf_pages
from app.ingestion.structure import detect_blocks


@dataclass(slots=True)
class PreparedDocument:
    content_hash: str
    page_count: int
    chunks: list[ChunkDraft]
    parser_version: str = PARSER_VERSION
    chunking_version: str = CHUNKING_VERSION


def prepare_document(content: bytes, config: ChunkingConfig | None = None) -> PreparedDocument:
    """CPU-bound (PDF parsing); run it in a worker thread from async code."""
    pages = extract_pdf_pages(content)
    chunks = semantic_hierarchical_chunk(detect_blocks(pages), config)
    return PreparedDocument(sha256(content).hexdigest(), len(pages), chunks)
