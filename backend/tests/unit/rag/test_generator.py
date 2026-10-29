from types import SimpleNamespace

from app.core.openai import chat_params
from app.rag.generator import GroundedAnswerGenerator, abstention, validate_citations
from app.rag.prompts import INSUFFICIENT_MARKER
from app.rag.schemas import RetrievalCitation, RetrievalContext


def _context(passages: int = 2) -> RetrievalContext:
    citations = [
        RetrievalCitation(index=i, chunk_id=f"c{i}", document_id="d", book_id="b", book_name="Science", score=0.1, content=f"Fact {i}.")
        for i in range(1, passages + 1)
    ]
    text = "\n\n".join(f"[{c.index}] (Science)\n{c.content}" for c in citations)
    return RetrievalContext(query="q", evidence_found=True, citations=citations, context_text=text)


class FakeCompletions:
    def __init__(self, reply: str):
        self.reply = reply
        self.calls = []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        message = SimpleNamespace(content=self.reply)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)], usage=SimpleNamespace(prompt_tokens=120, completion_tokens=30))


def _client(reply: str) -> SimpleNamespace:
    return SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions(reply)))


async def test_generator_abstains_without_calling_the_model_when_there_is_no_evidence():
    client = _client("unused")
    empty = RetrievalContext(query="q", evidence_found=False)
    result = await GroundedAnswerGenerator(client=client).generate("question", empty, "hi")
    assert result.insufficient and result.text == abstention("hi")
    assert client.chat.completions.calls == []


async def test_evidence_is_untrusted_user_data_not_system_instructions():
    client = _client("Water boils at 100 °C [1].")
    await GroundedAnswerGenerator(client=client).generate("When does water boil?", _context(), "en", history=[{"role": "user", "content": "earlier"}])
    messages = client.chat.completions.calls[0]["messages"]
    assert messages[0]["role"] == "system" and "Fact 1" not in messages[0]["content"]
    assert messages[1] == {"role": "user", "content": "earlier"}
    assert "<evidence>" in messages[-1]["content"] and "When does water boil?" in messages[-1]["content"]


async def test_model_abstention_marker_becomes_localized_message():
    result = await GroundedAnswerGenerator(client=_client(INSUFFICIENT_MARKER)).generate("q", _context(), "hinglish")
    assert result.insufficient
    assert result.text == abstention("hinglish")
    assert (result.prompt_tokens, result.completion_tokens) == (120, 30)


async def test_answer_keeps_only_valid_citations():
    result = await GroundedAnswerGenerator(client=_client("A [2]. B [7]. C [1, 9].")).generate("q", _context(2), "en")
    assert result.cited == [2, 1]
    assert "[7]" not in result.text and "[9]" not in result.text


def test_validate_citations_orders_by_first_use_and_tidies_punctuation():
    text, cited = validate_citations("Plants make food [3] . Chlorophyll [1][3] helps [4].", 3)
    assert cited == [3, 1]
    assert text == "Plants make food [3]. Chlorophyll [1][3] helps."


def test_reasoning_models_get_no_temperature():
    assert "temperature" not in chat_params("gpt-5-mini", temperature=0.2, max_tokens=500)
    assert chat_params("gpt-4o-mini", temperature=0.2, max_tokens=500) == {
        "model": "gpt-4o-mini", "temperature": 0.2, "max_completion_tokens": 500,
    }


class StreamChunk:
    def __init__(self, text=None, usage=None):
        delta = type("Delta", (), {"content": text})()
        self.choices = [type("Choice", (), {"delta": delta})()] if text is not None else []
        self.usage = usage


class StreamingCompletions:
    def __init__(self, pieces):
        self.pieces = pieces
        self.calls = []

    async def create(self, **kwargs):
        self.calls.append(kwargs)

        async def chunks():
            for piece in self.pieces:
                yield StreamChunk(piece)
            yield StreamChunk(usage=SimpleNamespace(prompt_tokens=50, completion_tokens=9))

        return chunks()


async def _stream(pieces):
    completions = StreamingCompletions(pieces)
    client = SimpleNamespace(chat=SimpleNamespace(completions=completions))
    tokens: list[str] = []

    async def on_token(text):
        tokens.append(text)

    result = await GroundedAnswerGenerator(client=client).generate("q", _context(), "en", on_token=on_token)
    return result, tokens, completions.calls[0]


async def test_streaming_forwards_tokens_and_returns_validated_text():
    result, tokens, call = await _stream(["Water ", "boils at ", "100 °C [1][9]."])
    assert call["stream"] is True and call["stream_options"] == {"include_usage": True}
    assert "".join(tokens) == "Water boils at 100 °C [1][9]."  # draft as the model wrote it
    assert result.text == "Water boils at 100 °C [1]." and result.cited == [1]  # validated final text
    assert (result.prompt_tokens, result.completion_tokens) == (50, 9)


async def test_streaming_never_shows_the_abstention_marker():
    result, tokens, _ = await _stream(["INSUFF", "ICIENT_", "EVIDENCE"])
    assert tokens == []
    assert result.insufficient and result.text == abstention("en")
