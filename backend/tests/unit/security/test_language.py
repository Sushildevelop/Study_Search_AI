from app.core.language import SupportedLanguage, normalize_language


def test_normalize_supported_languages():
    assert normalize_language("english") is SupportedLanguage.ENGLISH
    assert normalize_language("HI") is SupportedLanguage.HINDI
    assert normalize_language("hinglish") is SupportedLanguage.HINGLISH
    assert normalize_language("auto") is SupportedLanguage.AUTO


def test_unknown_language_falls_back_to_default():
    assert normalize_language("marathi").value == "en"
