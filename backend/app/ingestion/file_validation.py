from pathlib import Path
from app.core.config import settings
from app.ingestion.exceptions import FileTooLargeError, UnsupportedFileTypeError

ALLOWED_EXTENSIONS={".pdf"}
ALLOWED_MIME_TYPES={"application/pdf"}

def validate_file_metadata(filename:str, content_type:str|None, size_bytes:int)->None:
    if Path(filename).suffix.lower() not in ALLOWED_EXTENSIONS: raise UnsupportedFileTypeError("Only PDF documents are supported")
    if content_type and content_type.lower() not in ALLOWED_MIME_TYPES: raise UnsupportedFileTypeError("Unsupported document MIME type")
    if size_bytes > settings.max_upload_size_mb*1024*1024: raise FileTooLargeError("Document exceeds configured upload limit")
