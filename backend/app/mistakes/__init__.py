"""AI mistake detector: reads a photographed or PDF answer sheet and finds the student's mistakes.

Cost shape per check: one vision call (transcribe), free deterministic checks (SymPy arithmetic and algebra,
chemical-equation balancing, NCERT lexical search), and one text-only call (solve independently, then review).
"""
