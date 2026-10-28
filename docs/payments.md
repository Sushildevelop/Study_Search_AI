# Payments and Subscriptions (Razorpay)

This document describes how StudySearch AI sells its paid plan: the plans, the Razorpay subscription
lifecycle, every API, the webhook pipeline, configuration and the operational runbook.

## 1. Product rules

| Plan | Price | Daily AI questions | How you get it |
| --- | --- | --- | --- |
| **Free** | ₹0 | `DAILY_AI_QUESTION_LIMIT` (default 50) | Every customer, by default |
| **Pro** | ₹100 / month (`BILLING_PRO_AMOUNT_PAISE=10000`) | `PRO_DAILY_AI_QUESTION_LIMIT` (default 500) | Razorpay subscription |

- **7-day free trial** (`BILLING_TRIAL_DAYS=7`) on Pro, **once per customer**. The customer authorises a
  payment mandate (card or UPI AutoPay) at checkout. The first ₹100 charge happens when the trial ends.
  Razorpay may take a small authorisation amount for the mandate, which it refunds.
- A customer who already used a trial, or has paid before, gets **no second trial**.
- **Cancel during trial** → cancelled immediately at Razorpay, never charged, Pro stays until the trial end.
- **Cancel a paid month** → cancelled at the end of the cycle; Pro stays until the paid period ends.
- **Renewal fails** → Razorpay retries; Pro stays for `BILLING_GRACE_HOURS` (48h) after the paid period.
  If every retry fails the subscription is `halted` and the account drops to Free.
- **Subscribing again while paid access is still running** (after cancelling) does not charge twice: the
  new subscription starts when the current access ends.
- Only `CUSTOMER` accounts can subscribe. Staff and admins have no AI quota anyway.
- All money is stored as integer **paise**. Currency is INR.

## 2. Architecture

```
backend/app/
├── models/billing.py                 BillingAccount, Subscription, Payment, WebhookEvent (+ enums)
├── schemas/billing.py                Request/response models (customer + admin)
├── api/routes/billing.py             /billing/* and /admin/billing/* routes (thin: auth, rate limit, mapping)
├── services/billing/
│   ├── plans.py                      Plan catalog (Free, Pro) built from settings
│   ├── entitlements.py               "Which plan does this user have right now?" (one indexed query)
│   ├── lifecycle.py                  Pure state machine: Razorpay entity → local subscription state
│   ├── subscriptions.py              Use cases: checkout, verify, cancel, sync, reconcile, overview
│   ├── payments.py                   Idempotent payment upserts
│   ├── webhooks.py                   Signature check, dedup/claim, dispatch, replay
│   ├── accounts.py                   Billing account, one-time trial consumption
│   ├── notifications.py              Customer emails on state changes
│   └── razorpay.py                   Async Razorpay REST client + HMAC signature verification
├── services/usage.py                 Daily quota now reads the limit from the user's plan
├── workers/billing_worker.py         Periodic reconcile loop
└── cli.py                            billing-create-plan, billing-reconcile
```

Paths are relative to `backend/`. Layering: routes → services → models. Routes never touch Razorpay; services never build HTTP responses.
`lifecycle.py` has no I/O, so every state rule is unit-tested in isolation.

**Why not the Razorpay Python SDK?** It is synchronous (`requests`) and would block the event loop. Billing
needs six endpoints, which `razorpay.py` calls with `httpx` (already a dependency). Only idempotent reads are
retried; creates and cancels run exactly once.

### Sources of truth

1. **Razorpay** owns subscription and payment state.
2. **Webhooks** push changes to us (primary path).
3. **Checkout verify** pulls state right after payment, so access starts without waiting for a webhook.
4. **Reconcile worker** pulls state for anything near a boundary, so a missed webhook never strands a customer.

All three paths funnel into the same function, `apply_subscription_entity`, so they cannot disagree.

## 3. Data model

### `subscriptions`

| Field | Meaning |
| --- | --- |
| `user_id`, `plan_code` | Owner and plan |
| `provider_subscription_id` | Razorpay `sub_…` (**unique**) |
| `status` | Mirrors Razorpay: `created, authenticated, active, pending, halted, paused, cancelled, completed, expired` |
| `is_trial`, `trial_end`, `trial_started_at` | Trial details; `trial_started_at` is set once the mandate is authorised |
| `starts_at` | Scheduled start of a non-trial subscription bought while earlier access was still running |
| `current_period_start/end`, `paid_count` | From Razorpay |
| `paid_through` | End of the last **paid** period (or trial end). Only advances when `paid_count` grows |
| `access_until` | Pro is granted while this is in the future. Recomputed on every state change |
| `cancel_at_period_end`, `cancel_requested_at`, `cancelled_at`, `ended_at` | Cancellation |
| `last_event_at` / `last_synced_at` | Ordering guard for webhooks / time of last API pull |
| `open_slot` | `user_id` while open, `closed:<sub id>` otherwise — **unique** |
| `revision_id` | Optimistic concurrency (Beanie `use_revision`) |

Indexes: unique `provider_subscription_id`, unique `open_slot`, `(user_id, access_until)`,
`(user_id, created_at)`, `(status, access_until)`.

**One open subscription per user** is enforced by the database: `open_slot` equals the user id for open
states (`created, authenticated, active, pending, paused`), and the unique index rejects a second one. This is
used instead of a partial index so the same guarantee holds in the in-memory test database.

### `payments`

Unique `provider_payment_id`. `purpose` is `authorization` (trial/mandate auth, refunded by Razorpay) or
`charge` (a billing cycle). Status only moves up `created < failed < authorized < captured < refunded`
(late authorisation can lift a failed payment; nothing lowers one). Refund amount is tracked in
`amount_refunded_paise`.

### `billing_accounts`

One per user (unique `user_id`): `trial_consumed_at`, `trial_subscription_id`, `provider_customer_id`. Trial
consumption is an atomic conditional update (`trial_consumed_at == null`), so it happens exactly once.

### `billing_webhook_events`

Every verified delivery, unique by `event_id` (`X-Razorpay-Event-Id`). `status`: `processing, processed,
ignored, failed`, plus `attempts`, `result`, `last_error`. Deleted automatically after
`BILLING_WEBHOOK_RETENTION_DAYS` (90) by a TTL index.

## 4. Subscription lifecycle

```
                    checkout                     mandate authorised
   (none) ─────────────────────► created ─────────────────────────► authenticated
                                   │  │                                │  (trial running)
                 not paid by       │  │ cancel                        │ trial ends, first charge OK
                 expire_by         ▼  ▼                                ▼
                               expired cancelled                    active ◄──────────────┐
                                                                   │   │                 │ retry OK
                                                    renewal fails  │   │ cancel          │
                                                                   ▼   │ (cycle end)     │
                                                                pending ─────────────────┘
                                                                   │
                                                  retries exhausted▼
                                                                halted ── new checkout cancels it

   Final states: cancelled, completed, expired (nothing leaves them)
```

### Access rules (`compute_access_until`)

| Status | Pro access until |
| --- | --- |
| `authenticated`, `active` | `paid_through + grace` (trial: `trial_end + grace`) |
| `pending` | `paid_through + grace` — the unpaid cycle is **not** granted |
| `cancelled`, `completed` | `paid_through` (no grace) |
| `created`, `halted`, `paused`, `expired` | none |

`get_entitlement(user)` = the subscription with the latest `access_until` in the future, else Free.
The chat quota (`UsageService`) uses that plan's daily limit, so upgrading mid-day takes effect immediately.

### Ordering and idempotency rules (`lifecycle.apply_provider_state`)

Razorpay does not guarantee webhook order and redelivers on failure. The state machine therefore:

1. **Only moves forward** through `created → authenticated → running → final`. A late `authenticated` never
   overwrites `active`; nothing leaves `cancelled/completed/expired`.
2. Among running states (`active, pending, halted, paused`), a webhook **older** than the newest applied one
   is skipped. Entities pulled from the API are current by definition and always apply.
3. `paid_through` advances only when `paid_count` increases, using `current_end` for `active` and
   `current_start` for `pending/halted` — so an unpaid renewal never extends access.

Every write re-reads the document and saves with a revision check, retrying on conflict, so a webhook and
an API request updating the same subscription concurrently never lose each other's changes.

## 5. Flows

### 5.1 Checkout (trial)

```
Browser                      Backend                                   Razorpay
  │ POST /billing/checkout    │                                           │
  │──────────────────────────►│ open subscription? reuse / reject         │
  │                           │ trial eligible → start_at = now + 7 days  │
  │                           │ POST /subscriptions (plan, start_at,      │
  │                           │      expire_by, notes.user_id)  ─────────►│
  │                           │ insert Subscription(created)              │
  │◄──────────────────────────│ {key_id, subscription_id, prefill, …}     │
  │ Razorpay Checkout.js (customer authorises mandate) ──────────────────►│
  │◄──────────────── {razorpay_payment_id, razorpay_subscription_id, razorpay_signature}
  │ POST /billing/checkout/verify                                         │
  │──────────────────────────►│ verify HMAC(payment_id|sub_id, key_secret)│
  │                           │ GET /subscriptions/{id} ─────────────────►│
  │                           │ apply → authenticated, consume trial      │
  │                           │ GET /payments/{id} → record payment       │
  │◄──────────────────────────│ billing status (plan = pro, is_trial)     │
  │                           │◄──── webhook subscription.authenticated ──│ (no-op: already applied)
```

- Calling checkout again while a `created` checkout is still valid returns **the same** subscription (the
  customer closed the payment window and retried). An expired one is cancelled and replaced.
- Two parallel checkouts: both may reach Razorpay, but only one insert wins the `open_slot` index; the loser
  cancels its Razorpay subscription and returns `409 checkout_in_progress`.
- Halted subscriptions of the user are cancelled at Razorpay before a new checkout.
- `expire_by` = now + `BILLING_CHECKOUT_EXPIRE_MINUTES`; Razorpay expires unpaid checkouts after that.

### 5.2 Trial end and renewals

Razorpay charges automatically. `subscription.charged` (with the payment) → `active`, `paid_count + 1`,
`paid_through = current_end`, payment recorded, receipt email.

### 5.3 Failed renewal

`subscription.pending` → access continues for the grace window, "payment failed" email. Razorpay retries;
success → `subscription.charged` → `active`. All retries fail → `subscription.halted` → Free, email.

### 5.4 Cancellation (`POST /billing/subscription/cancel`)

| Current status | Razorpay call | Result |
| --- | --- | --- |
| `active` | cancel at cycle end | stays `active` with `cancel_at_period_end=true`; `subscription.cancelled` arrives at cycle end |
| `authenticated` (trial) | cancel now | `cancelled`, Pro until `trial_end`, never charged |
| `pending`, `paused` | cancel now | `cancelled`, retries stop, access until the paid period |

Calling cancel twice is harmless. If Razorpay says the subscription is already cancelled, the backend pulls
the current state and settles from it.

## 6. API

Base prefix `/api/v1`. Errors are `{"detail": "...", "code": "..."}` like the rest of the API.

### Customer

| Method & path | Auth | Purpose |
| --- | --- | --- |
| `GET /billing/plans` | public | Pricing: both plans, features, trial days, `billing_enabled` |
| `GET /billing/me` | customer | Effective plan, subscription, `trial_eligible`, `can_checkout`, `can_cancel` |
| `POST /billing/checkout` | customer | Start (or resume) a checkout. Body `{"plan_code": "pro"}` → `201` |
| `POST /billing/checkout/verify` | customer | Confirm Checkout result; returns billing status |
| `POST /billing/subscription/cancel` | customer | Cancel (see 5.4); returns billing status |
| `GET /billing/payments?page=&page_size=` | customer | Payment history |

`POST /billing/checkout` response:

```json
{
  "key_id": "rzp_live_xxx",
  "subscription_id": "sub_Nxxxxxxxx",
  "plan": {"code": "pro", "name": "Pro", "amount_paise": 10000, "currency": "INR", "trial_days": 7, "...": "..."},
  "amount_paise": 10000,
  "currency": "INR",
  "is_trial": true,
  "trial_end": "2026-11-03T10:22:47Z",
  "starts_at": null,
  "expires_at": "2026-10-27T11:22:47Z",
  "checkout_url": "https://rzp.io/i/xxxx",
  "name": "StudySearch AI",
  "description": "Pro plan - monthly",
  "prefill": {"name": "Asha", "email": "asha@example.com"}
}
```

`GET /billing/me` response:

```json
{
  "plan": {"code": "pro", "daily_ai_question_limit": 500, "...": "..."},
  "is_trial": true,
  "access_until": "2026-11-05T10:22:47Z",
  "subscription": {"status": "authenticated", "trial_end": "...", "paid_through": "...",
                   "cancel_at_period_end": false, "...": "..."},
  "trial_eligible": false,
  "can_checkout": false,
  "can_cancel": true,
  "billing_enabled": true
}
```

Error codes clients act on:

| Code | HTTP | When |
| --- | --- | --- |
| `billing_unavailable` | 503 | Razorpay keys/plan not configured |
| `billing_customers_only` | 403 | Staff/admin tried to subscribe |
| `plan_not_purchasable` | 400 | Checkout for the Free plan |
| `subscription_exists` | 409 | Already has a running subscription |
| `checkout_in_progress` | 409 | Lost a race with a parallel checkout; retry |
| `invalid_payment_signature` | 400 | Checkout verify signature mismatch |
| `subscription_not_found` | 404 | Verify/cancel with nothing to act on |
| `payment_provider_error` | 502 | Razorpay rejected or was unreachable |
| `DAILY_AI_QUOTA_EXCEEDED` | 429 | Unchanged; `limit` now reflects the plan |

### Admin (`billing:read` for STAFF/ADMIN, `billing:manage` for ADMIN)

| Method & path | Permission | Purpose |
| --- | --- | --- |
| `GET /admin/billing/subscriptions?status=&user_id=` | read | List subscriptions |
| `GET /admin/billing/subscriptions/{id}` | read | One subscription (local id or `sub_…`) |
| `POST /admin/billing/subscriptions/{id}/sync` | manage | Pull state from Razorpay now |
| `POST /admin/billing/reconcile` | manage | Run a reconcile pass now |
| `GET /admin/billing/webhook-events?status=&event_type=` | read | Webhook log |
| `POST /admin/billing/webhook-events/{event_id}/replay` | manage | Re-process a stored event |

### Webhook

`POST /billing/webhooks/razorpay` (not in OpenAPI, exempt from the IP rate limiter, authenticated by signature).

| Response | Meaning |
| --- | --- |
| `200 {"status": "processed"}` | Applied |
| `200 {"status": "ignored"}` | Valid but not ours / not handled (stored with the reason) |
| `200 {"status": "duplicate"}` | Already processed, or being processed by a parallel delivery |
| `400 invalid_webhook_signature` | Signature mismatch — nothing stored |
| `500 webhook_failed` | Processing error — stored as `failed`; Razorpay retries |

## 7. Frontend integration

```html
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
```

```ts
const session = await api.post("/billing/checkout", { plan_code: "pro" });
const rzp = new Razorpay({
  key: session.key_id,
  subscription_id: session.subscription_id,
  name: session.name,
  description: session.description,
  prefill: session.prefill,
  theme: { color: "#0891b2" },
  handler: async (result) => {
    // result = { razorpay_payment_id, razorpay_subscription_id, razorpay_signature }
    const billing = await api.post("/billing/checkout/verify", result);
    showPlan(billing); // plan.code === "pro"
  },
  modal: { ondismiss: () => { /* calling checkout again resumes the same subscription */ } },
});
rzp.on("payment.failed", (e) => showError(e.error.description));
rzp.open();
```

- Never decide access in the browser; always read `GET /billing/me` (and `GET /usage/me` for the quota).
- If verify fails because of a network error, the webhook still activates the plan; poll `GET /billing/me`.
- Show `subscription.cancel_at_period_end` and `access_until` on the billing page ("Pro until 3 Nov").
- `checkout_url` is Razorpay's hosted page for the same subscription, for clients that cannot run Checkout.js.

### Web app implementation (`frontend/`)

| Path | Purpose |
| --- | --- |
| `lib/billing/api.ts`, `types.ts` | Typed client for every customer and admin billing endpoint |
| `lib/billing/razorpay.ts` | Loads Checkout.js once (retries after a failed load) and wraps it in a promise |
| `lib/billing/use-checkout.ts` | Checkout state machine: session → Razorpay → verify → poll `/billing/me` if verify can't be reached |
| `lib/billing/format.ts` | Money/date formatting and the status copy shown for every subscription state |
| `app/pricing` | Public pricing page; signed-in customers check out in place, guests sign in and land on `/billing?upgrade=1` |
| `app/billing` | Customer billing page: current plan, usage, upgrade, cancel, subscription details, payment history |
| `app/admin/billing` | Admin console: subscriptions (filter, details, sync), reconcile, webhook log with replay |

## 8. Webhooks

### Events to enable in the Razorpay dashboard

`subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`,
`subscription.halted`, `subscription.cancelled`, `subscription.completed`, `subscription.paused`,
`subscription.resumed`, `subscription.updated`, `payment.authorized`, `payment.captured`, `payment.failed`,
`refund.created`, `refund.processed`, `refund.failed`.

Any other event is acknowledged and stored as `ignored`.

### Pipeline (`services/billing/webhooks.py`)

1. **Verify** `X-Razorpay-Signature` = hex HMAC-SHA256 of the **raw body** with `RAZORPAY_WEBHOOK_SECRET`
   (constant-time compare). Invalid → `400`, nothing stored.
2. **Claim** by inserting a `WebhookEvent` keyed by `X-Razorpay-Event-Id` (unique index).
   - Already `processed`/`ignored` → `duplicate`.
   - `processing` less than 5 minutes ago → `duplicate` (a parallel delivery has it).
   - `failed`, or `processing` for longer (crashed worker) → re-claimed with a compare-and-set on `attempts`.
3. **Dispatch**:
   - `subscription.*` → apply the subscription entity (ordering rules above); if a payment is attached
     (`subscription.charged`) record it and send the receipt.
   - `payment.*` → find the subscription via our payment record, then the entity, then its invoice
     (`GET /invoices/{id}`) → record the payment.
   - `refund.*` → update the payment's refund status and amount.
4. **Finish**: `processed`/`ignored` with a result note, or `failed` with the error and HTTP 500 so Razorpay
   retries. Every handler is idempotent, so retries and admin replays are always safe.

Emails go out only on an actual state change (a transition, or a payment newly captured), so redeliveries
never send duplicates.

## 9. Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `RAZORPAY_KEY_ID` | — | `rzp_test_…` / `rzp_live_…` |
| `RAZORPAY_KEY_SECRET` | — | Secret; also signs checkout results |
| `RAZORPAY_WEBHOOK_SECRET` | — | Secret set on the dashboard webhook |
| `RAZORPAY_PRO_PLAN_ID` | — | From `python -m app.cli billing-create-plan` |
| `BILLING_PRO_AMOUNT_PAISE` | `10000` | Must match the Razorpay plan amount |
| `BILLING_TRIAL_DAYS` | `7` | `0` disables trials |
| `BILLING_GRACE_HOURS` | `48` | Access buffer around renewals/retries |
| `BILLING_CHECKOUT_EXPIRE_MINUTES` | `60` | Razorpay `expire_by` for unpaid checkouts |
| `BILLING_SUBSCRIPTION_TOTAL_COUNT` | `120` | Cycles before Razorpay completes the subscription |
| `BILLING_RECONCILE_INTERVAL_MINUTES` | `30` | Worker interval |
| `BILLING_WEBHOOK_RETENTION_DAYS` | `90` | Webhook log TTL |
| `PRO_DAILY_AI_QUESTION_LIMIT` | `500` | Pro quota (Free uses `DAILY_AI_QUESTION_LIMIT`) |

Billing is **disabled** (endpoints return `503 billing_unavailable`, `/billing/plans` reports
`billing_enabled: false`) until key, secret, webhook secret and plan id are all set. Setting only some of the
three secrets fails startup. Test keys in production log a warning.

## 10. Setup

1. Razorpay Dashboard → **Settings → API Keys** → generate keys (start in **Test Mode**). Enable
   **Subscriptions** on the account.
2. Put `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `backend/.env`, then run once per mode (from `backend/`):
   ```bash
   python -m app.cli billing-create-plan
   # Created Razorpay plan for 100.00 INR/month.
   # RAZORPAY_PRO_PLAN_ID=plan_XXXXXXXX
   ```
   Test and live mode have separate plans; changing the price means creating a new plan
   (Razorpay plans are immutable) and updating both `BILLING_PRO_AMOUNT_PAISE` and `RAZORPAY_PRO_PLAN_ID`.
   Existing subscribers stay on their old plan.
3. Dashboard → **Settings → Webhooks** → add `https://<api-host>/api/v1/billing/webhooks/razorpay`, choose a
   strong secret (`RAZORPAY_WEBHOOK_SECRET`), and enable the events in section 8.
4. Production: the `billing-worker` service in `docker-compose.prod.yml` runs the reconcile loop. Run it as a
   single replica.
5. Local webhook testing: expose the API with a tunnel (for example `ngrok http 8000`) and point a test-mode
   webhook at it. Use Razorpay's test cards/UPI IDs to complete checkout.

## 11. Operations runbook

| Symptom | Check | Fix |
| --- | --- | --- |
| Customer paid but still Free | `GET /admin/billing/subscriptions?user_id=…` | `POST …/subscriptions/{id}/sync` |
| Many `failed` webhook events | `GET /admin/billing/webhook-events?status=failed` → `last_error` | Fix the cause, then `…/replay` (Razorpay also retries for 24h) |
| Webhooks rejected with 400 | Signature mismatch | `RAZORPAY_WEBHOOK_SECRET` must equal the dashboard secret |
| Event `ignored` with "needs review" | A halted subscription was reactivated while a newer one is open | Cancel one of them in the Razorpay dashboard, then sync |
| Refund requested | Refund from the Razorpay dashboard | `refund.*` webhooks update the payment automatically. Cancel the subscription too if access should stop |
| Razorpay outage | Checkout returns 502 | Nothing to repair: existing access is time-based; reconcile catches up |

Audit log actions: `billing.checkout.created`, `billing.checkout.verified`,
`billing.checkout.signature_invalid`, `billing.subscription.<status>`, `billing.subscription.cancel_requested`.

## 12. Security

- Webhooks and checkout results are accepted **only** with a valid HMAC; comparisons are constant-time.
- The browser never decides price or plan: the amount comes from the Razorpay plan; the browser only receives
  a subscription id created server-side for the signed-in user. Verify checks that the subscription belongs to
  that user before anything else.
- Secrets live only in environment variables; `key_id` is the only Razorpay value sent to clients.
- Checkout, verify and cancel are rate-limited per user. The webhook skips the IP limiter (Razorpay sends
  bursts from few IPs) because it is authenticated by signature.
- Card and UPI details never touch our servers (Razorpay Checkout is PCI-DSS compliant). Stored webhook payloads
  may contain customer email/phone and expire after the retention period.

## 13. Tests

```bash
cd backend
pytest -m billing        # state machine, signatures and end-to-end flows
pytest                   # full suite
```

- `backend/tests/unit/billing/test_lifecycle.py` — every access and ordering rule, both signature schemes.
- `backend/tests/integration/test_billing_flows.py` — against an in-memory fake of the Razorpay API: trial checkout,
  checkout reuse, verify (good/bad signature), charge, cancel at cycle end, re-subscribe with scheduled start,
  cancel during trial, no-trial immediate charge, pending → halted, forged/duplicate/unknown webhooks, failed
  webhook retried, refunds, one-open-subscription rule, expired checkout replacement, role guards, admin APIs.

## 14. Known limits

- One paid plan, so there is no upgrade/downgrade or proration.
- Undoing a cancel-at-cycle-end is not offered (Razorpay has no "resume"); the customer can subscribe again
  after the period, and is not charged twice.
- GST invoices are Razorpay's (enable them in the dashboard if needed); the app keeps payment records only.
