from app.animation.renderer import AnimationRenderer
from app.animation.schemas import AnimationSpecification
class AnimationSpecificationService:
    def validate(self,specification:AnimationSpecification)->AnimationSpecification: return specification
    def renderer_payload(self,specification:AnimationSpecification)->dict: return AnimationRenderer.render_payload(self.validate(specification))
