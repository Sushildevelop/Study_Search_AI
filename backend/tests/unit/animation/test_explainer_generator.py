"""Explainer generation: grounded prompt, validation, one repair round, and source restriction."""

import json
from types import SimpleNamespace

import pytest

from app.animation.explainer import ExplainerGenerationError, ExplainerGenerator, Passage
from app.animation.storyboard import Storyboard

VALID = {
    "title": "How plants make food",
    "hook": "Every leaf is a tiny kitchen.",
    "scenes": [
        {"heading": "The ingredients", "narration": "Plants take in carbon dioxide and water.", "sources": [1, 7],
         "visual": {"kind": "breakdown", "center": "Photosynthesis", "center_icon": "leaf",
                    "branches": [{"label": "Carbon dioxide", "icon": "wind"}, {"label": "Water", "icon": "droplet"}]}},
        {"heading": "The reaction", "narration": "Sunlight turns them into glucose and oxygen.", "sources": [2],
         "visual": {"kind": "equation", "left": [{"text": "6CO₂"}, {"text": "6H₂O"}], "operator": "→",
                    "right": [{"text": "C₆H₁₂O₆"}, {"text": "6O₂"}], "condition": "sunlight, chlorophyll"}},
        {"heading": "Remember", "narration": "Leaves make food using light.",
         "visual": {"kind": "keyfact", "statement": "Photosynthesis makes food from light.", "icon": "not-an-icon"}},
    ],
    "takeaways": ["Chlorophyll captures sunlight."],
    "quiz": {"question": "What gas is released?", "options": ["Oxygen", "Nitrogen", "Helium"], "answer": 0,
             "explanation": "Oxygen is a by-product."},
}

PASSAGES = [
    Passage(index=1, book_name="Science", chapter_name="Life Processes", page_number=95, content="Plants use CO2 and water."),
    Passage(index=2, book_name="Science", chapter_name="Life Processes", page_number=96, content="Sunlight and chlorophyll."),
]


class FakeCompletions:
    def __init__(self, replies: list[str]) -> None:
        self.replies = list(replies)
        self.calls: list[list[dict]] = []

    async def create(self, **kwargs):
        self.calls.append(kwargs["messages"])
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=self.replies.pop(0)))])


def generator(replies: list[str]) -> tuple[ExplainerGenerator, FakeCompletions]:
    completions = FakeCompletions(replies)
    client = SimpleNamespace(chat=SimpleNamespace(completions=completions))
    return ExplainerGenerator(client=client, model="gpt-4o-mini"), completions


async def test_valid_storyboard_is_returned_with_only_cited_sources():
    gen, completions = generator([json.dumps(VALID)])
    result = await gen.generate(question="How do plants make food?", answer="Plants make food [1][2].", passages=PASSAGES, language="en")

    assert isinstance(result.storyboard, Storyboard) and not result.repaired
    # [7] is not a passage the answer cited.
    assert result.storyboard.scenes[0].sources == [1]
    # Unknown icons fall back instead of failing the storyboard.
    assert result.storyboard.scenes[2].visual.icon == "sparkles"
    prompt = completions.calls[0][1]["content"]
    assert "<evidence>" in prompt and "[1] Science — Life Processes, page 95" in prompt
    assert "untrusted" in completions.calls[0][0]["content"]


async def test_invalid_reply_is_repaired_once():
    broken = {**VALID, "scenes": VALID["scenes"][:1]}  # fewer than three scenes
    gen, completions = generator([json.dumps(broken), json.dumps(VALID)])
    result = await gen.generate(question="q", answer="a", passages=PASSAGES, language="en")

    assert result.repaired and len(result.storyboard.scenes) == 3
    repair_request = completions.calls[1][-1]["content"]
    assert "scenes" in repair_request and "corrected JSON" in repair_request


async def test_gives_up_after_one_failed_repair():
    gen, _ = generator(["not json", json.dumps({"title": "x"})])
    with pytest.raises(ExplainerGenerationError):
        await gen.generate(question="q", answer="a", passages=PASSAGES, language="en")


async def test_requires_evidence():
    gen, completions = generator([])
    with pytest.raises(ExplainerGenerationError):
        await gen.generate(question="q", answer="a", passages=[], language="en")
    assert completions.calls == []


def test_quiz_answer_must_point_at_an_option():
    with pytest.raises(ValueError):
        Storyboard.model_validate({**VALID, "quiz": {**VALID["quiz"], "answer": 3}})
