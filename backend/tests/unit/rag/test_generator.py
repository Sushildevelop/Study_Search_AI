import pytest
from types import SimpleNamespace

from app.rag.generator import GroundedAnswerGenerator


@pytest.mark.asyncio
async def test_generator_refuses_without_evidence():
    client = SimpleNamespace()
    context = SimpleNamespace(evidence_found=False)
    answer = await GroundedAnswerGenerator(client=client).generate("question", context)
    assert "could not find sufficient information" in answer.lower()
