"""Merges the model's review with the deterministic checks into the stored report.

* A mistake a checker proved is marked ``verified_by`` (shown as "Verified by calculation").
* A model claim of a calculation/balancing error on a line a checker proved correct is dropped (overruled).
* A wrong line the model missed is added from the checker.
* Each finding is pinned to the step (or diagram) box, and the first major mistake per question is marked.
"""

from collections import Counter

from app.mistakes.checkers import LineCheck
from app.mistakes.detector import Evidence
from app.mistakes.schemas import (
    CheckStats, Finding, QuestionResult, Report, ReviewFinding, SheetReading, SheetReview, SourceRef, StudentStep,
)

# Model categories a checker can confirm or overrule, per check kind.
_CHECKABLE = {"calculation": {"calculation", "sign"}, "algebra": {"calculation", "sign", "concept"}, "chemistry": {"calculation", "formula", "concept"}}
_CHECK_CATEGORY = {"calculation": "calculation", "algebra": "calculation", "chemistry": "formula"}
_CHECK_TITLE = {"calculation": "Calculation slip", "algebra": "This step changes the answer", "chemistry": "Equation not balanced"}
_VERDICT_SCORE = {"correct": 1.0, "partially_correct": 0.5, "incorrect": 0.0, "unanswered": 0.0}
# Findings below this confidence are shown as "worth a second look", and never as the first error.
UNSURE_BELOW = 0.6


def _contradicted(finding: ReviewFinding, check: LineCheck) -> bool:
    """The model claims an error that a checker proved absent."""
    if not check.ok:
        return False
    if check.kind == "chemistry":
        return "balanc" in f"{finding.title} {finding.explanation}".lower()
    return finding.category in {"calculation", "sign"}


def _score(questions: list[QuestionResult]) -> int | None:
    if not questions:
        return None
    if all(q.marks_total for q in questions) and all(q.marks_awarded is not None for q in questions):
        total = sum(q.marks_total or 0 for q in questions)
        return round(100 * sum(min(q.marks_awarded or 0, q.marks_total or 0) for q in questions) / total) if total else None
    return round(100 * sum(_VERDICT_SCORE.get(q.verdict, 0.5) for q in questions) / len(questions))


def build_report(reading: SheetReading, review: SheetReview, checks: list[LineCheck], evidence: list[Evidence]) -> Report:
    reviews = {item.id: item for item in review.questions}
    step_index: dict[str, tuple[str, int]] = {}
    positions: dict[str, tuple[int, list[float] | None]] = {}
    for question in reading.questions:
        positions[question.id] = (question.page, question.box)
        for order, step in enumerate(question.steps):
            step_index[step.id] = (question.id, order)
            positions[step.id] = (step.page, step.box)
        for order, diagram in enumerate(question.diagrams):
            step_index[diagram.id] = (question.id, 1000 + order)
            positions[diagram.id] = (diagram.page, diagram.box)

    checks_by_step = {}
    for check in checks:
        # A wrong result wins over a right one on the same line (e.g. arithmetic fine, balancing wrong).
        if check.step_id not in checks_by_step or not check.ok:
            checks_by_step[check.step_id] = check

    sources = {item.index: SourceRef(index=item.index, book_name=item.book_name, chapter_name=item.chapter_name,
                                     page_number=item.page_number, excerpt=item.content[:280]) for item in evidence}
    stats = CheckStats(lines_checked=len(checks_by_step))

    kept: list[tuple[ReviewFinding, str | None]] = []
    confirmed: set[str] = set()
    for finding in review.findings:
        if finding.question_id not in positions:
            # Attach to the step's question when the model got the question id wrong.
            owner = step_index.get(finding.step_id or finding.diagram_id or "")
            if owner is None:
                continue
            finding.question_id = owner[0]
        if finding.step_id and finding.step_id not in step_index:
            finding.step_id = None
        if finding.diagram_id and finding.diagram_id not in step_index:
            finding.diagram_id = None
        check = checks_by_step.get(finding.step_id or "")
        verified = None
        if check and _contradicted(finding, check):
            stats.overruled += 1
            continue
        if check and not check.ok and finding.category in _CHECKABLE[check.kind]:
            verified = check.kind
            confirmed.add(check.step_id)
        kept.append((finding, verified))

    for step_id, check in checks_by_step.items():
        if check.ok or step_id in confirmed or step_id not in step_index:
            continue
        kept.append((ReviewFinding(
            question_id=step_index[step_id][0], step_id=step_id, category=_CHECK_CATEGORY[check.kind], severity="major",
            title=_CHECK_TITLE[check.kind], explanation=check.detail, correction="", hint="Redo this line carefully and compare.",
            confidence=0.99,
        ), check.kind))

    def order(item: tuple[ReviewFinding, str | None]) -> tuple[int, int]:
        finding = item[0]
        question_order = next((i for i, q in enumerate(reading.questions) if q.id == finding.question_id), 99)
        return question_order, step_index.get(finding.step_id or finding.diagram_id or "", ("", 500))[1]

    findings: list[Finding] = []
    first_marked: set[str] = set()
    for number, (finding, verified) in enumerate(sorted(kept, key=order), start=1):
        anchor = finding.step_id or finding.diagram_id or finding.question_id
        page, box = positions.get(anchor, positions.get(finding.question_id, (1, None)))
        confidence = 0.99 if verified else finding.confidence
        first = finding.severity == "major" and confidence >= UNSURE_BELOW and finding.question_id not in first_marked
        if first:
            first_marked.add(finding.question_id)
        findings.append(Finding(
            id=f"f{number}", question_id=finding.question_id, step_id=finding.step_id, diagram_id=finding.diagram_id,
            page=page, box=box, category=finding.category, severity=finding.severity, title=finding.title,
            explanation=finding.explanation, correction=finding.correction, hint=finding.hint,
            confidence=round(confidence, 2), verified_by=verified, first_error=first,
            source=sources.get(finding.source) if finding.source is not None else None,
        ))
    stats.verified = sum(1 for finding in findings if finding.verified_by)

    flagged = {finding.step_id for finding in findings if finding.step_id}
    questions = []
    for question in reading.questions:
        result = reviews.get(question.id)
        questions.append(QuestionResult(
            id=question.id, number=question.number, page=question.page, box=question.box,
            question_text=question.question_text, topic=result.topic if result else "",
            verdict=result.verdict if result else ("unanswered" if not question.steps and not question.final_answer else "partially_correct"),
            marks_awarded=result.marks_awarded if result else None, marks_total=result.marks_total if result else None,
            steps=[StudentStep(
                id=step.id, page=step.page, text=step.text, box=step.box,
                ok=False if step.id in flagged else (True if checks_by_step.get(step.id) and checks_by_step[step.id].ok else None),
            ) for step in question.steps],
            diagrams=[{"id": d.id, "page": d.page, "title": d.title, "box": d.box} for d in question.diagrams],
            final_answer=question.final_answer,
            reference_steps=result.reference_steps if result else [],
            reference_answer=result.reference_answer if result else "",
            strengths=result.strengths if result else [],
        ))

    used_sources = sorted({finding.source.index for finding in findings if finding.source})
    return Report(
        subject=reading.subject, class_level=reading.class_level, score=_score(questions), summary=review.summary,
        focus_tips=review.focus_tips, practice=review.practice, questions=questions, findings=findings,
        sources=[sources[index] for index in used_sources], unreadable=reading.unreadable_regions,
        counts=dict(Counter(finding.category for finding in findings)), stats=stats,
    )
