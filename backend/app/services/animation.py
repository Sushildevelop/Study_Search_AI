from app.animation.generator import AnimationGenerationError,AnimationGenerator
from app.animation.renderer import AnimationRenderer
from app.animation.schemas import AnimationSpecification
class AnimationService:
    def __init__(self,generator:AnimationGenerator|None=None): self.generator=generator or AnimationGenerator()
    async def generate(self,**kwargs)->tuple[AnimationSpecification,dict]:
        spec=await self.generator.generate(**kwargs)
        return spec,AnimationRenderer.render_payload(spec)
