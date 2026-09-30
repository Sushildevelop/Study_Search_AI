from app.models.ncert import NCERTChunk

def build_chunk_payload(chunk:NCERTChunk)->dict:
    return {
        "chunk_id":chunk.chunk_id,"document_id":str(chunk.document_id),"book_id":str(chunk.book_id),
        "chapter_id":str(chunk.chapter_id) if chunk.chapter_id else None,
        "section_id":str(chunk.section_id) if chunk.section_id else None,
        "parent_chunk_id":str(chunk.parent_chunk_id) if chunk.parent_chunk_id else None,
        "content":chunk.content,"page_number":chunk.page_number,"heading_path":chunk.heading_path,
        "class_level":chunk.class_level,"subject":chunk.subject,"language":chunk.language,
        "book_name":chunk.book_name,"chapter_name":chunk.chapter_name,"section_name":chunk.section_name,
        "document_version":chunk.document_version,"status":chunk.status.value,
        "chunk_type":chunk.chunk_type.value,"sequence":chunk.sequence,
    }
