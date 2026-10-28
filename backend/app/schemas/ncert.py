from typing import Annotated, ClassVar, Literal

from pydantic import BaseModel, BeforeValidator, Field, StringConstraints

from app.core.language import LANGUAGE_ALIASES
from app.models.ncert import NCERTContentStatus
from app.schemas.common import PatchModel


def _book_language(value: object) -> object:
    """Accept "en"/"hi" and common spellings such as "English" or "Hindi"; anything else fails validation."""
    if isinstance(value, str):
        alias = LANGUAGE_ALIASES.get(value.strip().lower())
        if alias is not None:
            return alias.value
    return value


# Retrieval filters chunks by exactly "en" or "hi", so a book stored as "English" would never be found.
BookLanguage = Annotated[Literal["en", "hi"], BeforeValidator(_book_language)]
Text = Annotated[str, StringConstraints(strip_whitespace=True)]


class NCERTBookCreate(BaseModel):
    name: Annotated[Text, StringConstraints(min_length=2, max_length=200)]
    code: Annotated[Text, StringConstraints(min_length=2, max_length=80)]
    class_level: int = Field(ge=1, le=12)
    subject: Annotated[Text, StringConstraints(min_length=2, max_length=100)]
    language: BookLanguage
    edition: Annotated[Text, StringConstraints(max_length=50)] | None = None
    publication_year: int | None = Field(default=None, ge=1900, le=2100)
    source_name: Annotated[Text, StringConstraints(min_length=1, max_length=100)] = "NCERT"
    source_url: str | None = Field(default=None, max_length=500, pattern=r"^https?://")
    description: Annotated[Text, StringConstraints(max_length=2000)] | None = None
    version: Annotated[Text, StringConstraints(min_length=1, max_length=50)]


class NCERTBookUpdate(PatchModel):
    # These may be cleared with null; the rest can only be changed.
    nullable_fields: ClassVar[frozenset[str]] = frozenset({"description", "edition", "publication_year"})

    name: Annotated[Text, StringConstraints(min_length=2, max_length=200)] | None = None
    description: Annotated[Text, StringConstraints(max_length=2000)] | None = None
    edition: Annotated[Text, StringConstraints(max_length=50)] | None = None
    publication_year: int | None = Field(default=None, ge=1900, le=2100)
    status: NCERTContentStatus | None = None
    is_current_version: bool | None = None


class NCERTBookResponse(BaseModel):
    id: str
    name: str
    code: str
    class_level: int
    subject: str
    # Plain str: books created before the language rule may hold other values.
    language: str
    version: str
    status: NCERTContentStatus
    is_current_version: bool


class NCERTListResponse(BaseModel):
    items: list[NCERTBookResponse]
    page: int
    page_size: int
    total: int
