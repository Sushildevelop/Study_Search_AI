from typing import ClassVar

from pydantic import BaseModel, model_validator


class PatchModel(BaseModel):
    """Base for partial updates applied with ``model_dump(exclude_unset=True)``.

    A field may be omitted, but sending it as ``null`` is rejected unless it is listed in ``nullable_fields``;
    otherwise ``{"title": null}`` would write ``None`` into a required document field.
    """

    nullable_fields: ClassVar[frozenset[str]] = frozenset()

    @model_validator(mode="after")
    def _reject_nulls(self) -> "PatchModel":
        nulls = sorted(name for name in self.model_fields_set if getattr(self, name) is None and name not in self.nullable_fields)
        if nulls:
            raise ValueError(f"{', '.join(nulls)} cannot be null; omit the field to leave it unchanged")
        return self
