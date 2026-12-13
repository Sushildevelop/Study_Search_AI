"""Storyboard contract for animated explanations in chat.

The model decides *what* to show (a sequence of scenes, each using one semantic visual such as a process, a
cycle or an equation) and writes the words. The web app owns *how* it looks: layout, motion and timing. This
split is deliberate: language models are good at structuring an explanation and poor at pixel coordinates, so
every storyboard renders cleanly and no model output ever becomes markup or code.

Every field is bounded so a scene always fits its template. Unknown icons fall back to a neutral one instead
of failing the whole storyboard.
"""

from typing import Annotated, Literal, Union

from pydantic import BaseModel, Field, field_validator, model_validator

STORYBOARD_VERSION = "storyboard-v1"

# Icons the web app can draw. Anything else becomes "sparkles".
ICONS = frozenset({
    "sun", "leaf", "droplet", "cloud", "flame", "zap", "atom", "flask", "dna", "heart", "brain", "eye", "globe",
    "mountain", "wind", "sprout", "tree", "bug", "fish", "bird", "moon", "star", "magnet", "battery", "lightbulb",
    "gear", "scale", "ruler", "calculator", "book", "landmark", "crown", "users", "factory", "coins", "map",
    "clock", "rocket", "microscope", "thermometer", "waves", "bone", "apple", "shield", "target", "sparkles",
})
DEFAULT_ICON = "sparkles"

Short = Annotated[str, Field(min_length=1, max_length=48)]
Detail = Annotated[str, Field(min_length=1, max_length=140)]


def _icon(value: object) -> str:
    text = str(value or "").strip().lower()
    return text if text in ICONS else DEFAULT_ICON


class _Item(BaseModel):
    label: Short
    detail: Detail | None = None
    icon: str = DEFAULT_ICON

    normalize_icon = field_validator("icon", mode="before")(_icon)


class StepsVisual(BaseModel):
    """An ordered process: each step leads to the next."""

    kind: Literal["steps"]
    items: list[_Item] = Field(min_length=2, max_length=6)


class CycleVisual(BaseModel):
    """A loop with no start or end (water cycle, life cycles, the carbon cycle)."""

    kind: Literal["cycle"]
    center: Short | None = None
    items: list[_Item] = Field(min_length=3, max_length=6)


class CompareSide(BaseModel):
    title: Short
    icon: str = DEFAULT_ICON
    points: list[Annotated[str, Field(min_length=1, max_length=100)]] = Field(min_length=1, max_length=4)

    normalize_icon = field_validator("icon", mode="before")(_icon)


class CompareVisual(BaseModel):
    """Two things side by side, point against point."""

    kind: Literal["compare"]
    left: CompareSide
    right: CompareSide
    verdict: Annotated[str, Field(max_length=140)] | None = None


class EquationTerm(BaseModel):
    text: Annotated[str, Field(min_length=1, max_length=28)]
    note: Annotated[str, Field(max_length=60)] | None = None


class EquationVisual(BaseModel):
    """A reaction or formula built up term by term, each term annotated."""

    kind: Literal["equation"]
    left: list[EquationTerm] = Field(min_length=1, max_length=4)
    operator: Literal["→", "=", "⇌"] = "→"
    right: list[EquationTerm] = Field(min_length=1, max_length=4)
    condition: Annotated[str, Field(max_length=48)] | None = None


class BreakdownVisual(BaseModel):
    """One idea and the parts it is made of, drawn as a radial map."""

    kind: Literal["breakdown"]
    center: Short
    center_icon: str = DEFAULT_ICON
    branches: list[_Item] = Field(min_length=2, max_length=6)

    normalize_icon = field_validator("center_icon", mode="before")(_icon)


class TimelineEvent(BaseModel):
    when: Annotated[str, Field(min_length=1, max_length=28)]
    label: Short
    detail: Detail | None = None


class TimelineVisual(BaseModel):
    kind: Literal["timeline"]
    events: list[TimelineEvent] = Field(min_length=2, max_length=6)


class Quantity(BaseModel):
    label: Annotated[str, Field(min_length=1, max_length=32)]
    value: float = Field(ge=0, le=1e15)
    # How the number is printed, e.g. "1.5 × 10⁸ km"; defaults to the value and unit.
    display: Annotated[str, Field(max_length=24)] | None = None


class QuantitiesVisual(BaseModel):
    """Numbers that are only meaningful next to each other."""

    kind: Literal["quantities"]
    unit: Annotated[str, Field(max_length=16)] | None = None
    bars: list[Quantity] = Field(min_length=2, max_length=6)


class KeyFactVisual(BaseModel):
    """One statement worth remembering, with a few supporting tags."""

    kind: Literal["keyfact"]
    statement: Annotated[str, Field(min_length=1, max_length=160)]
    icon: str = DEFAULT_ICON
    chips: list[Annotated[str, Field(min_length=1, max_length=40)]] = Field(default_factory=list, max_length=4)

    normalize_icon = field_validator("icon", mode="before")(_icon)


Visual = Annotated[
    Union[StepsVisual, CycleVisual, CompareVisual, EquationVisual, BreakdownVisual, TimelineVisual, QuantitiesVisual, KeyFactVisual],
    Field(discriminator="kind"),
]
VISUAL_KINDS = ("steps", "cycle", "compare", "equation", "breakdown", "timeline", "quantities", "keyfact")


class Scene(BaseModel):
    heading: Annotated[str, Field(min_length=1, max_length=80)]
    # Spoken and shown as captions while the visual plays.
    narration: Annotated[str, Field(min_length=1, max_length=360)]
    visual: Visual
    # Evidence passage numbers ([n] in the answer) this scene is based on.
    sources: list[int] = Field(default_factory=list, max_length=4)


class Quiz(BaseModel):
    question: Annotated[str, Field(min_length=1, max_length=220)]
    options: list[Annotated[str, Field(min_length=1, max_length=100)]] = Field(min_length=2, max_length=4)
    answer: int = Field(ge=0)
    explanation: Annotated[str, Field(min_length=1, max_length=260)]

    @model_validator(mode="after")
    def _answer_in_range(self) -> "Quiz":
        if self.answer >= len(self.options):
            raise ValueError("quiz answer must index one of the options")
        return self


class Storyboard(BaseModel):
    title: Annotated[str, Field(min_length=1, max_length=90)]
    # The opening line: why this is worth watching.
    hook: Annotated[str, Field(min_length=1, max_length=180)]
    scenes: list[Scene] = Field(min_length=3, max_length=7)
    takeaways: list[Annotated[str, Field(min_length=1, max_length=120)]] = Field(min_length=1, max_length=3)
    quiz: Quiz | None = None

    def restrict_sources(self, allowed: set[int]) -> "Storyboard":
        """Drops source numbers that do not refer to a passage the answer actually cited."""
        for scene in self.scenes:
            scene.sources = sorted({source for source in scene.sources if source in allowed})
        return self
