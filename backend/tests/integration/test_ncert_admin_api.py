"""NCERT library management over the API, as the admin library screen uses it: books, PDF upload, job list,
retry/cancel, and clean 4xx errors for bad input."""

from beanie import PydanticObjectId

from app.api.routes import ncert_ingestion
from app.models.ncert import IngestionJob, IngestionStatus
from tests.integration.conftest import admin_token, bearer, register_and_verify

BOOK = {"name": "Science Class 10", "code": "SCI10", "class_level": 10, "subject": "Science", "language": "en", "version": "2024"}
PDF = b"%PDF-1.4 minimal test document"


def _no_storage(monkeypatch):
    queued: list[str] = []

    async def enqueue(job_id: str) -> None:
        queued.append(job_id)

    monkeypatch.setattr(ncert_ingestion, "save_document", lambda content, digest: f"/tmp/{digest}.pdf")
    monkeypatch.setattr(ncert_ingestion, "enqueue_ingestion_job", enqueue)
    return queued


async def test_book_upload_and_job_lifecycle(client, monkeypatch):
    queued = _no_storage(monkeypatch)
    headers = bearer(await admin_token(client))

    created = await client.post("/api/v1/admin/ncert/books", json=BOOK, headers=headers)
    assert created.status_code == 201, created.text
    book_id = created.json()["id"]

    updated = await client.patch(f"/api/v1/admin/ncert/books/{book_id}", json={"name": "Science — Class 10"}, headers=headers)
    assert updated.status_code == 200 and updated.json()["name"] == "Science — Class 10"

    upload = await client.post(f"/api/v1/admin/ncert/ingestion/books/{book_id}/documents",
                               files={"file": ("science.pdf", PDF, "application/pdf")}, headers=headers)
    assert upload.status_code == 202, upload.text
    job_id = upload.json()["job_id"]
    assert queued == [job_id]

    duplicate = await client.post(f"/api/v1/admin/ncert/ingestion/books/{book_id}/documents",
                                  files={"file": ("science.pdf", PDF, "application/pdf")}, headers=headers)
    assert duplicate.status_code == 409

    jobs = (await client.get("/api/v1/admin/ncert/ingestion/jobs", params={"book_id": book_id}, headers=headers)).json()
    assert jobs["total"] == 1
    assert jobs["items"][0]["filename"] == "science.pdf" and jobs["items"][0]["status"] == "pending"
    assert jobs["items"][0]["book_name"] == "Science — Class 10"

    assert (await client.post(f"/api/v1/admin/ncert/ingestion/jobs/{job_id}/retry", headers=headers)).status_code == 409
    cancelled = await client.post(f"/api/v1/admin/ncert/ingestion/jobs/{job_id}/cancel", headers=headers)
    assert cancelled.json()["status"] == "cancelled"
    retried = await client.post(f"/api/v1/admin/ncert/ingestion/jobs/{job_id}/retry", headers=headers)
    assert retried.status_code == 202 and queued == [job_id, job_id]

    failed = await client.get("/api/v1/admin/ncert/ingestion/jobs", params={"status": "failed"}, headers=headers)
    assert failed.json()["total"] == 0
    job = (await client.get(f"/api/v1/admin/ncert/ingestion/jobs/{job_id}", headers=headers)).json()["job"]
    assert job["filename"] == "science.pdf" and job["status"] == "pending"


async def test_bad_input_returns_client_errors(client, monkeypatch):
    _no_storage(monkeypatch)
    headers = bearer(await admin_token(client))
    book_id = (await client.post("/api/v1/admin/ncert/books", json=BOOK, headers=headers)).json()["id"]

    not_pdf = await client.post(f"/api/v1/admin/ncert/ingestion/books/{book_id}/documents",
                                files={"file": ("notes.txt", b"hello", "text/plain")}, headers=headers)
    assert not_pdf.status_code == 415

    for path in ("/api/v1/admin/ncert/ingestion/jobs/not-an-id", f"/api/v1/admin/ncert/ingestion/jobs/{PydanticObjectId()}"):
        assert (await client.get(path, headers=headers)).status_code == 404
    assert (await client.patch("/api/v1/admin/ncert/books/not-an-id", json={"name": "Xx"}, headers=headers)).status_code == 404
    assert (await client.post("/api/v1/admin/ncert/ingestion/books/not-an-id/documents",
                              files={"file": ("a.pdf", PDF, "application/pdf")}, headers=headers)).status_code == 404


async def test_customers_cannot_manage_the_library(client, mailbox):
    customer = await register_and_verify(client, mailbox, "student@example.com")
    headers = bearer(customer["access_token"])
    assert (await client.post("/api/v1/admin/ncert/books", json=BOOK, headers=headers)).status_code == 403
    assert (await client.get("/api/v1/admin/ncert/ingestion/jobs", headers=headers)).status_code == 403
    assert await IngestionJob.find(IngestionJob.status == IngestionStatus.PENDING).count() == 0


async def test_legacy_animation_endpoint_is_admin_only(client, mailbox):
    # It calls the model without the learner quota, so only content admins may use it.
    customer = await register_and_verify(client, mailbox, "learner@example.com")
    response = await client.post(
        "/api/v1/animations/specifications",
        json={"topic": "Photosynthesis", "learning_objective": "Understand photosynthesis"},
        headers=bearer(customer["access_token"]),
    )
    assert response.status_code == 403
