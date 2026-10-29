"""Grounded answer generation with citation validation."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
import re

from openai import AsyncOpenAI

from app.core.config import settings
from app.core.language import normalize_language
from app.core.openai import chat_params, get_openai_client
from app.core.retry import with_retries
from app.rag.prompts import (
    ANSWER_USER_TEMPLATE,
    INSUFFICIENT_MARKER,
    LANGUAGE_NAMES,
    RESOLVED_QUESTION_LINE,
    TUTOR_SYSTEM_PROMPT,
)
from app.rag.schemas import RetrievalContext

ABSTENTION_MESSAGES = {
    "en": "I could not find sufficient information for this question in the available NCERT content. "
    "Try rephrasing it, or pick the class, subject or book it comes from.",
    "hi": "उपलब्ध NCERT सामग्री में इस प्रश्न के लिए पर्याप्त जानकारी नहीं मिली। "
    "कृपया प्रश्न को दूसरे शब्दों में पूछें, या उसकी कक्षा, विषय या पुस्तक चुनें।",
    "hinglish": "Available NCERT content mein is sawaal ke liye kaafi jaankari nahi mili. "
    "Sawaal ko doosre shabdon mein poochiye, ya uski class, subject ya book chuniye.",
}

# Prior turns sent to the model, each capped so one long answer cannot crowd out the evidence.
_HISTORY_MESSAGE_CHARS = 1500
_CITATION_MARKER = re.compile(r"\[(\d+(?:\s*,\s*\d+)*)\]")


def abstention(language: str) -> str:
    return ABSTENTION_MESSAGES.get(normalize_language(language).value, ABSTENTION_MESSAGES["en"])


def validate_citations(text: str, passage_count: int) -> tuple[str, list[int]]:
    """Drop citation numbers that do not refer to a supplied passage; return the cleaned text and the valid
    numbers in order of first use. A model citing [7] when only 5 passages exist is caught here."""
    cited: list[int] = []

    def replace(match: re.Match) -> str:
        valid = [int(n) for n in match.group(1).split(",") if 1 <= int(n) <= passage_count]
        for number in valid:
            if number not in cited:
                cited.append(number)
        return "".join(f"[{n}]" for n in valid)

    cleaned = _CITATION_MARKER.sub(replace, text)
    return re.sub(r"[ \t]+([.,;:!?।])", r"\1", cleaned).strip(), cited


@dataclass(slots=True)
class GeneratedAnswer:
    text: str
    cited: list[int] = field(default_factory=list)
    insufficient: bool = False
    prompt_tokens: int = 0
    completion_tokens: int = 0


TokenCallback = Callable[[str], Awaitable[None]]


class GroundedAnswerGenerator:
    def __init__(self, client: AsyncOpenAI | None = None) -> None:
        self.client = client or get_openai_client()

    async def _stream(self, params: dict, messages: list[dict], on_token: TokenCallback) -> tuple[str, int, int]:
        stream = await with_retries(
            lambda: self.client.chat.completions.create(
                **params, messages=messages, stream=True, stream_options={"include_usage": True}
            ),
            what="Answer generation",
        )
        parts: list[str] = []
        pending = ""
        # Hold the opening characters back until it is clear the model is not emitting the abstention marker,
        # so the student never sees "INSUFFICIENT_EVIDENCE" flash on screen.
        released = False
        prompt_tokens = completion_tokens = 0
        async for chunk in stream:
            if chunk.usage:
                prompt_tokens, completion_tokens = chunk.usage.prompt_tokens, chunk.usage.completion_tokens
            delta = chunk.choices[0].delta.content if chunk.choices else None
            if not delta:
                continue
            parts.append(delta)
            if released:
                await on_token(delta)
                continue
            pending += delta
            stripped = pending.lstrip()
            if stripped.startswith(INSUFFICIENT_MARKER):
                continue
            if len(stripped) >= len(INSUFFICIENT_MARKER) or not INSUFFICIENT_MARKER.startswith(stripped):
                released = True
                await on_token(pending)
        return "".join(parts).strip(), prompt_tokens, completion_tokens

    async def generate(
        self,
        question: str,
        context: RetrievalContext,
        language: str = "en",
        *,
        history: list[dict[str, str]] | None = None,
        standalone_question: str | None = None,
        on_token: TokenCallback | None = None,
    ) -> GeneratedAnswer:
        """With ``on_token`` the answer is streamed: raw text pieces are passed on as they arrive. The returned
        ``GeneratedAnswer.text`` is still the validated final text, which replaces the streamed draft."""
        language = normalize_language(language).value
        if language == "auto":
            language = "en"
        if not context.evidence_found:
            return GeneratedAnswer(text=abstention(language), insufficient=True)

        resolved = ""
        if standalone_question and standalone_question.strip().lower() != question.strip().lower():
            resolved = RESOLVED_QUESTION_LINE.format(standalone=standalone_question)
        messages = [
            {"role": "system", "content": TUTOR_SYSTEM_PROMPT.format(marker=INSUFFICIENT_MARKER, language=LANGUAGE_NAMES[language])},
            *({"role": turn["role"], "content": turn["content"][:_HISTORY_MESSAGE_CHARS]} for turn in history or []),
            {"role": "user", "content": ANSWER_USER_TEMPLATE.format(evidence=context.context_text, question=question, resolved=resolved)},
        ]
        params = chat_params(settings.openai_chat_model, temperature=0.2, max_tokens=settings.rag_answer_max_tokens)
        if on_token is None:
            response = await with_retries(
                lambda: self.client.chat.completions.create(**params, messages=messages), what="Answer generation"
            )
            usage = response.usage
            raw = (response.choices[0].message.content or "").strip()
            prompt_tokens = usage.prompt_tokens if usage else 0
            completion_tokens = usage.completion_tokens if usage else 0
        else:
            raw, prompt_tokens, completion_tokens = await self._stream(params, messages, on_token)
        if not raw or raw.startswith(INSUFFICIENT_MARKER):
            return GeneratedAnswer(abstention(language), [], True, prompt_tokens, completion_tokens)
        text, cited = validate_citations(raw.replace(INSUFFICIENT_MARKER, "").strip(), len(context.citations))
        return GeneratedAnswer(text, cited, False, prompt_tokens, completion_tokens)
