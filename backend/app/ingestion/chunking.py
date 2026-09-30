from dataclasses import dataclass,field
import re
from app.ingestion.structure import StructuredBlock

@dataclass(slots=True)
class ChunkDraft:
    content:str; page_number:int; sequence:int; heading_path:list[str]=field(default_factory=list); chunk_type:str="child"; parent_sequence:int|None=None
@dataclass(slots=True)
class ChunkingConfig:
    parent_max_words:int=220; child_max_words:int=90; child_overlap_words:int=15

def _split_words(text,max_words,overlap):
    words=re.findall(r"\S+",text); out=[]; start=0; step=max(1,max_words-overlap)
    while start<len(words):
        out.append(" ".join(words[start:start+max_words]))
        if start+max_words>=len(words): break
        start+=step
    return out

def semantic_hierarchical_chunk(blocks,config=None):
    cfg=config or ChunkingConfig(); groups=[]; current=None
    for b in blocks:
        if b.is_heading:
            if current and current["texts"]: groups.append(current)
            current={"texts":[],"page":b.page_number,"path":b.heading_path.copy()}; continue
        if current is None: current={"texts":[],"page":b.page_number,"path":b.heading_path.copy()}
        candidate=" ".join(current["texts"]+[b.text])
        if current["texts"] and len(candidate.split())>cfg.parent_max_words:
            groups.append(current); current={"texts":[b.text],"page":b.page_number,"path":b.heading_path.copy()}
        else: current["texts"].append(b.text)
    if current and current["texts"]: groups.append(current)
    out=[]; seq=0
    for g in groups:
        parent=seq; text=" ".join(g["texts"]).strip()
        out.append(ChunkDraft(text,g["page"],seq,g["path"],"parent")); seq+=1
        for child in _split_words(text,cfg.child_max_words,cfg.child_overlap_words):
            out.append(ChunkDraft(child,g["page"],seq,g["path"],"child",parent)); seq+=1
    return out
