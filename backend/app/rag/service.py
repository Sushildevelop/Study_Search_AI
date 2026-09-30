from app.embeddings.service import EmbeddingService
from app.rag.context import build_context
from app.rag.generator import GroundedAnswerGenerator
from app.rag.retrieval import search_ncert
from app.rag.response import RAGResponse


class RAGService:
    def __init__(
        self,
        embedding_service: EmbeddingService | None = None,
        answer_generator: GroundedAnswerGenerator | None = None,
    ) -> None:
        self.embedding_service = embedding_service or EmbeddingService()
        self.answer_generator = answer_generator or GroundedAnswerGenerator()

    async def answer(
        self,
        question: str,
        *,
        class_level: int | None = None,
        subject: str | None = None,
        language: str | None = None,
        book_id: str | None = None,
        chapter_id: str | None = None,
        limit: int = 8,
        score_threshold: float = 0.35,
        diversify: bool = True,
    ):
        vectors = await self.embedding_service.embed([question])
        if not vectors:
            context = await build_context(question, [])
            answer = await self.answer_generator.generate(question, context, language or "en")
            return RAGResponse(answer=answer, grounded=False, citations=[])

        points = await search_ncert(
            vectors[0],
            class_level=class_level,
            subject=subject,
            language=language,
            book_id=book_id,
            chapter_id=chapter_id,
            limit=limit,
            score_threshold=score_threshold,
            diversify=diversify,
        )
        context = await build_context(question, points)
        answer = await self.answer_generator.generate(question, context, language or "en")
        return RAGResponse(answer=answer, grounded=context.evidence_found, citations=context.citations)
