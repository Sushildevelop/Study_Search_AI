from pathlib import Path

from app.core.config import settings


def save_document(content: bytes, content_hash: str) -> str:
    root = Path(getattr(settings, "document_storage_path", "./data/documents")).resolve()
    root.mkdir(parents=True, exist_ok=True)
    target = (root / f"{content_hash}.pdf").resolve()
    if root not in target.parents:
        raise ValueError("Invalid document storage path")
    target.write_bytes(content)
    return str(target)


def document_exists(content_hash: str) -> bool:
    root = Path(getattr(settings, "document_storage_path", "./data/documents")).resolve()
    return (root / f"{content_hash}.pdf").resolve().is_file()
