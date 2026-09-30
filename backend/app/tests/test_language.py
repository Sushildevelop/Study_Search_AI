from app.core.language import DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, SupportedLanguage, normalize_language


def test_normalize_supported_languages():
    assert normalize_language("English") == SupportedLanguage.ENGLISH
    assert normalize_language("HI") == SupportedLanguage.HINDI
    assert normalize_language("hinglish") == SupportedLanguage.HINGLISH
    assert normalize_language("auto") == SupportedLanguage.AUTO


def test_unknown_language_falls_back_to_default():
    assert normalize_language("fr") == SupportedLanguage.ENGLISH
    assert normalize_language("fr", SupportedLanguage.HINDI) == SupportedLanguage.HINDI


def test_configured_language_options_include_auto_and_bilingual_modes():
    assert DEFAULT_LANGUAGE == SupportedLanguage.AUTO
    assert SupportedLanguage.AUTO in SUPPORTED_LANGUAGES
    assert SupportedLanguage.ENGLISH in SUPPORTED_LANGUAGES
    assert SupportedLanguage.HINDI in SUPPORTED_LANGUAGES
    assert SupportedLanguage.HINGLISH in SUPPORTED_LANGUAGES
