# RAG evaluation

Retrieval and answer quality are measured against a **human-labelled** dataset, never judged from a few
manual questions. Run it before and after every change to chunking, embeddings, retrieval settings or prompts.

## 1. Build the dataset

One JSON object per line (`.jsonl`). Copy `ncert_eval.template.jsonl` and replace its placeholder rows.

| Field | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Stable case id |
| `question` | yes | Exactly as a student would type it |
| `relevant_chunk_ids` | for answerable cases | Child `chunk_id`s that contain the answer |
| `answerable` | no (default `true`) | `false` when the corpus cannot answer it; the system should abstain |
| `language` | no | `en`, `hi`, `hinglish` or `auto` (default: detected) |
| `class_level`, `subject`, `book_id` | no | Filters, as a chat session would set them |
| `expected_answer` | no | Reference answer for human review |
| `tags` | no | Free labels used to break metrics down, e.g. `hi`, `cross-lingual`, `definition` |

Find chunk ids for a question with:

```bash
python -m app.cli rag-search --query "What is a balanced chemical equation?" --class-level 10 --subject Science
```

Read the passages, and label every chunk that actually contains the answer, not just the top hit. Have a
second person review the labels.

Aim for at least 150 cases covering: definitions, conceptual "why/how" questions, comparisons, multi-step
(answer spread over sections), exact technical terms, formulas and units, tables, Hindi questions, English
questions, **cross-lingual** (Hindi question / English-medium book and the reverse), Hinglish, follow-ups,
ambiguous questions, **unanswerable** questions (`answerable: false`), and prompt-injection attempts. Tag
each case so weak categories show up in `by_tag`.

## 2. Run it

```bash
cd backend
# Cheap: embeds and searches only (no generation cost)
python -m app.cli rag-eval --dataset evaluation/ncert.jsonl --mode retrieval --k 5 --out evaluation/report-retrieval.json
# Full pipeline: analysis, grading, generation
python -m app.cli rag-eval --dataset evaluation/ncert.jsonl --mode answer --out evaluation/report-answer.json
```

## 3. Metrics

| Mode | Metric | Meaning |
| --- | --- | --- |
| retrieval | `recall@k` | Share of the relevant chunks found in the top k |
| retrieval | `precision@k` | Share of the top k that is relevant |
| retrieval | `mrr` | 1 / rank of the first relevant chunk |
| retrieval | `ndcg@k` | Ranking quality, rewarding relevant chunks near the top |
| answer | `abstention_accuracy` | Answered the answerable and abstained on the unanswerable |
| answer | `citation_precision` / `citation_recall` | Cited chunks that are relevant / relevant chunks that were cited |
| answer | `grounded_rate_on_answerable` | Answers whose evidence was verified and cited |
| both | `latency_ms` p50/p95/p99, `tokens_per_case` | Speed and cost |

All metrics are computed from labels, not by an LLM judge, so a change in a number is a change in the
system. Answer *correctness* and *faithfulness* still need human review of `report-answer.json` (or an
LLM judge used as a secondary signal only).

## 4. Tuning loop

1. Record a baseline report and keep it.
2. Change one setting (`RAG_*` or `CHUNK_*` in `.env`). Chunking changes need `python -m app.cli ncert-reingest`.
3. Re-run, compare per metric and per tag, keep the change only if it improves the metrics that matter
   without unacceptable latency or cost.
