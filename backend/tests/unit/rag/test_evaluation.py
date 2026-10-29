import math

import pytest

from app.rag.evaluation import (
    EvalCase,
    evaluate_answers,
    evaluate_retrieval,
    load_dataset,
    ndcg_at_k,
    percentile,
    precision_at_k,
    recall_at_k,
    reciprocal_rank,
)

RANKED = ["a", "x", "b", "y"]
RELEVANT = {"a", "b", "c"}


def test_retrieval_metrics_match_hand_computed_values():
    assert recall_at_k(RANKED, RELEVANT, 3) == pytest.approx(2 / 3)
    assert precision_at_k(RANKED, RELEVANT, 2) == 0.5
    assert reciprocal_rank(["x", "b"], RELEVANT) == 0.5
    expected = (1 / math.log2(2) + 1 / math.log2(4)) / (1 / math.log2(2) + 1 / math.log2(3) + 1 / math.log2(4))
    assert ndcg_at_k(RANKED, RELEVANT, 4) == pytest.approx(expected)
    assert recall_at_k([], RELEVANT, 5) == 0.0 and ndcg_at_k(RANKED, set(), 5) == 0.0


def test_percentile_nearest_rank():
    values = list(range(1, 101))
    assert (percentile(values, 50), percentile(values, 95), percentile(values, 99)) == (50, 95, 99)
    assert percentile([], 95) == 0.0


def test_load_dataset_validates_each_line(tmp_path):
    good = tmp_path / "eval.jsonl"
    good.write_text('// comment\n{"id": "1", "question": "Q?", "relevant_chunk_ids": ["a"], "tags": ["en"]}\n', encoding="utf-8")
    assert load_dataset(good)[0].relevant_chunk_ids == ["a"]
    bad = tmp_path / "bad.jsonl"
    bad.write_text('{"question": "missing id"}\n', encoding="utf-8")
    with pytest.raises(ValueError, match="bad.jsonl:1"):
        load_dataset(bad)


async def test_evaluate_retrieval_aggregates_and_skips_unanswerable():
    cases = [
        EvalCase(id="1", question="q1", relevant_chunk_ids=["a"], tags=["en"]),
        EvalCase(id="2", question="q2", relevant_chunk_ids=["b"], tags=["hi"]),
        EvalCase(id="3", question="q3", answerable=False),
    ]

    async def retrieve(question, filters):
        return {"q1": ["a", "z"], "q2": ["z", "b"]}[question]

    report = await evaluate_retrieval(cases, retrieve, k=2)
    assert report["cases"] == 2
    assert report["metrics"]["recall@2"] == 1.0 and report["metrics"]["mrr"] == 0.75
    assert report["by_tag"]["hi"]["mrr"] == 0.5


async def test_evaluate_answers_scores_abstention_and_citations():
    cases = [
        EvalCase(id="1", question="q1", relevant_chunk_ids=["a", "b"]),
        EvalCase(id="2", question="q2", answerable=False),
    ]
    results = {
        "q1": {"abstained": False, "grounded": True, "cited_chunk_ids": ["a", "z"], "tokens": 100},
        "q2": {"abstained": True, "grounded": False, "cited_chunk_ids": [], "tokens": 20},
    }

    async def answer(case):
        return results[case.question]

    report = await evaluate_answers(cases, answer)
    metrics = report["metrics"]
    assert metrics["abstention_accuracy"] == 1.0
    assert metrics["citation_precision"] == 0.5 and metrics["citation_recall"] == 0.5
    assert report["tokens_total"] == 120
