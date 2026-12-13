"""Private on-disk storage for checked pages: ``<MISTAKE_STORAGE_PATH>/<storage_key>/page-<n>.jpg``."""

from pathlib import Path
import re
import shutil

from app.core.config import settings

_KEY = re.compile(r"^[a-f0-9]{24,64}$")


def _folder(storage_key: str) -> Path:
    if not _KEY.match(storage_key):
        raise ValueError("Invalid storage key")
    root = Path(settings.mistake_storage_path).resolve()
    folder = (root / storage_key).resolve()
    if root not in folder.parents:
        raise ValueError("Invalid storage path")
    return folder


def save_pages(storage_key: str, pages: list[bytes]) -> None:
    folder = _folder(storage_key)
    folder.mkdir(parents=True, exist_ok=True)
    for number, content in enumerate(pages, start=1):
        (folder / f"page-{number}.jpg").write_bytes(content)


def read_page(storage_key: str, number: int) -> bytes | None:
    path = _folder(storage_key) / f"page-{int(number)}.jpg"
    return path.read_bytes() if path.is_file() else None


def delete_pages(storage_key: str) -> None:
    shutil.rmtree(_folder(storage_key), ignore_errors=True)
