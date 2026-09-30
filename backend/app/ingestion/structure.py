from dataclasses import dataclass,field
import re
from app.ingestion.pdf_extractor import ExtractedPage

@dataclass(slots=True)
class StructuredBlock:
    text:str; page_number:int; heading_path:list[str]=field(default_factory=list); is_heading:bool=False; heading_level:int=0

_CHAPTER=(re.compile(r"^chapter\s+\d+\b",re.I),re.compile(r"^अध्याय\s+\d+\b"))
_SECTION=re.compile(r"^\d+(?:\.\d+)+\s+.+")
_NUMBERED=re.compile(r"^\d+[.)]\s+.+")

def heading_level(text:str)->int:
    if any(p.match(text) for p in _CHAPTER): return 1
    if _SECTION.match(text) or _NUMBERED.match(text): return 2
    if 2<=len(text.split())<=12 and len(text)<=120 and text.endswith(":"): return 3
    return 0

def detect_blocks(pages:list[ExtractedPage])->list[StructuredBlock]:
    out=[]; path=[]
    for page in pages:
        for text in page.text.splitlines():
            text=text.strip()
            if not text: continue
            level=heading_level(text)
            if level:
                path=path[:level-1]+[text]
                out.append(StructuredBlock(text,page.page_number,path.copy(),True,level))
            else: out.append(StructuredBlock(text,page.page_number,path.copy()))
    return out
