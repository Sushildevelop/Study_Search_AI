"""Turns uploads (photos or a PDF) into clean page images, sized for the vision model.

High-detail vision input is resampled by the provider to fit 2048 px with the short side at 768 px, and
billed per 512 px tile. Doing that resize here sends the same pixels for fewer upload bytes, and the stored
copy is the one the overlay boxes refer to. EXIF (including location) is dropped by re-encoding.
"""

from dataclasses import dataclass
import base64
import io

from PIL import Image, ImageOps, UnidentifiedImageError
import pypdfium2 as pdfium

from app.core.exceptions import AppError

# Reject decompression bombs (a tiny file that expands to gigapixels).
Image.MAX_IMAGE_PIXELS = 60_000_000
MAX_LONG_SIDE = 2048
MAX_SHORT_SIDE = 768
PDF_RENDER_LONG_SIDE = 1800
JPEG_QUALITY = 82


class UploadRejected(AppError):
    status_code = 422
    code = "invalid_upload"


@dataclass(slots=True)
class PreparedPage:
    jpeg: bytes
    width: int
    height: int

    @property
    def data_url(self) -> str:
        return "data:image/jpeg;base64," + base64.b64encode(self.jpeg).decode("ascii")


def sniff(content: bytes) -> str | None:
    """The real file type from its leading bytes; the filename and declared type are not trusted."""
    if content.startswith(b"%PDF-"):
        return "pdf"
    if content.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return "webp"
    if content[4:12] in (b"ftypheic", b"ftypheix", b"ftypmif1", b"ftyphevc"):
        return "heic"
    return None


def _fit(image: Image.Image) -> Image.Image:
    image = ImageOps.exif_transpose(image).convert("RGB")
    width, height = image.size
    scale = min(1.0, MAX_LONG_SIDE / max(width, height))
    scale = min(scale, MAX_SHORT_SIDE / min(width, height)) if min(width, height) * scale > MAX_SHORT_SIDE else scale
    if scale < 1.0:
        image = image.resize((max(1, round(width * scale)), max(1, round(height * scale))), Image.Resampling.LANCZOS)
    # Light contrast stretch: faint pencil and phone-camera grey paper read noticeably better.
    return ImageOps.autocontrast(image, cutoff=1)


def _encode(image: Image.Image) -> PreparedPage:
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=JPEG_QUALITY, optimize=True, progressive=True)
    return PreparedPage(jpeg=buffer.getvalue(), width=image.width, height=image.height)


def _image_pages(content: bytes) -> list[PreparedPage]:
    try:
        with Image.open(io.BytesIO(content)) as image:
            image.load()
            return [_encode(_fit(image))]
    except Image.DecompressionBombError as exc:
        raise UploadRejected("This image is too large. Please upload a normal phone photo.", code="image_too_large") from exc
    except (UnidentifiedImageError, OSError) as exc:
        raise UploadRejected("We couldn't open this image. Please upload a JPG, PNG or WEBP photo.") from exc


def _pdf_pages(content: bytes, remaining: int) -> list[PreparedPage]:
    try:
        document = pdfium.PdfDocument(content)
    except pdfium.PdfiumError as exc:
        raise UploadRejected("We couldn't open this PDF. It may be damaged or password-protected.") from exc
    try:
        if len(document) > remaining:
            raise UploadRejected(f"Please upload at most {remaining} more page(s) per check.", code="too_many_pages")
        pages = []
        for index in range(len(document)):
            page = document[index]
            width, height = page.get_size()
            scale = PDF_RENDER_LONG_SIDE / max(width, height, 1)
            pages.append(_encode(_fit(page.render(scale=scale).to_pil())))
            page.close()
        return pages
    finally:
        document.close()


def prepare_pages(files: list[bytes], *, max_pages: int) -> list[PreparedPage]:
    """Pages of all files in upload order. CPU-bound: call it in a worker thread."""
    pages: list[PreparedPage] = []
    for content in files:
        kind = sniff(content)
        if kind == "heic":
            raise UploadRejected("HEIC photos aren't supported yet. Please share the photo as JPG, or take it in the app.",
                                 code="unsupported_file_type", status_code=415)
        if kind is None:
            raise UploadRejected("Please upload photos (JPG, PNG, WEBP) or a PDF.", code="unsupported_file_type", status_code=415)
        remaining = max_pages - len(pages)
        if remaining <= 0:
            raise UploadRejected(f"Please upload at most {max_pages} pages per check.", code="too_many_pages")
        pages += _pdf_pages(content, remaining) if kind == "pdf" else _image_pages(content)
    if not pages:
        raise UploadRejected("The PDF has no pages.")
    return pages
