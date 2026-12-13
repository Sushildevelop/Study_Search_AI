"""Shapes the two model calls must return, and the report the app stores and renders.

The model schemas are deliberately forgiving: over-long text is clipped, extra list items are dropped and
malformed boxes become ``None``. A repair round costs a whole extra model call, so it is reserved for replies
that are not usable at all.
"""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator


def _clip(limit: int):
    def clip(value: Any) -> Any:
        if value is None:
            return value
        if not isinstance(value, str):
            value = str(value)
        value = value.strip()
        return value if len(value) <= limit else value[: limit - 1].rstrip() + "…"

    return BeforeValidator(clip)


def _first(limit: int):
    def first(value: Any) -> Any:
        return value[:limit] if isinstance(value, list) else value

    return BeforeValidator(first)


def _optional_text(value: Any) -> Any:
    if isinstance(value, str) and value.strip().lower() in {"", "null", "none", "n/a", "-"}:
        return None
    return value


def _box(value: Any) -> list[float] | None:
    """[x0, y0, x1, y1] on a 0–1000 scale of the page; anything unusable is dropped rather than rejected."""
    if not isinstance(value, (list, tuple)) or len(value) != 4:
        return None
    try:
        x0, y0, x1, y1 = (min(1000.0, max(0.0, float(part))) for part in value)
    except (TypeError, ValueError):
        return None
    x0, x1 = sorted((x0, x1))
    y0, y1 = sorted((y0, y1))
    if x1 - x0 < 4 or y1 - y0 < 4:
        return None
    return [round(x0, 1), round(y0, 1), round(x1, 1), round(y1, 1)]


Text = Annotated[str, _clip(600)]
Short = Annotated[str, _clip(120)]
OptionalText = Annotated[str | None, BeforeValidator(_optional_text), _clip(600)]
Box = Annotated[list[float] | None, BeforeValidator(_box)]
Page = Annotated[int, BeforeValidator(lambda value: value if isinstance(value, int) and value >= 1 else 1)]


class Lenient(BaseModel):
    model_config = ConfigDict(extra="ignore")


# ---- Call 1: reading the sheet ----

class ReadStep(Lenient):
    id: Short
    page: Page = 1
    text: Text
    # The line in calculator syntax ("2*(3+4) = 14"), exactly as written, mistakes included.
    math: Annotated[str | None, BeforeValidator(_optional_text), _clip(200)] = None
    # A chemical equation as written ("2H2 + O2 -> 2H2O").
    chem: Annotated[str | None, BeforeValidator(_optional_text), _clip(200)] = None
    box: Box = None


class ReadLabel(Lenient):
    text: Short
    points_to: Annotated[str, _clip(120)] = ""


class ReadDiagram(Lenient):
    id: Short
    page: Page = 1
    title: Short = "Diagram"
    elements: Annotated[list[Short], _first(20)] = Field(default_factory=list)
    labels: Annotated[list[ReadLabel], _first(20)] = Field(default_factory=list)
    notes: OptionalText = None
    box: Box = None


class ReadQuestion(Lenient):
    id: Short
    page: Page = 1
    number: Annotated[str | None, BeforeValidator(_optional_text), _clip(20)] = None
    question_text: Annotated[str | None, BeforeValidator(_optional_text), _clip(1000)] = None
    final_answer: OptionalText = None
    steps: Annotated[list[ReadStep], _first(40)] = Field(default_factory=list)
    diagrams: Annotated[list[ReadDiagram], _first(4)] = Field(default_factory=list)
    box: Box = None


class UnreadableRegion(Lenient):
    page: Page = 1
    box: Box = None


class SheetReading(Lenient):
    subject: Annotated[str, _clip(40)] = "other"
    class_level: int | None = None
    readable: bool = True
    questions: Annotated[list[ReadQuestion], _first(12)] = Field(default_factory=list)
    unreadable_regions: Annotated[list[UnreadableRegion], _first(10)] = Field(default_factory=list)

    @field_validator("class_level", mode="before")
    @classmethod
    def normalize_class(cls, value: Any) -> int | None:
        try:
            level = int(value)
        except (TypeError, ValueError):
            return None
        return level if 1 <= level <= 12 else None

    @field_validator("subject", mode="before")
    @classmethod
    def normalize_subject(cls, value: Any) -> str:
        return str(value or "other").strip().lower() or "other"


# ---- Call 2: solving and reviewing ----

Category = Literal[
    "concept", "calculation", "sign", "unit", "formula", "missing_step", "diagram", "label",
    "fact", "incomplete", "language", "presentation",
]
CATEGORIES: tuple[str, ...] = Category.__args__  # type: ignore[attr-defined]
Verdict = Literal["correct", "partially_correct", "incorrect", "unanswered"]


def _category(value: Any) -> Any:
    value = str(value or "").strip().lower().replace(" ", "_").replace("-", "_")
    return value if value in CATEGORIES else "concept"


def _verdict(value: Any) -> Any:
    value = str(value or "").strip().lower().replace(" ", "_").replace("-", "_")
    return value if value in Verdict.__args__ else "partially_correct"  # type: ignore[attr-defined]


def _marks(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if 0 <= number <= 100 else None


Marks = Annotated[float | None, BeforeValidator(_marks)]


def _confidence(value: Any) -> float:
    number = _marks(value)
    if number is None:
        return 0.7
    # Accept 0–1 or a percentage.
    return number if number <= 1 else number / 100


class ReviewQuestion(Lenient):
    id: Short
    topic: Short = ""
    reference_steps: Annotated[list[Annotated[str, _clip(300)]], _first(10)] = Field(default_factory=list)
    reference_answer: Annotated[str, _clip(300)] = ""
    verdict: Annotated[Verdict, BeforeValidator(_verdict)] = "partially_correct"
    marks_awarded: Marks = None
    marks_total: Marks = None
    strengths: Annotated[list[Annotated[str, _clip(200)]], _first(3)] = Field(default_factory=list)


class ReviewFinding(Lenient):
    question_id: Short
    step_id: Annotated[str | None, BeforeValidator(_optional_text), _clip(120)] = None
    diagram_id: Annotated[str | None, BeforeValidator(_optional_text), _clip(120)] = None
    category: Annotated[Category, BeforeValidator(_category)] = "concept"
    severity: Annotated[Literal["major", "minor"], BeforeValidator(lambda v: "minor" if str(v).lower() == "minor" else "major")] = "major"
    title: Annotated[str, _clip(90)]
    explanation: Annotated[str, _clip(500)] = ""
    correction: Annotated[str, _clip(400)] = ""
    hint: Annotated[str, _clip(240)] = ""
    confidence: Annotated[float, BeforeValidator(_confidence)] = 0.7
    source: int | None = None

    @field_validator("source", mode="before")
    @classmethod
    def normalize_source(cls, value: Any) -> int | None:
        try:
            return int(value)
        except (TypeError, ValueError):
            return None


class PracticeItem(Lenient):
    question: Annotated[str, _clip(300)]
    answer: Annotated[str, _clip(300)] = ""


class SheetReview(Lenient):
    questions: Annotated[list[ReviewQuestion], _first(12)] = Field(default_factory=list)
    findings: Annotated[list[ReviewFinding], _first(25)] = Field(default_factory=list)
    summary: Annotated[str, _clip(400)] = ""
    focus_tips: Annotated[list[Annotated[str, _clip(200)]], _first(3)] = Field(default_factory=list)
    practice: Annotated[list[PracticeItem], _first(3)] = Field(default_factory=list)


# ---- Stored report ----

class SourceRef(BaseModel):
    index: int
    book_name: str
    chapter_name: str | None = None
    page_number: int | None = None
    excerpt: str = ""


class Finding(BaseModel):
    id: str
    question_id: str
    step_id: str | None = None
    diagram_id: str | None = None
    page: int = 1
    box: list[float] | None = None
    category: str
    severity: Literal["major", "minor"]
    title: str
    explanation: str = ""
    correction: str = ""
    hint: str = ""
    confidence: float
    # Set when a deterministic check (not the model) proved the mistake.
    verified_by: Literal["calculation", "algebra", "chemistry"] | None = None
    first_error: bool = False
    source: SourceRef | None = None
    disputed: bool = False


class StudentStep(BaseModel):
    id: str
    page: int
    text: str
    box: list[float] | None = None
    ok: bool | None = None


class QuestionResult(BaseModel):
    id: str
    number: str | None = None
    page: int = 1
    box: list[float] | None = None
    question_text: str | None = None
    topic: str = ""
    verdict: str
    marks_awarded: float | None = None
    marks_total: float | None = None
    steps: list[StudentStep] = Field(default_factory=list)
    diagrams: list[dict] = Field(default_factory=list)
    final_answer: str | None = None
    reference_steps: list[str] = Field(default_factory=list)
    reference_answer: str = ""
    strengths: list[str] = Field(default_factory=list)


class CheckStats(BaseModel):
    # Lines a deterministic checker could evaluate, mistakes it proved, and model claims it overruled.
    lines_checked: int = 0
    verified: int = 0
    overruled: int = 0


class Report(BaseModel):
    subject: str
    class_level: int | None = None
    score: int | None = None
    summary: str = ""
    focus_tips: list[str] = Field(default_factory=list)
    practice: list[PracticeItem] = Field(default_factory=list)
    questions: list[QuestionResult] = Field(default_factory=list)
    findings: list[Finding] = Field(default_factory=list)
    sources: list[SourceRef] = Field(default_factory=list)
    unreadable: list[UnreadableRegion] = Field(default_factory=list)
    counts: dict[str, int] = Field(default_factory=dict)
    stats: CheckStats = Field(default_factory=CheckStats)
