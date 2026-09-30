class IngestionError(Exception):
    """Base ingestion pipeline error."""

class UnsupportedFileTypeError(IngestionError): pass
class FileTooLargeError(IngestionError): pass
class EmptyDocumentError(IngestionError): pass
class InvalidDocumentError(IngestionError): pass
