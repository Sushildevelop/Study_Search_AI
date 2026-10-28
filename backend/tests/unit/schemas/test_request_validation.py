import pytest
from pydantic import ValidationError

from app.animation.schemas import AnimationElement, AnimationScene, AnimationSpecification, AnimationType, ScenePrimitive
from app.schemas.chat import ChatMessageRequest, ChatSessionCreate, ChatSessionUpdate
from app.schemas.ncert import NCERTBookCreate, NCERTBookUpdate

BOOK = {"name": "Science", "code": "sci-10", "class_level": 10, "subject": "Science", "version": "2024"}


def test_patch_rejects_explicit_null_for_required_fields():
    with pytest.raises(ValidationError, match="title cannot be null"):
        ChatSessionUpdate.model_validate({"title": None})
    with pytest.raises(ValidationError, match="name cannot be null"):
        NCERTBookUpdate.model_validate({"name": None})


def test_patch_allows_omitted_fields_and_clearable_nulls():
    assert ChatSessionUpdate.model_validate({}).model_dump(exclude_unset=True) == {}
    update = NCERTBookUpdate.model_validate({"description": None, "edition": None})
    assert update.model_dump(exclude_unset=True) == {"description": None, "edition": None}


@pytest.mark.parametrize("given,stored", [("en", "en"), ("English", "en"), (" HINDI ", "hi"), ("hi", "hi")])
def test_book_language_is_normalised_to_retrieval_codes(given, stored):
    assert NCERTBookCreate(**BOOK, language=given).language == stored


@pytest.mark.parametrize("language", ["auto", "hinglish", "marathi", "fr"])
def test_book_language_rejects_values_retrieval_cannot_match(language):
    with pytest.raises(ValidationError):
        NCERTBookCreate(**BOOK, language=language)


def test_book_text_is_trimmed_and_status_is_an_enum():
    assert NCERTBookCreate(**{**BOOK, "name": "  Science  "}, language="en").name == "Science"
    with pytest.raises(ValidationError):
        NCERTBookUpdate(status="deleted")


def test_chat_rejects_blank_messages_and_malformed_ids():
    with pytest.raises(ValidationError):
        ChatMessageRequest(content="   ")
    assert ChatMessageRequest(content="  Why is the sky blue?  ").content == "Why is the sky blue?"
    with pytest.raises(ValidationError):
        ChatSessionCreate(book_id="not-an-object-id")


def _spec(*elements: AnimationElement) -> AnimationSpecification:
    return AnimationSpecification(
        animation_type=AnimationType.FLOW, title="Flow", learning_objective="Show flow.", language="en",
        scenes=[AnimationScene(id="s1", title="S1", elements=list(elements))],
    )


def test_animation_targets_must_exist():
    box = AnimationElement(id="box", primitive=ScenePrimitive.RECTANGLE, x=0, y=0)
    assert _spec(box, AnimationElement(id="arrow", primitive=ScenePrimitive.ARROW, x=0, y=0, target_ids=["box"]))
    with pytest.raises(ValidationError, match="unknown elements: ghost"):
        _spec(box, AnimationElement(id="arrow", primitive=ScenePrimitive.ARROW, x=0, y=0, target_ids=["ghost"]))
    with pytest.raises(ValidationError, match="cannot target itself"):
        _spec(AnimationElement(id="loop", primitive=ScenePrimitive.ARROW, x=0, y=0, target_ids=["loop"]))
