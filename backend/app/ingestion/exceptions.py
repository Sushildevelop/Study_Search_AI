class IngestionError(Exception):
    """Base ingestion pipeline error."""


class UnsupportedFileTypeError(IngestionError):
    pass


class FileTooLargeError(IngestionError):
    pass


class EmptyDocumentError(IngestionError):
    pass


class InvalidDocumentError(IngestionError):
    pass


class ScannedDocumentError(IngestionError):
    """The PDF is mostly images; it needs OCR, which the pipeline does not provide."""


class IndexingVerificationError(IngestionError):
    """Qdrant does not hold the vectors MongoDB expects, so the document must not be published."""


class IngestionCancelled(IngestionError):
    """The job was cancelled while it was running."""
