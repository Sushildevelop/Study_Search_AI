from app.core.language import SupportedLanguage, normalize_language
from app.services.language import LanguageService


def test_normalize_supported_languages():
    assert normalize_language("English") == SupportedLanguage.ENGLISH
    assert normalize_language("HI") == SupportedLanguage.HINDI
    assert normalize_language("hinglish") == SupportedLanguage.HINGLISH
    assert normalize_language("auto") == SupportedLanguage.AUTO


def test_unknown_language_falls_back_to_default():
    assert normalize_language("fr") == SupportedLanguage.ENGLISH
    assert normalize_language("fr", SupportedLanguage.HINDI) == SupportedLanguage.HINDI


def test_language_instructions_are_distinct():
    assert "English" in LanguageService.instruction(SupportedLanguage.ENGLISH)
    assert "हिंदी" in LanguageService.instruction(SupportedLanguage.HINDI)
    assert "Hinglish" in LanguageService.instruction(SupportedLanguage.HINGLISH)
