from enum import Enum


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
