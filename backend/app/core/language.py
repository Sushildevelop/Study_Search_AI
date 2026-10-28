from enum import Enum

from app.core.config import settings


class SupportedLanguage(str, Enum):
    AUTO = "auto"
    ENGLISH = "en"
    HINDI = "hi"
    HINGLISH = "hinglish"


LANGUAGE_ALIASES = {
    "auto": SupportedLanguage.AUTO,
    "english": SupportedLanguage.ENGLISH,
    "en": SupportedLanguage.ENGLISH,
    "hindi": SupportedLanguage.HINDI,
    "hi": SupportedLanguage.HINDI,
    "hinglish": SupportedLanguage.HINGLISH,
}


def normalize_language(value: str | None, default: SupportedLanguage = SupportedLanguage.ENGLISH) -> SupportedLanguage:
    if not value:
        return default
    return LANGUAGE_ALIASES.get(value.strip().lower(), default)


DEFAULT_LANGUAGE = normalize_language(settings.default_language)
# dict.fromkeys de-duplicates (unknown entries normalise to English) while keeping the configured order.
SUPPORTED_LANGUAGES = tuple(dict.fromkeys(normalize_language(item) for item in settings.supported_languages.split(",") if item.strip()))
