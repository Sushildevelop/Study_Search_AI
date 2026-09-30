from app.core.language import SupportedLanguage, normalize_language


class LanguageService:
    @staticmethod
    def normalize(value: str | None, fallback: str = "en") -> SupportedLanguage:
        return normalize_language(value, normalize_language(fallback))

    @staticmethod
    def instruction(language: SupportedLanguage) -> str:
        if language == SupportedLanguage.HINDI:
            return "उत्तर मुख्य रूप से सरल और स्वाभाविक हिंदी में दें। NCERT के technical terms आवश्यकता अनुसार English में रख सकते हैं।"
        if language == SupportedLanguage.HINGLISH:
            return "उत्तर natural Hinglish में दें: Hindi sentence structure के साथ जरूरी English technical terms रखें।"
        return "Answer in clear, student-friendly English."
