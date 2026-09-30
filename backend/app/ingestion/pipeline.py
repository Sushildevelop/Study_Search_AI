from dataclasses import dataclass
from hashlib import sha256
from app.ingestion.chunking import ChunkDraft,ChunkingConfig,semantic_hierarchical_chunk
from app.ingestion.pdf_extractor import extract_pdf_pages
from app.ingestion.structure import detect_blocks

@dataclass(slots=True)
class PreparedDocument:
    content_hash:str; page_count:int; chunks:list[ChunkDraft]

def prepare_document(content:bytes,config:ChunkingConfig|None=None)->PreparedDocument:
    pages=extract_pdf_pages(content)
    chunks=semantic_hierarchical_chunk(detect_blocks(pages),config)
    return PreparedDocument(sha256(content).hexdigest(),len(pages),chunks)
