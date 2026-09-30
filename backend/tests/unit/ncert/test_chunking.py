from app.ingestion.chunking import ChunkingConfig, semantic_hierarchical_chunk
from app.ingestion.structure import StructuredBlock


def test_semantic_chunking_preserves_hierarchy_and_non_empty_content():
    blocks = [
        StructuredBlock(text="Chapter 1", page_number=1, is_heading=True, heading_path=["Chapter 1"]),
        StructuredBlock(text="This is NCERT content. " * 12, page_number=1, is_heading=False, heading_path=["Chapter 1"]),
    ]
    chunks = semantic_hierarchical_chunk(blocks, ChunkingConfig(parent_max_words=30, child_max_words=10, child_overlap_words=2))
    assert chunks
    assert chunks[0].chunk_type == "parent"
    assert chunks[0].heading_path == ["Chapter 1"]
    assert all(chunk.content.strip() for chunk in chunks)
