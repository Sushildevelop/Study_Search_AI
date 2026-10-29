"""PDF text extraction and cleaning.

Cleaning is deliberately conservative: it repairs extraction artifacts (split words, ligatures, running
headers) but never rewrites content, so formulas, units and Devanagari text survive intact.
"""

from collections import Counter
from dataclasses import dataclass
from io import BytesIO
import re
import unicodedata

from pypdf import PdfReader

from app.ingestion.exceptions import EmptyDocumentError, InvalidDocumentError, ScannedDocumentError

PARSER_VERSION = "pypdf-2"

# Characters that only disturb tokenisation. ZWJ/ZWNJ are kept: they change how Devanagari renders.
_INVISIBLE = dict.fromkeys(map(ord, "\x00\u00ad\u200b\ufeff"), None)
# NFKC would also fold "x²" into "x2", so only typographic ligatures are expanded.
_LIGATURES = {"\ufb00": "ff", "\ufb01": "fi", "\ufb02": "fl", "\ufb03": "ffi", "\ufb04": "ffl"}
_HYPHEN_BREAK = re.compile(r"([A-Za-z])-\n([a-z])")
_PAGE_NUMBER_LINE = re.compile(r"^(?:page\s*)?\d{1,4}$", re.I)

# A page with less text than this probably holds only a scanned image.
_MIN_CHARS_PER_TEXT_PAGE = 40
# Documents where fewer pages than this share have text are treated as scans (OCR is not supported).
_MIN_TEXT_PAGE_RATIO = 0.5
# A short line on at least this share of pages is a running header or footer ("Science", "Reprint 2024-25").
_REPEATED_LINE_RATIO = 0.4
_REPEATED_LINE_MAX_CHARS = 60
_REPEATED_LINE_MIN_PAGES = 4


@dataclass(slots=True)
class ExtractedPage:
    page_number: int
    text: str


def normalize_text(text: str) -> str:
    """Repair extraction artifacts; one cleaned line per source line, blank lines dropped."""
    text = unicodedata.normalize("NFC", text).translate(_INVISIBLE)
    for ligature, replacement in _LIGATURES.items():
        text = text.replace(ligature, replacement)
    # "photo-\nsynthesis" -> "photosynthesis"; hyphenated compounds before an uppercase word are kept.
    text = _HYPHEN_BREAK.sub(r"\1\2", text)
    return "\n".join(" ".join(line.split()) for line in text.splitlines() if line.strip())


def _remove_repeated_lines(pages: list[ExtractedPage]) -> list[ExtractedPage]:
    """Drop running headers/footers and bare page numbers that repeat across pages."""
    if len(pages) < _REPEATED_LINE_MIN_PAGES:
        return pages
    # Exact matches only: lines that differ just in numbers ("Activity 1.1", "Activity 1.2", "Figure 2.3")
    # are content and must survive. Bare page numbers are handled separately.
    counts = Counter(
        line.lower() for page in pages for line in set(page.text.splitlines()) if len(line) <= _REPEATED_LINE_MAX_CHARS
    )
    repeated = {line for line, count in counts.items() if count / len(pages) >= _REPEATED_LINE_RATIO}
    cleaned = []
    for page in pages:
        lines = [
            line for line in page.text.splitlines()
            if line.lower() not in repeated and not _PAGE_NUMBER_LINE.match(line)
        ]
        cleaned.append(ExtractedPage(page.page_number, "\n".join(lines)))
    return cleaned


def extract_pdf_pages(content: bytes) -> list[ExtractedPage]:
    try:
        reader = PdfReader(BytesIO(content))
        if reader.is_encrypted:
            raise InvalidDocumentError("Encrypted PDFs are not supported")
        raw = [ExtractedPage(index, normalize_text(page.extract_text() or "")) for index, page in enumerate(reader.pages, 1)]
    except InvalidDocumentError:
        raise
    except Exception as exc:
        raise InvalidDocumentError("Unable to parse PDF document") from exc
    if not raw:
        raise EmptyDocumentError("The PDF has no pages")

    text_pages = [page for page in raw if len(page.text) >= _MIN_CHARS_PER_TEXT_PAGE]
    if not text_pages:
        raise EmptyDocumentError("No extractable text found in PDF")
    if len(text_pages) / len(raw) < _MIN_TEXT_PAGE_RATIO:
        raise ScannedDocumentError(
            f"Only {len(text_pages)} of {len(raw)} pages contain text; the PDF looks scanned and OCR is not supported"
        )
    pages = [page for page in _remove_repeated_lines(raw) if page.text]
    return pages
