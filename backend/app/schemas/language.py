from pydantic import BaseModel

from app.core.language import SupportedLanguage


class LanguagePreferenceUpdate(BaseModel):
    language: SupportedLanguage


class LanguagePreferenceResponse(BaseModel):
    language: SupportedLanguage
    supported_languages: list[SupportedLanguage]
