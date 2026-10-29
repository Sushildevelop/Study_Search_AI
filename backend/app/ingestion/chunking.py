"""Structure-aware parent/child chunking.

Sections (from headings) are never mixed. Inside a section, whole sentences are packed into parent chunks
(the context shown to the model) and smaller child chunks (what is embedded and searched). Children carry a
sentence-aligned overlap so a fact split across a boundary is still findable, and every chunk records the
exact pages it came from.
"""

from dataclasses import dataclass, field
import re

from app.core.config import settings
from app.ingestion.structure import StructuredBlock

# Stored on every chunk; bump it whenever the output of this module changes.
CHUNKING_VERSION = "sentence-parent-child-v2"

_SENTENCE_END = re.compile(r"[.?!।]['\")\]]*$")
# Words ending in "." that rarely end a sentence in textbooks.
_ABBREVIATIONS = {"e.g.", "i.e.", "etc.", "fig.", "no.", "vs.", "dr.", "mr.", "mrs.", "st.", "approx.", "eq.", "ch."}
# A trailing child smaller than this share of the child size is merged into the previous one.
_MIN_CHILD_RATIO = 0.3


@dataclass(slots=True)
class ChunkDraft:
    content: str
    page_number: int
    sequence: int
    heading_path: list[str] = field(default_factory=list)
    chunk_type: str = "child"
    parent_sequence: int | None = None
    page_end: int | None = None
    word_count: int = 0


@dataclass(slots=True)
class ChunkingConfig:
    parent_max_words: int = 220
    child_max_words: int = 90
    child_overlap_words: int = 15

    @classmethod
    def from_settings(cls) -> "ChunkingConfig":
        return cls(settings.chunk_parent_max_words, settings.chunk_child_max_words, settings.chunk_child_overlap_words)


# A sentence is a list of (word, page) pairs, so chunks know which pages they span.
Sentence = list[tuple[str, int]]


def _ends_sentence(word: str) -> bool:
    return bool(_SENTENCE_END.search(word)) and word.lower() not in _ABBREVIATIONS


def _sentences(blocks: list[StructuredBlock]) -> list[Sentence]:
    sentences: list[Sentence] = []
    current: Sentence = []
    for block in blocks:
        for word in block.text.split():
            current.append((word, block.page_number))
            if _ends_sentence(word):
                sentences.append(current)
                current = []
    if current:
        sentences.append(current)
    return sentences


def _split_long(sentence: Sentence, max_words: int) -> list[Sentence]:
    """Hard-split a sentence longer than a whole chunk (tables and lists often extract as one 'sentence')."""
    return [sentence[start:start + max_words] for start in range(0, len(sentence), max_words)] if len(sentence) > max_words else [sentence]


def _pack(sentences: list[Sentence], max_words: int, overlap_words: int = 0) -> list[Sentence]:
    """Greedily pack whole sentences into windows of at most ``max_words``, carrying trailing overlap."""
    units = [part for sentence in sentences for part in _split_long(sentence, max_words)]
    windows: list[Sentence] = []
    # Words at the start of each window repeated from the previous one (the overlap).
    carried_counts: list[int] = []
    current: list[Sentence] = []
    size = 0
    carried_size = 0
    for unit in units:
        if current and size + len(unit) > max_words:
            windows.append([word for sentence in current for word in sentence])
            carried_counts.append(carried_size)
            # Start the next window with the last sentences of this one, within the overlap budget.
            carried: list[Sentence] = []
            carried_size = 0
            for sentence in reversed(current):
                if carried_size + len(sentence) > overlap_words or carried_size + len(sentence) + len(unit) > max_words:
                    break
                carried.insert(0, sentence)
                carried_size += len(sentence)
            current, size = carried, carried_size
        current.append(unit)
        size += len(unit)
    if current:
        windows.append([word for sentence in current for word in sentence])
        carried_counts.append(carried_size)
    # Merge a tiny tail into its predecessor (minus the words it repeats) instead of indexing a fragment.
    if len(windows) > 1 and len(windows[-1]) - carried_counts[-1] < max_words * _MIN_CHILD_RATIO:
        tail = windows.pop()
        windows[-1] = windows[-1] + tail[carried_counts.pop():]
    return windows


def _draft(words: Sentence, sequence: int, path: list[str], chunk_type: str, parent: int | None) -> ChunkDraft:
    pages = [page for _, page in words]
    return ChunkDraft(
        content=" ".join(word for word, _ in words),
        page_number=min(pages),
        page_end=max(pages),
        sequence=sequence,
        heading_path=list(path),
        chunk_type=chunk_type,
        parent_sequence=parent,
        word_count=len(words),
    )


def _sections(blocks: list[StructuredBlock]) -> list[tuple[list[str], list[StructuredBlock]]]:
    """Body blocks grouped under the heading that precedes them."""
    sections: list[tuple[list[str], list[StructuredBlock]]] = []
    for block in blocks:
        if block.is_heading or not sections or sections[-1][0] != block.heading_path:
            sections.append((block.heading_path, []))
        if not block.is_heading:
            sections[-1][1].append(block)
    return [(path, body) for path, body in sections if body]


def semantic_hierarchical_chunk(blocks: list[StructuredBlock], config: ChunkingConfig | None = None) -> list[ChunkDraft]:
    cfg = config or ChunkingConfig.from_settings()
    out: list[ChunkDraft] = []
    sequence = 0
    for path, body in _sections(blocks):
        sentences = _sentences(body)
        for parent_words in _pack(sentences, cfg.parent_max_words):
            parent_sequence = sequence
            out.append(_draft(parent_words, sequence, path, "parent", None))
            sequence += 1
            # Re-derive sentences inside the parent so children stay sentence-aligned.
            parent_sentences: list[Sentence] = []
            current: Sentence = []
            for word, page in parent_words:
                current.append((word, page))
                if _ends_sentence(word):
                    parent_sentences.append(current)
                    current = []
            if current:
                parent_sentences.append(current)
            for child_words in _pack(parent_sentences, cfg.child_max_words, cfg.child_overlap_words):
                out.append(_draft(child_words, sequence, path, "child", parent_sequence))
                sequence += 1
    return out
