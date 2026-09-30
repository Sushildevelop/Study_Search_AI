from app.animation.schemas import AnimationSpecification
class AnimationRenderer:
    """Renderer-neutral, executable-data-only scene contract."""
    @staticmethod
    def render_payload(specification:AnimationSpecification)->dict:
        return {"renderer":"scene-v1","canvas":{"width":specification.canvas_width,"height":specification.canvas_height,"background":specification.background},"duration_seconds":specification.duration_seconds,"language":specification.language,"learning_objective":specification.learning_objective,"scenes":[s.model_dump(mode="json") for s in specification.scenes]}
