import pytest
from pydantic import ValidationError
from app.animation.renderer import AnimationRenderer
from app.animation.schemas import AnimationElement,AnimationScene,AnimationSpecification,AnimationType,ScenePrimitive
def make_spec():
    return AnimationSpecification(animation_type=AnimationType.DIAGRAM,title="Photosynthesis",learning_objective="Explain photosynthesis.",language="en",duration_seconds=8,scenes=[AnimationScene(id="scene-1",title="Overview",duration=4,elements=[AnimationElement(id="plant",primitive=ScenePrimitive.RECTANGLE,x=100,y=100,text="Plant")])])
def test_animation_spec_validates_and_renders():
    payload=AnimationRenderer.render_payload(make_spec()); assert payload["renderer"]=="scene-v1"; assert payload["scenes"][0]["elements"][0]["id"]=="plant"
def test_animation_rejects_duplicate_element_ids():
    with pytest.raises(ValidationError):
        AnimationSpecification(animation_type=AnimationType.FLOW,title="Duplicate",learning_objective="Show flow.",scenes=[AnimationScene(id="s",title="S",elements=[AnimationElement(id="x",primitive=ScenePrimitive.TEXT,x=0,y=0),AnimationElement(id="x",primitive=ScenePrimitive.TEXT,x=10,y=10)])])
