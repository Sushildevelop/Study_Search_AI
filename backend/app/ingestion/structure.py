"""Turns extracted lines into blocks that know their heading path (chapter > section > subsection)."""

from dataclasses import dataclass, field
import re

from app.ingestion.pdf_extractor import ExtractedPage


@dataclass(slots=True)
class StructuredBlock:
    text: str
    page_number: int
    heading_path: list[str] = field(default_factory=list)
    is_heading: bool = False
    heading_level: int = 0


_CHAPTER = (re.compile(r"^chapter\s+\d+\b", re.I), re.compile(r"^अध्याय\s+\d+"))
# "1.2 Chemical Reactions", "1.2.3 Types of Reactions"
_SECTION = re.compile(r"^(\d+(?:\.\d+)+)\s+\S")
# "1. Introduction", "2) Activity"
_NUMBERED = re.compile(r"^\d+[.)]\s+\S")
# Headings are short and are not sentences: no closing punctuation (Hindi "।" included).
_SENTENCE_END = re.compile(r"[.?!।;,]$")
_MAX_HEADING_WORDS = 12
_MAX_HEADING_CHARS = 120
_MAX_NUMBERED_HEADING_WORDS = 8


def _looks_like_heading(text: str, max_words: int) -> bool:
    return len(text.split()) <= max_words and len(text) <= _MAX_HEADING_CHARS and not _SENTENCE_END.search(text)


def heading_level(text: str) -> int:
    """1 for chapters, 2+ for numbered sections by depth, 0 for body text."""
    if any(pattern.match(text) for pattern in _CHAPTER) and len(text) <= _MAX_HEADING_CHARS:
        return 1
    section = _SECTION.match(text)
    # "1.5 kg of water is heated." is body text: it is long or ends like a sentence.
    if section and _looks_like_heading(text, _MAX_HEADING_WORDS):
        return min(section.group(1).count(".") + 1, 5)
    # Numbered list items ("1. Water boils at 100 °C.") are content, not headings.
    if _NUMBERED.match(text) and _looks_like_heading(text, _MAX_NUMBERED_HEADING_WORDS):
        return 2
    if text.endswith(":") and 2 <= len(text.split()) <= _MAX_HEADING_WORDS and len(text) <= _MAX_HEADING_CHARS:
        return 4
    return 0


def detect_blocks(pages: list[ExtractedPage]) -> list[StructuredBlock]:
    out: list[StructuredBlock] = []
    path: list[tuple[int, str]] = []
    for page in pages:
        for line in page.text.splitlines():
            text = line.strip()
            if not text:
                continue
            level = heading_level(text)
            if level:
                # A heading closes every open heading at its level or deeper.
                path = [(lvl, title) for lvl, title in path if lvl < level] + [(level, text)]
            titles = [title for _, title in path]
            out.append(StructuredBlock(text, page.page_number, titles, is_heading=bool(level), heading_level=level))
    return out
