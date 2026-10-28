"""Renderer-neutral animation contract. Specifications come from a model, so every field is bounded and
cross-references are checked: the renderer only ever receives data it can draw."""

from enum import Enum

from pydantic import BaseModel, Field, model_validator

ELEMENT_ID_PATTERN = r"^[a-zA-Z0-9_-]+$"


class AnimationType(str, Enum):
    FLOW = "flow"
    TIMELINE = "timeline"
    DIAGRAM = "diagram"
    GRAPH = "graph"
    PROCESS = "process"
    COMPARISON = "comparison"
    LABELLED_OBJECT = "labelled_object"


class ScenePrimitive(str, Enum):
    TEXT = "text"
    CIRCLE = "circle"
    RECTANGLE = "rectangle"
    ARROW = "arrow"
    LINE = "line"
    LABEL = "label"
    GROUP = "group"


class AnimationElement(BaseModel):
    id: str = Field(min_length=1, max_length=80, pattern=ELEMENT_ID_PATTERN)
    primitive: ScenePrimitive
    x: float = Field(ge=-5000, le=5000)
    y: float = Field(ge=-5000, le=5000)
    width: float = Field(default=120, ge=1, le=5000)
    height: float = Field(default=80, ge=1, le=5000)
    text: str | None = Field(default=None, max_length=500)
    # Elements this one points at or groups (arrows, lines, labels, groups).
    target_ids: list[str] = Field(default_factory=list, max_length=20)
    visible_at: float = Field(default=0, ge=0, le=300)
    duration: float = Field(default=0.6, ge=0.05, le=30)


class AnimationScene(BaseModel):
    id: str = Field(min_length=1, max_length=80, pattern=ELEMENT_ID_PATTERN)
    title: str = Field(min_length=1, max_length=120)
    start_time: float = Field(default=0, ge=0, le=300)
    duration: float = Field(default=4, ge=0.1, le=60)
    elements: list[AnimationElement] = Field(min_length=1, max_length=100)


class AnimationSpecification(BaseModel):
    version: str = "1.0"
    animation_type: AnimationType
    title: str = Field(min_length=1, max_length=160)
    learning_objective: str = Field(min_length=1, max_length=500)
    narration: str | None = Field(default=None, max_length=2000)
    language: str = Field(min_length=2, max_length=20)
    canvas_width: int = Field(default=1280, ge=320, le=3840)
    canvas_height: int = Field(default=720, ge=240, le=2160)
    duration_seconds: float = Field(default=8, ge=1, le=300)
    background: str = Field(default="#ffffff", pattern=r"^#[0-9a-fA-F]{6}$")
    scenes: list[AnimationScene] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def validate_timeline(self) -> "AnimationSpecification":
        if max((scene.start_time + scene.duration for scene in self.scenes), default=0) > self.duration_seconds:
            raise ValueError("scene timeline exceeds animation duration")
        scene_ids = [scene.id for scene in self.scenes]
        if len(scene_ids) != len(set(scene_ids)):
            raise ValueError("scene ids must be unique")
        element_ids = [element.id for scene in self.scenes for element in scene.elements]
        if len(element_ids) != len(set(element_ids)):
            raise ValueError("animation element ids must be globally unique")
        known = set(element_ids)
        for scene in self.scenes:
            for element in scene.elements:
                missing = [target for target in element.target_ids if target not in known]
                if missing:
                    raise ValueError(f"element {element.id} targets unknown elements: {', '.join(missing)}")
                if element.id in element.target_ids:
                    raise ValueError(f"element {element.id} cannot target itself")
        return self
