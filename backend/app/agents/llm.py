import json

from openai import AsyncOpenAI
from app.core.openai import get_openai_client

from app.core.config import settings
from app.agents.prompts import EVIDENCE_GRADE_PROMPT, LANGUAGE_INTENT_PROMPT, QUERY_REWRITE_PROMPT


class AgentLLM:
    def __init__(self, client: AsyncOpenAI | None = None):
        self.client = client or get_openai_client()

    async def classify(self, question: str) -> dict:
        response = await self.client.chat.completions.create(
            model=settings.openai_chat_model,
            temperature=0,
            messages=[
                {"role": "system", "content": LANGUAGE_INTENT_PROMPT},
                {"role": "user", "content": question},
            ],
        )
        return json.loads(response.choices[0].message.content or "{}")

    async def rewrite(self, question: str) -> str:
        response = await self.client.chat.completions.create(
            model=settings.openai_chat_model,
            temperature=0,
            messages=[
                {"role": "system", "content": QUERY_REWRITE_PROMPT},
                {"role": "user", "content": question},
            ],
        )
        return (response.choices[0].message.content or question).strip()

    async def grade_evidence(self, question: str, context: str) -> dict:
        response = await self.client.chat.completions.create(
            model=settings.openai_chat_model,
            temperature=0,
            messages=[
                {"role": "system", "content": EVIDENCE_GRADE_PROMPT},
                {"role": "user", "content": f"Question:\n{question}\n\nEvidence:\n{context}"},
            ],
        )
        return json.loads(response.choices[0].message.content or "{}")
