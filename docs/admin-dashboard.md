# Admin Dashboard

`/admin` in the web app, backed by `GET /api/v1/admin/dashboard?range=7d|30d|90d` (permission `system:read`,
admins only). Computation lives in `backend/app/services/admin_dashboard.py`; every query runs concurrently as
a MongoDB count or aggregation, so cost does not grow with the size of the response.

## Time ranges

* Days are **UTC**, the same days daily AI quotas reset on.
* A range of N days is today plus the N−1 days before it. Each comparison (`{current, previous}`) uses the
  same-length range immediately before it; the UI shows the change as a percentage ("New" when the previous
  range was zero).
* The web app refreshes the dashboard every 60 seconds while the tab is visible.

## Metric definitions

| Metric | Definition |
| --- | --- |
| MRR | Sum of `amount_paise` of subscriptions in status `active` (including those cancelling at period end). Plans are monthly. |
| ARR run-rate | MRR × 12. |
| Collected in range | Captured **charge** payments (`captured_at` in range), net of refunds on those payments. Trial mandate authorisations are excluded. |
| Refunds | Refunded amount on charges captured in the range. |
| Paying subscribers | Subscriptions in status `active`. |
| Trial or scheduled | Subscriptions in status `authenticated` (mandate authorised, first charge not yet taken). |
| Cancels at period end | `active` subscriptions with `cancel_at_period_end`. |
| Renewal failing (at risk) | Status `pending`, `halted` or `paused`. |
| New subscriptions | Subscriptions created in the range that got past checkout (not `created` / `expired`). |
| Cancelled in range | Subscriptions with `cancelled_at` in the range. |
| Conversion | Paying subscribers ÷ customer accounts. |
| ARPU | MRR ÷ paying subscribers. |
| AI questions | `AIUsage` records in status `reserved` or `completed` (failed questions are refunded and not counted), summed by `question_count`. |
| Active learners | Distinct users with at least one counted question. The daily series counts distinct users per day; the range figure is distinct users over the whole range. |
| Grounded rate | Share of assistant answers in the range with `grounded = true` (evidence passed the grade and the answer cites a valid passage). |
| Avg. response | Mean `latency_ms` of assistant answers in the range. |
| Helpful votes | Positive ÷ all message feedback in the range. |
| Knowledge base | Current-version books; documents and how many finished ingestion; searchable chunks = `chunk_count` of completed, active documents; ingestion jobs by status. |

## Attention queue

Shown only when non-zero, most severe first, each linking to the page that resolves it:
failed webhook deliveries and failing renewals (critical), failed ingestion jobs and failed payments in the range
(warning), suspended and unverified accounts (info).

## System health

MongoDB, Redis and Qdrant are pinged with a 2-second timeout each; latency is the round trip from the API
process. A failed probe is shown as "Unreachable" and does not fail the dashboard request.
