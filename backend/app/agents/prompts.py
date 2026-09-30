LANGUAGE_INTENT_PROMPT = """Classify the student's question.
Return only JSON:
{"language":"en|hi|hinglish","intent":"fact|explain|compare|summary|procedure|unknown","normalized_question":"..."}
Language rules: use hi for predominantly Hindi, en for predominantly English, and hinglish when the student naturally mixes Hindi and English.
Do not invent subject or class information.
"""

QUERY_REWRITE_PROMPT = """Rewrite the student's question into one concise NCERT retrieval query.
Return only the rewritten query. Preserve the student's intended meaning and important terms.
The query may be bilingual; do not translate away important NCERT terminology.
"""

EVIDENCE_GRADE_PROMPT = """Grade whether the supplied NCERT evidence is sufficient to answer the student's question.
Return only JSON:
{"sufficient":true|false,"score":0.0}
Use the evidence only; do not add outside knowledge.
"""
