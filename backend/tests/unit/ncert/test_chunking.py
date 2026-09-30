from app.ingestion.chunking import chunk_text


def test_chunking_returns_non_empty_chunks():
    text = "\n\n".join([f"Paragraph {i} contains NCERT content." for i in range(20)])
    chunks = chunk_text(text)
    assert chunks
    assert all(chunk.strip() for chunk in chunks)
