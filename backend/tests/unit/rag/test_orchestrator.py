import pytest
from types import SimpleNamespace

from app.agents.orchestrator import AgenticRAGOrchestrator


class FakeLLM:
    async def classify(self, question):
        return {"language": "hi", "intent": "question", "normalized_question": question}

    async def rewrite(self, question):
        return question + " rewritten"

    async def grade_evidence(self, query, context):
        return {"score": 0.9, "sufficient": True}


class FakeRAG:
    def __init__(self, grounded=True):
        self.grounded = grounded
        self.calls = []

    async def answer(self, query, **kwargs):
        self.calls.append(kwargs)
        citation = SimpleNamespace(content="NCERT evidence")
        return SimpleNamespace(grounded=self.grounded, citations=[citation], answer="grounded answer")


@pytest.mark.asyncio
async def test_orchestrator_verifies_grounding_and_language():
    rag = FakeRAG()
    result = await AgenticRAGOrchestrator(llm=FakeLLM(), rag=rag).run("प्रश्न", language="auto")
    assert result.language == "hi"
    assert result.stop_reason == "grounding_verified"
    assert result.evidence_score == 0.9
    assert rag.calls[0]["language"] == "hi"


@pytest.mark.asyncio
async def test_orchestrator_does_not_claim_grounding_without_evidence():
    rag = FakeRAG(grounded=False)
    result = await AgenticRAGOrchestrator(llm=FakeLLM(), rag=rag, max_iterations=2).run("question", language="en")
    assert result.stop_reason == "insufficient_evidence"
    assert result.evidence_score == 0.0
    assert len(rag.calls) == 2
