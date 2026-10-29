from types import SimpleNamespace

import pytest

from app.agents.llm import AgentLLM, detect_language, parse_json_object


@pytest.mark.parametrize(
    "raw,expected",
    [
        ('{"sufficient": true, "score": 0.8}', {"sufficient": True, "score": 0.8}),
        ('```json\n{"a": 1}\n```', {"a": 1}),
        ("not json", {}),
        ("[1, 2]", {}),
        (None, {}),
    ],
)
def test_parse_json_object_is_tolerant(raw, expected):
    assert parse_json_object(raw) == expected


@pytest.mark.parametrize(
    "text,language",
    [("प्रकाश संश्लेषण क्या है?", "hi"), ("photosynthesis kya hai aur kaise hota hai", "hinglish"), ("What is photosynthesis?", "en")],
)
def test_offline_language_detection(text, language):
    assert detect_language(text) == language


class Completions:
    def __init__(self, reply=None, error=None):
        self.reply, self.error, self.calls = reply, error, []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=self.reply))], usage=SimpleNamespace(prompt_tokens=10, completion_tokens=5))


def _llm(**kwargs) -> AgentLLM:
    return AgentLLM(client=SimpleNamespace(chat=SimpleNamespace(completions=Completions(**kwargs))))


async def test_analyze_uses_json_mode_and_reads_fields():
    llm = _llm(reply='{"language": "hi", "intent": "explain", "standalone_question": "Q?", "search_query": "q terms"}')
    analysis = await llm.analyze("Q", [{"role": "user", "content": "before"}])
    assert (analysis.language, analysis.standalone_question, analysis.search_query) == ("hi", "Q?", "q terms")
    assert llm.client.chat.completions.calls[0]["response_format"] == {"type": "json_object"}
    assert llm.prompt_tokens == 10


async def test_analyze_falls_back_instead_of_failing_the_request():
    analysis = await _llm(error=RuntimeError("provider down")).analyze("प्रकाश क्या है?")
    assert not analysis.from_model
    assert analysis.language == "hi" and analysis.search_query == "प्रकाश क्या है?"
    garbled = await _llm(reply="I think it is Hindi").analyze("What is light?")
    assert not garbled.from_model and garbled.standalone_question == "What is light?"


async def test_grade_is_clamped_and_failure_is_not_sufficient():
    grade = await _llm(reply='{"sufficient": true, "score": 7}').grade_evidence("q", "e")
    assert grade.sufficient and grade.score == 1.0
    failed = await _llm(error=RuntimeError("down")).grade_evidence("q", "e")
    assert not failed.sufficient and failed.score == 0.0
