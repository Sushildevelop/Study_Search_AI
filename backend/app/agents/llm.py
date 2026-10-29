"""Small structured LLM calls used by the orchestrator: question analysis and evidence grading.

Both use JSON mode and tolerant parsing. A malformed or failed response degrades to a safe default instead
of failing the student's request.
"""

from dataclasses import dataclass
import json
import logging
import re

from openai import AsyncOpenAI

from app.agents.prompts import ANALYZE_PROMPT, EVIDENCE_GRADE_PROMPT
from app.core.config import settings
from app.core.language import normalize_language
from app.core.openai import chat_params, get_openai_client
from app.core.retry import with_retries

logger = logging.getLogger(__name__)

_JSON_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.I)
_DEVANAGARI = re.compile(r"[\u0900-\u097F]")
# Frequent Hindi function words written in Latin script; two or more suggest Hinglish.
_HINGLISH_WORDS = {"kya", "hai", "hain", "kaise", "kyun", "kyon", "mein", "ka", "ki", "ke", "ko", "nahi", "aur", "batao", "samjhao"}
_MAX_TOKENS = 400
_HISTORY_CHARS = 600


@dataclass(slots=True)
class QuestionAnalysis:
    language: str
    intent: str
    standalone_question: str
    search_query: str
    from_model: bool = True


@dataclass(slots=True)
class EvidenceGrade:
    sufficient: bool
    score: float


def detect_language(text: str) -> str:
    """Offline fallback when the model is unavailable."""
    letters = [char for char in text if char.isalpha()]
    if letters and sum(1 for char in letters if _DEVANAGARI.match(char)) / len(letters) > 0.3:
        return "hi"
    words = set(re.findall(r"[a-z]+", text.lower()))
    return "hinglish" if len(words & _HINGLISH_WORDS) >= 2 else "en"


def parse_json_object(raw: str | None) -> dict:
    """Parse a model's JSON reply, tolerating code fences. Returns {} for anything that is not an object."""
    if not raw:
        return {}
    try:
        value = json.loads(_JSON_FENCE.sub("", raw.strip()))
    except (json.JSONDecodeError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}


class AgentLLM:
    def __init__(self, client: AsyncOpenAI | None = None):
        self.client = client or get_openai_client()
        self.prompt_tokens = 0
        self.completion_tokens = 0

    async def _json_call(self, system: str, user: str) -> dict:
        response = await with_retries(
            lambda: self.client.chat.completions.create(
                **chat_params(settings.openai_chat_model, temperature=0, max_tokens=_MAX_TOKENS),
                response_format={"type": "json_object"},
                messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
            ),
            what="Structured LLM call",
        )
        if response.usage:
            self.prompt_tokens += response.usage.prompt_tokens
            self.completion_tokens += response.usage.completion_tokens
        return parse_json_object(response.choices[0].message.content)

    async def analyze(self, question: str, history: list[dict[str, str]] | None = None) -> QuestionAnalysis:
        fallback = QuestionAnalysis(detect_language(question), "other", question, question, from_model=False)
        transcript = "\n".join(f"{turn['role']}: {turn['content'][:_HISTORY_CHARS]}" for turn in history or [])
        try:
            data = await self._json_call(ANALYZE_PROMPT, f"Conversation:\n{transcript or '(none)'}\n\nLatest message:\n{question}")
        except Exception:
            logger.warning("Question analysis failed; using the question as typed", exc_info=True)
            return fallback
        if not data:
            return fallback
        language = normalize_language(str(data.get("language") or ""), default=normalize_language(fallback.language)).value
        standalone = str(data.get("standalone_question") or "").strip() or question
        search_query = str(data.get("search_query") or "").strip() or standalone
        return QuestionAnalysis(language, str(data.get("intent") or "other"), standalone, search_query)

    async def grade_evidence(self, question: str, evidence: str) -> EvidenceGrade:
        try:
            data = await self._json_call(EVIDENCE_GRADE_PROMPT, f"Question:\n{question}\n\nEvidence:\n{evidence}")
        except Exception:
            # Unknown, not "insufficient": generation still runs and can abstain itself, but the answer will
            # not be marked as verified.
            logger.warning("Evidence grading failed", exc_info=True)
            return EvidenceGrade(False, 0.0)
        try:
            score = min(max(float(data.get("score", 0.0)), 0.0), 1.0)
        except (TypeError, ValueError):
            score = 0.0
        return EvidenceGrade(bool(data.get("sufficient", False)), score)
