import io

from PIL import Image
import pytest

from app.mistakes.checkers import run_checks
from app.mistakes.detector import Evidence
from app.mistakes.preprocess import MAX_SHORT_SIDE, UploadRejected, prepare_pages, sniff
from app.mistakes.report import build_report
from app.mistakes.schemas import SheetReading, SheetReview

READING = {
    "subject": "Mathematics", "class_level": "8", "questions": [{
        "id": "q1", "number": "3", "question_text": "Find the area of a rectangle 7 cm by 3 cm, then add 5.",
        "box": [50, 80, 950, 600],
        "steps": [
            {"id": "q1s1", "text": "Area = 7 × 3 = 24", "math": "7*3=24", "box": [60, 120, 900, 180]},
            {"id": "q1s2", "text": "24 + 5 = 29", "math": "24+5=29", "box": [60, 200, 900, 260]},
            {"id": "q1s3", "text": "Answer 29 cm", "box": "not a box"},
        ],
        "final_answer": "29 cm",
    }],
}


def review(findings):
    return SheetReview.model_validate({
        "questions": [{"id": "q1", "topic": "Area of a rectangle", "verdict": "incorrect", "reference_steps": ["7 × 3 = 21", "21 + 5 = 26"],
                       "reference_answer": "26 cm²", "marks_awarded": 1, "marks_total": 3, "strengths": ["Correct formula"]}],
        "findings": findings, "summary": "Close!", "focus_tips": ["Re-check multiplication"],
        "practice": [{"question": "Area of 6 cm by 4 cm?", "answer": "24 cm²"}],
    })


def test_model_output_is_coerced_not_rejected():
    reading = SheetReading.model_validate(READING)
    assert reading.subject == "mathematics" and reading.class_level == 8
    assert reading.questions[0].steps[2].box is None
    finding = review([{"question_id": "q1", "step_id": "q1s1", "category": "Calculation", "severity": "MAJOR", "title": "x" * 300,
                       "confidence": 85}]).findings[0]
    assert finding.category == "calculation" and finding.severity == "major" and finding.confidence == 0.85
    assert len(finding.title) == 90


def test_checker_confirms_overrules_and_adds_findings():
    reading = SheetReading.model_validate(READING)
    checks = run_checks(reading)
    report = build_report(reading, review([
        # Confirmed by the checker.
        {"question_id": "q1", "step_id": "q1s1", "category": "calculation", "title": "7 × 3 is 21", "confidence": 0.8},
        # Wrong claim: 24 + 5 really is 29, so this is overruled.
        {"question_id": "q1", "step_id": "q1s2", "category": "calculation", "title": "Addition error", "confidence": 0.7},
        # A unit slip the checker can't judge stays, pinned to its question when the step id is unknown.
        {"question_id": "q9", "step_id": "q1s3", "category": "unit", "severity": "minor", "title": "Use cm²", "confidence": 0.9},
    ]), checks, [])

    assert [f.title for f in report.findings] == ["7 × 3 is 21", "Use cm²"]
    first, unit = report.findings
    assert first.verified_by == "calculation" and first.confidence == 0.99 and first.first_error is True
    assert first.box == [60, 120, 900, 180] and first.page == 1
    assert unit.question_id == "q1" and unit.first_error is False and unit.box is None
    assert report.stats.lines_checked == 2 and report.stats.verified == 1 and report.stats.overruled == 1
    assert report.score == 33  # 1 of 3 marks
    assert report.counts == {"calculation": 1, "unit": 1}
    steps = {step.id: step.ok for step in report.questions[0].steps}
    assert steps == {"q1s1": False, "q1s2": True, "q1s3": False}


def test_checker_adds_a_mistake_the_model_missed_and_links_sources():
    reading = SheetReading.model_validate(READING)
    evidence = [Evidence(index=1, book_name="Mathematics", chapter_name="Mensuration", page_number=170, content="Area = l × b")]
    report = build_report(reading, review([
        {"question_id": "q1", "step_id": "q1s3", "category": "unit", "title": "Area is in cm²", "source": 1, "confidence": 0.9},
        {"question_id": "q1", "step_id": "q1s3", "category": "fact", "title": "Bad source", "source": 7, "confidence": 0.9},
    ]), run_checks(reading), evidence)
    added = report.findings[0]
    assert added.step_id == "q1s1" and added.verified_by == "calculation" and "7 × 3 = 21, not 24" in added.explanation
    assert report.findings[1].source.book_name == "Mathematics" and report.findings[2].source is None
    assert [source.index for source in report.sources] == [1]


def _png(width, height, color=(240, 240, 240)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), color).save(buffer, format="PNG")
    return buffer.getvalue()


def test_pages_are_resized_to_the_vision_budget_and_reencoded():
    pages = prepare_pages([_png(3000, 4000)], max_pages=4)
    assert len(pages) == 1 and min(pages[0].width, pages[0].height) == MAX_SHORT_SIDE
    assert pages[0].jpeg.startswith(b"\xff\xd8\xff")
    assert sniff(b"%PDF-1.7 ...") == "pdf" and sniff(b"hello") is None


def test_unsupported_and_excess_uploads_are_rejected():
    with pytest.raises(UploadRejected) as unsupported:
        prepare_pages([b"GIF89a....."], max_pages=4)
    assert unsupported.value.status_code == 415
    with pytest.raises(UploadRejected) as too_many:
        prepare_pages([_png(10, 10)] * 3, max_pages=2)
    assert too_many.value.code == "too_many_pages"
