from openai import AsyncOpenAI
from app.core.openai import get_openai_client

from app.core.config import settings
from app.rag.prompts import TUTOR_SYSTEM_PROMPT
from app.rag.schemas import RetrievalContext
from app.core.language import normalize_language


class GroundedAnswerGenerator:
    def __init__(self, client: AsyncOpenAI | None = None) -> None:
        self.client = client or get_openai_client()

    async def generate(self, question: str, context: RetrievalContext, language: str = "en") -> str:
        if not context.evidence_found:
            return "I could not find sufficient information for this question in the available NCERT content."

        response = await self.client.chat.completions.create(
            model=settings.openai_chat_model,
            temperature=0.2,
            messages=[
                {
                    "role": "system",
                    "content": TUTOR_SYSTEM_PROMPT.format(language=normalize_language(language).value, context=context.context_text),
                },
                {"role": "user", "content": question},
            ],
        )
        return response.choices[0].message.content or "I could not generate an answer from the available NCERT evidence."
