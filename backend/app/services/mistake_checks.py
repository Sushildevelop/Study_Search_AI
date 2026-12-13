"""Mistake checks: upload → background pipeline → report, with a daily allowance per plan.

* Runs inside the API process as a background task (no extra worker to pay for). A check whose process died
  is marked failed and refunded after ``STALE_AFTER``; the student can retry it from the stored pages.
* Re-uploading the same files and note returns the stored report without charging.
* A check is charged when accepted and refunded if it fails, so students never pay for our errors.
"""

import asyncio
from datetime import date, datetime, time, timedelta, timezone
import hashlib
import logging
from uuid import uuid4

from beanie import PydanticObjectId

from app.core.clock import as_utc, utc_now
from app.core.config import settings
from app.core.exceptions import AppError, ConflictError, NotFoundError
from app.core.redis import connect_redis
from app.mistakes import storage
from app.mistakes.checkers import LineCheck, run_checks
from app.mistakes.detector import CallStats, Evidence, MistakeDetector
from app.mistakes.preprocess import PreparedPage, prepare_pages
from app.mistakes.report import build_report
from app.mistakes.schemas import SheetReading
from app.models.auth import RoleName, User
from app.models.billing import PlanCode
from app.models.mistakes import PROCESSING_STATUSES, MistakeCheck, MistakeCheckStatus
from app.rag.retrieval import RetrievalFilters, lexical_search, resolve_subjects
from app.schemas.mistakes import CheckAllowanceResponse
from app.services.billing.entitlements import get_entitlement

logger = logging.getLogger(__name__)

STALE_AFTER = timedelta(minutes=6)
CHECK_TIMEOUT_SECONDS = 8
EVIDENCE_PASSAGES = 3
# Subjects whose answers are judged on facts, where NCERT passages help the review.
_THEORY_SUBJECTS = {"physics", "chemistry", "biology", "science", "social science", "history", "geography", "civics", "economics"}


class CheckQuotaExceeded(AppError):
    status_code = 429
    code = "mistake_check_quota_exceeded"


class NothingToCheck(RuntimeError):
    pass


def _object_id(value: str) -> PydanticObjectId:
    if not PydanticObjectId.is_valid(value):
        raise NotFoundError("Check not found.", code="check_not_found")
    return PydanticObjectId(value)


class CheckAllowance:
    """Daily answer checks per plan, counted in Redis like AI questions but on their own (costlier) budget."""

    _reserve_script = """
    local current = tonumber(redis.call('GET', KEYS[1]) or '0')
    if current >= tonumber(ARGV[1]) then return -1 end
    local next = redis.call('INCR', KEYS[1])
    redis.call('EXPIREAT', KEYS[1], ARGV[2])
    return next
    """
    _refund_script = """
    local current = tonumber(redis.call('GET', KEYS[1]) or '0')
    if current > 0 then return redis.call('DECR', KEYS[1]) end
    return 0
    """

    @staticmethod
    def _today() -> date:
        return datetime.now(timezone.utc).date()

    @staticmethod
    def _reset_at(day: date) -> datetime:
        return datetime.combine(day + timedelta(days=1), time.min, tzinfo=timezone.utc)

    @staticmethod
    def _key(user_id: str, day: date) -> str:
        return f"studysearch:mistake-checks:{user_id}:{day.isoformat()}"

    @staticmethod
    async def limit_for(user: User) -> int:
        entitlement = await get_entitlement(user)
        return settings.mistake_daily_pro_checks if entitlement.plan.code == PlanCode.PRO else settings.mistake_daily_free_checks

    async def status(self, user: User) -> CheckAllowanceResponse:
        day = self._today()
        if user.role_name != RoleName.CUSTOMER:
            return CheckAllowanceResponse(used=0, limit=0, remaining=0, reset_at=self._reset_at(day), unlimited=True)
        limit = await self.limit_for(user)
        used = int(await (await connect_redis()).get(self._key(str(user.id), day)) or 0)
        return CheckAllowanceResponse(used=used, limit=limit, remaining=max(limit - used, 0), reset_at=self._reset_at(day))

    async def reserve(self, user: User) -> tuple[date | None, CheckAllowanceResponse]:
        day = self._today()
        if user.role_name != RoleName.CUSTOMER:
            return None, CheckAllowanceResponse(used=0, limit=0, remaining=0, reset_at=self._reset_at(day), unlimited=True)
        limit = await self.limit_for(user)
        redis = await connect_redis()
        used = int(await redis.eval(self._reserve_script, 1, self._key(str(user.id), day), limit, int(self._reset_at(day).timestamp())))
        if used == -1:
            raise CheckQuotaExceeded(
                f"You've used all {limit} answer checks for today. They reset at midnight UTC"
                + (" — or upgrade to Pro for more." if limit == settings.mistake_daily_free_checks else "."),
            )
        return day, CheckAllowanceResponse(used=used, limit=limit, remaining=max(limit - used, 0), reset_at=self._reset_at(day))

    async def refund(self, user_id: str, day: date) -> None:
        await (await connect_redis()).eval(self._refund_script, 1, self._key(user_id, day))


def content_hash(files: list[bytes], *, note: str | None, subject: str | None, class_level: int | None, language: str) -> str:
    digest = hashlib.sha256()
    for content in files:
        digest.update(hashlib.sha256(content).digest())
    digest.update(f"|{note or ''}|{subject or ''}|{class_level or ''}|{language}".encode("utf-8"))
    return digest.hexdigest()


class MistakeCheckService:
    def __init__(self, detector: MistakeDetector | None = None, allowance: CheckAllowance | None = None) -> None:
        self._detector = detector
        self.allowance = allowance or CheckAllowance()

    @property
    def detector(self) -> MistakeDetector:
        # Built lazily: listing and reading reports never need an AI client.
        if self._detector is None:
            self._detector = MistakeDetector()
        return self._detector

    # ---- Reading ----

    async def _owned(self, user: User, check_id: str) -> MistakeCheck:
        check = await MistakeCheck.find_one(MistakeCheck.id == _object_id(check_id), MistakeCheck.user_id == str(user.id))
        if check is None:
            raise NotFoundError("Check not found.", code="check_not_found")
        return check

    async def get(self, user: User, check_id: str) -> MistakeCheck:
        check = await self._owned(user, check_id)
        if check.status in PROCESSING_STATUSES and utc_now() - as_utc(check.started_at) > STALE_AFTER:
            await self._fail(check, "timeout", only_if_processing=True)
            check = await self._owned(user, check_id)
        return check

    async def list_checks(self, user: User, *, page: int, page_size: int) -> tuple[list[MistakeCheck], int]:
        query = MistakeCheck.find(MistakeCheck.user_id == str(user.id))
        total = await query.count()
        items = await query.sort(-MistakeCheck.created_at, -MistakeCheck.id).skip((page - 1) * page_size).limit(page_size).to_list()
        return items, total

    async def page_image(self, user: User, check_id: str, number: int) -> bytes:
        check = await self._owned(user, check_id)
        content = storage.read_page(check.storage_key, number) if 1 <= number <= check.page_count else None
        if content is None:
            raise NotFoundError("Page not found.", code="page_not_found")
        return content

    # ---- Writing ----

    async def create(self, user: User, files: list[bytes], *, subject: str | None, class_level: int | None,
                     note: str | None, language: str) -> tuple[MistakeCheck, bool, CheckAllowanceResponse | None]:
        """Accepts an upload. Returns (check, cached, allowance-after-charge); the caller starts ``run``."""
        fingerprint = content_hash(files, note=note, subject=subject, class_level=class_level, language=language)
        previous = await MistakeCheck.find(
            MistakeCheck.user_id == str(user.id), MistakeCheck.content_hash == fingerprint,
        ).sort(-MistakeCheck.created_at).first_or_none()
        if previous and (previous.status == MistakeCheckStatus.READY
                         or (previous.status in PROCESSING_STATUSES and utc_now() - as_utc(previous.started_at) <= STALE_AFTER)):
            return previous, True, None

        pages: list[PreparedPage] = await asyncio.to_thread(prepare_pages, files, max_pages=settings.mistake_max_pages)
        await self.purge_expired()
        charged_on, allowance = await self.allowance.reserve(user)
        storage_key = uuid4().hex
        try:
            await asyncio.to_thread(storage.save_pages, storage_key, [page.jpeg for page in pages])
            now = utc_now()
            check = await MistakeCheck(
                user_id=str(user.id), content_hash=fingerprint, storage_key=storage_key, page_count=len(pages),
                page_sizes=[{"width": page.width, "height": page.height} for page in pages], language=language,
                subject_hint=subject, class_hint=class_level, note=note, charged_on=charged_on,
                started_at=now, expires_at=now + timedelta(days=settings.mistake_retention_days),
            ).insert()
        except BaseException:
            if charged_on:
                await self.allowance.refund(str(user.id), charged_on)
            storage.delete_pages(storage_key)
            raise
        return check, False, allowance

    async def retry(self, user: User, check_id: str) -> tuple[MistakeCheck, CheckAllowanceResponse | None]:
        check = await self.get(user, check_id)
        if check.status != MistakeCheckStatus.FAILED:
            raise ConflictError("Only a failed check can be retried.", code="check_not_failed")
        charged_on, allowance = await self.allowance.reserve(user)
        claimed = await MistakeCheck.get_motor_collection().find_one_and_update(
            {"_id": check.id, "status": MistakeCheckStatus.FAILED.value},
            {"$set": {"status": MistakeCheckStatus.QUEUED.value, "error": None, "started_at": utc_now(),
                      "updated_at": utc_now(), "charged_on": datetime.combine(charged_on, time.min) if charged_on else None}},
        )
        if claimed is None:
            if charged_on:
                await self.allowance.refund(str(user.id), charged_on)
            raise ConflictError("This check is already being retried.", code="check_in_progress")
        return await MistakeCheck.get(check.id), allowance

    async def delete(self, user: User, check_id: str) -> None:
        check = await self._owned(user, check_id)
        storage.delete_pages(check.storage_key)
        await check.delete()

    async def set_dispute(self, user: User, check_id: str, finding_id: str, disputed: bool) -> MistakeCheck:
        check = await self._owned(user, check_id)
        findings = check.report.get("findings", []) if check.report else []
        target = next((finding for finding in findings if finding.get("id") == finding_id), None)
        if target is None:
            raise NotFoundError("Finding not found.", code="finding_not_found")
        target["disputed"] = disputed
        check.updated_at = utc_now()
        await check.save()
        return check

    async def purge_expired(self, limit: int = 50) -> int:
        """Deletes checks (and their page images) past retention. Called opportunistically on upload."""
        expired = await MistakeCheck.find(MistakeCheck.expires_at < utc_now().replace(tzinfo=None)).limit(limit).to_list()
        for check in expired:
            storage.delete_pages(check.storage_key)
            await check.delete()
        return len(expired)

    # ---- Pipeline ----

    async def _stage(self, check: MistakeCheck, status: MistakeCheckStatus) -> None:
        check.status = status
        check.updated_at = utc_now()
        await check.save()

    async def _fail(self, check: MistakeCheck, error: str, *, only_if_processing: bool = False) -> None:
        query: dict = {"_id": check.id}
        query["status"] = {"$in": [s.value for s in PROCESSING_STATUSES]} if only_if_processing else {"$ne": MistakeCheckStatus.FAILED.value}
        updated = await MistakeCheck.get_motor_collection().find_one_and_update(
            query, {"$set": {"status": MistakeCheckStatus.FAILED.value, "error": error, "updated_at": utc_now()}},
        )
        # Refund exactly once: only the call that moved the check to FAILED returns the allowance.
        if updated is not None and check.charged_on:
            try:
                await self.allowance.refund(check.user_id, check.charged_on)
            except Exception:
                logger.exception("Refunding mistake check %s failed", check.id)

    async def _evidence(self, reading: SheetReading, check: MistakeCheck) -> list[Evidence]:
        subject = check.subject_hint or reading.subject
        if subject not in _THEORY_SUBJECTS:
            return []
        query = " ".join(filter(None, [q.question_text for q in reading.questions] + [check.note]))[:400]
        if not query.strip():
            return []
        try:
            filters = RetrievalFilters(class_level=check.class_hint or reading.class_level, subjects=await resolve_subjects(subject))
            candidates = await lexical_search(query, filters, limit=EVIDENCE_PASSAGES)
        except Exception:
            # Search is a bonus for theory answers; the check still works without it.
            logger.warning("NCERT lookup for mistake check %s failed", check.id, exc_info=True)
            return []
        return [Evidence(index=i, book_name=c.book_name, chapter_name=c.chapter_name, page_number=c.page_number, content=c.content)
                for i, c in enumerate(candidates, start=1)]

    def _hint(self, check: MistakeCheck) -> str:
        parts = []
        if check.subject_hint:
            parts.append(f"Subject: {check.subject_hint}.")
        if check.class_hint:
            parts.append(f"Class {check.class_hint}.")
        if check.note:
            parts.append(f"Student's note (the question, if given): {check.note}")
        return " ".join(parts)

    async def run(self, check_id: PydanticObjectId | str) -> None:
        check = await MistakeCheck.get(check_id)
        if check is None or check.status not in PROCESSING_STATUSES:
            return
        stats = CallStats()
        try:
            pages = []
            for number in range(1, check.page_count + 1):
                content = storage.read_page(check.storage_key, number)
                if content is None:
                    raise NothingToCheck("page files missing")
                pages.append(PreparedPage(jpeg=content, width=0, height=0).data_url)

            await self._stage(check, MistakeCheckStatus.READING)
            hint = self._hint(check)
            reading = await self.detector.read(pages, hint=hint, stats=stats)
            if not reading.questions or not any(q.steps or q.final_answer or q.diagrams for q in reading.questions):
                raise NothingToCheck("no answer found")

            await self._stage(check, MistakeCheckStatus.CHECKING)
            try:
                checks: list[LineCheck] = await asyncio.wait_for(asyncio.to_thread(run_checks, reading), CHECK_TIMEOUT_SECONDS)
            except asyncio.TimeoutError:
                checks = []
            evidence = await self._evidence(reading, check)

            await self._stage(check, MistakeCheckStatus.REVIEWING)
            review = await self.detector.review(reading, checks=checks, evidence=evidence, language=check.language, hint=hint, stats=stats)
            report = build_report(reading, review, checks, evidence)
        except asyncio.CancelledError:
            await self._fail(check, "cancelled")
            raise
        except NothingToCheck:
            await self._fail(check, "nothing_found")
            return
        except Exception:
            logger.exception("Mistake check %s failed", check.id)
            await self._fail(check, "failed")
            return

        first = report.questions[0] if report.questions else None
        check.title = (first.topic or first.question_text or "").strip()[:90] if first else None
        check.subject = check.subject_hint or report.subject
        check.class_level = check.class_hint or report.class_level
        check.score = report.score
        check.finding_count = len(report.findings)
        check.report = report.model_dump(mode="json")
        check.model_name = stats.model_name
        check.model_calls = stats.calls
        check.prompt_tokens = stats.prompt_tokens
        check.completion_tokens = stats.completion_tokens
        check.latency_ms = stats.latency_ms
        check.status = MistakeCheckStatus.READY
        check.updated_at = utc_now()
        await check.save()
