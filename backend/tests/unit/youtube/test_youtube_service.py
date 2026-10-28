from app.youtube.service import YouTubeRecommendationService


def test_build_query_adds_educational_context():
    query = YouTubeRecommendationService.build_query(query="quadratic equations", subject="Mathematics", class_level=10, language="en")
    assert "quadratic equations" in query
    assert "Mathematics" in query
    assert "Class 10 NCERT" in query
    assert "educational" in query


def test_build_hindi_query():
    query = YouTubeRecommendationService.build_query(query="प्रकाश संश्लेषण", subject="Science", class_level=8, language="hi")
    assert "Hindi" in query


def test_score_is_bounded():
    score = YouTubeRecommendationService._score("Quadratic Equations Class 10", "NCERT maths", "quadratic equations")
    assert 0.0 <= score <= 1.0
