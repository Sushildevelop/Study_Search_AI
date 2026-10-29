from app.agents.llm import EvidenceGrade, QuestionAnalysis
from app.agents.orchestrator import AgenticRAGOrchestrator
from app.rag.generator import GeneratedAnswer, abstention
from app.rag.schemas import RetrievalCitation, RetrievalContext
from app.rag.service import RetrievalResult


class FakeLLM:
    def __init__(self, analysis: QuestionAnalysis, grades: list[EvidenceGrade]):
        self.analysis = analysis
        self.grades = list(grades)
        self.graded = []
        self.prompt_tokens = self.completion_tokens = 0

    async def analyze(self, question, history=None):
        self.history = history
        return self.analysis

    async def grade_evidence(self, question, evidence):
        self.graded.append(question)
        return self.grades.pop(0)


class FakeRAG:
    def __init__(self, found: list[bool]):
        self.found = list(found)
        self.calls = []

    async def retrieve(self, query, filters, *, attempt=0):
        self.calls.append((query, filters, attempt))
        if not self.found.pop(0):
            return RetrievalResult(context=RetrievalContext(query=query, evidence_found=False))
        citations = [
            RetrievalCitation(index=i, chunk_id=f"chunk-{i}", document_id="d", book_id="b", book_name="Science", score=0.1, content="evidence")
            for i in (1, 2)
        ]
        return RetrievalResult(context=RetrievalContext(query=query, evidence_found=True, citations=citations, context_text="[1] evidence"))


class FakeGenerator:
    def __init__(self, answer: GeneratedAnswer):
        self.answer = answer
        self.calls = []

    async def generate(self, question, context, language, *, history=None, standalone_question=None, on_token=None):
        self.calls.append({"question": question, "language": language, "standalone": standalone_question})
        return self.answer


def _analysis(language="en"):
    return QuestionAnalysis(language=language, intent="explain", standalone_question="What is photosynthesis?", search_query="photosynthesis process")


async def test_answers_the_original_question_once_with_cited_sources_only():
    rag = FakeRAG([True])
    generator = FakeGenerator(GeneratedAnswer("Plants make food [2].", cited=[2]))
    state = await AgenticRAGOrchestrator(
        llm=FakeLLM(_analysis(), [EvidenceGrade(True, 0.9)]), rag=rag, generator=generator
    ).run("explain it", history=[{"role": "user", "content": "photosynthesis?"}], language="en")

    assert rag.calls[0][0] == "photosynthesis process"  # searches with the keyword query
    assert generator.calls == [{"question": "explain it", "language": "en", "standalone": "What is photosynthesis?"}]
    assert [c.chunk_id for c in state.citations] == ["chunk-2"]
    assert state.grounded and state.stop_reason == "grounding_verified"
    assert state.diagnostics["attempts"][0]["sufficient"] is True


async def test_auto_language_follows_detection_and_retrieval_has_no_language_filter():
    rag = FakeRAG([True])
    generator = FakeGenerator(GeneratedAnswer("उत्तर [1]।", cited=[1]))
    state = await AgenticRAGOrchestrator(
        llm=FakeLLM(_analysis("hi"), [EvidenceGrade(True, 0.8)]), rag=rag, generator=generator
    ).run("प्रकाश संश्लेषण क्या है?", language="auto")
    assert state.language == "hi"
    assert generator.calls[0]["language"] == "hi"
    assert not hasattr(rag.calls[0][1], "language")  # cross-lingual: English books stay searchable


async def test_explicit_language_overrides_detection():
    generator = FakeGenerator(GeneratedAnswer("Answer [1].", cited=[1]))
    state = await AgenticRAGOrchestrator(
        llm=FakeLLM(_analysis("hi"), [EvidenceGrade(True, 0.8)]), rag=FakeRAG([True]), generator=generator
    ).run("question", language="en")
    assert state.language == "en"


async def test_no_evidence_abstains_without_generating():
    generator = FakeGenerator(GeneratedAnswer("should not be used"))
    rag = FakeRAG([False, False])
    state = await AgenticRAGOrchestrator(llm=FakeLLM(_analysis(), []), rag=rag, generator=generator, max_iterations=2).run("q", language="en")
    assert generator.calls == []
    assert state.answer == abstention("en")
    assert not state.grounded and state.stop_reason == "insufficient_evidence"
    # The retry used the other phrasing and a wider search.
    assert [(query, attempt) for query, _, attempt in rag.calls] == [("photosynthesis process", 0), ("What is photosynthesis?", 1)]


async def test_weak_evidence_retries_then_answers_without_claiming_grounding():
    generator = FakeGenerator(GeneratedAnswer("Partial answer [1].", cited=[1]))
    llm = FakeLLM(_analysis(), [EvidenceGrade(False, 0.3), EvidenceGrade(False, 0.4)])
    state = await AgenticRAGOrchestrator(llm=llm, rag=FakeRAG([True, True]), generator=generator, max_iterations=2).run("q")
    assert len(llm.graded) == 2 and len(generator.calls) == 1
    assert state.stop_reason == "grounding_failed" and not state.grounded
    assert state.evidence_score == 0.4


async def test_model_abstention_is_never_marked_grounded():
    generator = FakeGenerator(GeneratedAnswer(abstention("en"), insufficient=True))
    state = await AgenticRAGOrchestrator(
        llm=FakeLLM(_analysis(), [EvidenceGrade(True, 0.9)]), rag=FakeRAG([True]), generator=generator
    ).run("q", language="en")
    assert state.stop_reason == "model_abstained"
    assert not state.grounded and state.citations == []


async def test_progress_events_follow_the_real_steps():
    events = []

    async def on_event(name, data):
        events.append((name, data.get("stage")))

    class StreamingGenerator(FakeGenerator):
        async def generate(self, question, context, language, *, history=None, standalone_question=None, on_token=None):
            await on_token("Plants ")
            return await super().generate(question, context, language, history=history, standalone_question=standalone_question)

    await AgenticRAGOrchestrator(
        llm=FakeLLM(_analysis(), [EvidenceGrade(True, 0.9)]), rag=FakeRAG([True]),
        generator=StreamingGenerator(GeneratedAnswer("Plants make food [1].", cited=[1])),
    ).run("q", language="en", on_event=on_event)
    assert events == [("stage", "understanding"), ("stage", "searching"), ("stage", "checking"), ("stage", "writing"), ("token", None)]
