import pytest

from app.ingestion.chunking import ChunkingConfig, semantic_hierarchical_chunk
from app.ingestion.exceptions import EmptyDocumentError
from app.ingestion.pdf_extractor import ExtractedPage, _remove_repeated_lines, extract_pdf_pages, normalize_text
from app.ingestion.structure import StructuredBlock, detect_blocks, heading_level

SMALL = ChunkingConfig(parent_max_words=60, child_max_words=25, child_overlap_words=8)


def _chunks(pages: dict[int, str], config: ChunkingConfig = SMALL):
    return semantic_hierarchical_chunk(detect_blocks([ExtractedPage(n, normalize_text(t)) for n, t in pages.items()]), config)


def test_semantic_chunking_preserves_hierarchy_and_non_empty_content():
    blocks = [
        StructuredBlock(text="Chapter 1", page_number=1, is_heading=True, heading_path=["Chapter 1"]),
        StructuredBlock(text="This is NCERT content. " * 12, page_number=1, is_heading=False, heading_path=["Chapter 1"]),
    ]
    chunks = semantic_hierarchical_chunk(blocks, ChunkingConfig(parent_max_words=30, child_max_words=10, child_overlap_words=2))
    assert chunks[0].chunk_type == "parent" and chunks[0].heading_path == ["Chapter 1"]
    assert all(chunk.content.strip() for chunk in chunks)


@pytest.mark.parametrize(
    "line,level",
    [
        ("Chapter 1 Chemical Reactions", 1),
        ("अध्याय 2 अम्ल, क्षारक एवं लवण", 1),
        ("1.2 Types of Chemical Reactions", 2),
        ("1.2.3 Displacement Reaction", 3),
        ("1. Introduction", 2),
        ("1. Clean a magnesium ribbon about 3 cm long by rubbing it.", 0),  # numbered list item
        ("1.5 kg of water is heated in a beaker until it boils.", 0),  # decimal, not a section
        ("Plants need sunlight to make food.", 0),
    ],
)
def test_heading_detection(line, level):
    assert heading_level(line) == level


def test_children_are_sentence_aligned_and_reference_their_parent():
    text = " ".join(f"Sentence number {i} explains one idea clearly." for i in range(12))
    chunks = _chunks({1: f"1.1 Ideas\n{text}"})
    parents = [c for c in chunks if c.chunk_type == "parent"]
    children = [c for c in chunks if c.chunk_type == "child"]
    assert parents and children
    assert all(child.content.endswith(".") for child in children)
    assert all(child.parent_sequence in {p.sequence for p in parents} for child in children)
    assert all(c.word_count <= SMALL.parent_max_words * 1.3 for c in parents)


def test_children_overlap_by_whole_sentences():
    text = " ".join(f"Fact {i} is stated here." for i in range(10))
    children = [c for c in _chunks({1: f"1.1 Facts\n{text}"}) if c.chunk_type == "child"]
    first_end = children[0].content.rsplit(". ", 1)[-1]
    assert first_end in children[1].content  # the last sentence is carried over


def test_sections_are_never_mixed_and_pages_are_tracked():
    chunks = _chunks({
        1: "1.1 Acids\nAcids taste sour and turn blue litmus red.",
        2: "Acids react with metals.\n1.2 Bases\nBases taste bitter and feel soapy.",
    })
    for chunk in chunks:
        assert not ("Acids" in chunk.content and "Bases" in chunk.content)
    acids = next(c for c in chunks if c.chunk_type == "parent" and "Acids" in c.content)
    assert (acids.page_number, acids.page_end) == (1, 2)


def test_hindi_sentences_split_on_danda():
    text = "प्रकाश संश्लेषण एक प्रक्रिया है। पौधे सूर्य के प्रकाश से भोजन बनाते हैं। यह क्लोरोफिल की उपस्थिति में होता है।"
    children = [c for c in _chunks({1: text}, ChunkingConfig(60, 9, 0)) if c.chunk_type == "child"]
    assert all(child.content.endswith("।") for child in children)


def test_chunking_is_deterministic():
    pages = {1: "1.1 Light\nLight travels in straight lines. " * 30}
    assert [(c.content, c.sequence) for c in _chunks(pages)] == [(c.content, c.sequence) for c in _chunks(pages)]


def test_tiny_tail_is_merged_not_indexed_alone():
    text = " ".join(["Alpha beta gamma delta epsilon zeta eta theta iota kappa."] * 4) + " End."
    children = [c for c in _chunks({1: text}, ChunkingConfig(200, 40, 0)) if c.chunk_type == "child"]
    assert all(child.word_count > 2 for child in children)


def test_normalize_text_repairs_artifacts_without_touching_math():
    assert normalize_text("photo-\nsynthesis") == "photosynthesis"
    assert normalize_text("\ufb01lter \u00adpaper") == "filter paper"
    assert normalize_text("x² + H₂O at 9.8 m/s²") == "x² + H₂O at 9.8 m/s²"
    assert normalize_text("Non-\nMetals") == "Non-\nMetals"  # real compound before a capital letter is kept


def test_running_headers_and_page_numbers_are_removed_but_numbered_content_is_kept():
    pages = [ExtractedPage(n, f"SCIENCE\nActivity 1.{n}\nReal content on page {n}.\nReprint 2024-25\n{n}") for n in range(1, 6)]
    cleaned = _remove_repeated_lines(pages)
    assert all(page.text == f"Activity 1.{page.page_number}\nReal content on page {page.page_number}." for page in cleaned)


def test_pdf_without_text_is_rejected():
    from io import BytesIO

    from pypdf import PdfWriter

    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    buffer = BytesIO()
    writer.write(buffer)
    with pytest.raises(EmptyDocumentError):
        extract_pdf_pages(buffer.getvalue())
