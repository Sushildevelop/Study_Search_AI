from dataclasses import dataclass
from io import BytesIO
from pypdf import PdfReader
from app.ingestion.exceptions import EmptyDocumentError, InvalidDocumentError

@dataclass(slots=True)
class ExtractedPage:
    page_number:int
    text:str

def normalize_text(text:str)->str:
    return "\n".join(" ".join(x.split()) for x in text.replace("\x00"," ").splitlines() if x.strip())

def extract_pdf_pages(content:bytes)->list[ExtractedPage]:
    try: reader=PdfReader(BytesIO(content))
    except Exception as exc: raise InvalidDocumentError("Unable to parse PDF document") from exc
    pages=[ExtractedPage(i,normalize_text(p.extract_text() or "")) for i,p in enumerate(reader.pages,1)]
    pages=[p for p in pages if p.text]
    if not pages: raise EmptyDocumentError("No extractable text found in PDF")
    return pages
