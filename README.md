# StudySearch AI

**An NCERT-grounded AI tutor for Indian school students, in English, Hindi and Hinglish.**

Students ask questions in their own words and get answers built only from their NCERT textbooks, with the
source passage behind every claim. Any answer can be turned into a narrated, animated explanation. Staff review
answer quality, admins run the platform, and a Razorpay subscription unlocks more daily questions.

> **Core principle:** the AI explains from trusted textbook content; it never invents the curriculum. When the
> textbooks don't answer a question, the tutor says so instead of guessing.

---

## Contents

1. [What it does](#1-what-it-does)
2. [Architecture](#2-architecture)
3. [How it works: the main flows](#3-how-it-works-the-main-flows)
4. [Data model](#4-data-model)
5. [Repository structure](#5-repository-structure)
6. [API reference](#6-api-reference)
7. [Web app routes](#7-web-app-routes)
8. [Local development](#8-local-development)
9. [Configuration](#9-configuration)
10. [Command-line tools](#10-command-line-tools)
11. [Testing](#11-testing)
12. [Production deployment](#12-production-deployment)
13. [Operations](#13-operations)
14. [Security model](#14-security-model)
15. [Engineering principles](#15-engineering-principles)
16. [Known limitations](#16-known-limitations)
17. [Further documentation](#17-further-documentation)

---

## 1. What it does

### For students (CUSTOMER)

| Feature | What the student gets |
| --- | --- |
| **AI tutor chat** | Streaming answers grounded in NCERT passages, with numbered citations (`[1]`) that open the exact passage, chapter and page. Live progress: *understanding → searching → checking → writing*. |
| **Three languages** | English, Hindi (Devanagari) and Hinglish. A Hindi question can be answered from an English-medium book and vice versa. |
| **Honest abstention** | If no textbook passage supports an answer, the tutor says it could not find it in NCERT rather than answering from general knowledge. |
| **Animated explanations** | One tap turns a grounded answer into a 3–7 scene animated explainer with voice narration, karaoke captions, chapter/page sources per scene and a quiz at the end. |
| **Learning dashboard** | Day streak, 12-week activity heatmap, questions per day, chapters explored (with a one-tap "Revise"), recent chats and today's question allowance. |
| **Plans** | Free plan (50 questions/day by default) or Pro via Razorpay (500/day, ₹100/month, 7-day free trial once per customer). |
| **Account** | Email sign-up with a one-time code, password reset by code, session list with remote sign-out. |
| **Related videos** | "Watch related videos" under an answer shows educational YouTube lessons in an in-app player (supplementary; never the tutoring source; no quota used). |
| **Mistake detector** | Upload a photo or PDF of a written answer (maths, science, diagrams, any subject). Mistakes are pinned on the page; calculations and chemical equations are proven by a maths engine; hint → correction → practice. 3 checks/day Free, 25 Pro. |
| **Rate answers** | 👍 / 👎 on every answer; a 👎 asks for a one-tap reason that staff see in their review queue. Ratings are remembered. |

### For staff (STAFF)

| Feature | Purpose |
| --- | --- |
| **Quality overview** | Questions, active learners, share of grounded answers (with change vs. the previous period), average answer time, learners at their daily limit, answers per day by evidence, language mix, most-asked chapters, failed book ingestions. |
| **Review queue** | Every answer a student rated "not helpful", with the question, the full answer, its sources and the student's reason. Staff resolve or dismiss with a note (audited). Re-rated answers return to the queue. |
| **Learners** | Search learners, rank by activity, see plan, questions (7/30 days) and last activity. Conversations stay private. |

### For administrators (ADMIN)

| Feature | Purpose |
| --- | --- |
| **Control-center dashboard** | MRR, annual run-rate, revenue collected (net of refunds), subscriber mix, conversion, ARPU, sign-ups, AI usage, answer quality, knowledge-base status, a "needs attention" queue and live MongoDB/Redis/Qdrant health — each with 7/30/90-day comparison. |
| **Users** | Search and filter all accounts, change role/status, create staff and admins, revoke sessions. |
| **Billing** | Subscriptions with customer names and search, Razorpay sync, reconcile, webhook delivery log with replay. |
| **NCERT library** | Add books, upload PDFs, activate/deactivate books, and watch ingestion jobs live with progress, errors, retry and cancel. |
| **Audit log** | Day-grouped timeline of sign-ins, security events, admin and billing actions, with details. |

Admins hold every staff permission and can open the staff workspace.

---

## 2. Architecture

```text
                        Browser (Next.js web app)
                                 │  HTTPS · JSON · Server-Sent Events
                                 ▼
                       ┌───────────────────┐
                       │      Nginx        │  TLS, routing (production)
                       └────────┬──────────┘
                    /api/*      │       /*
              ┌─────────────────┴──────────────────┐
              ▼                                    ▼
     ┌─────────────────┐                  ┌─────────────────┐
     │ FastAPI backend │                  │ Next.js server  │
     │  (async, REST)  │                  │  (static pages) │
     └───────┬─────────┘                  └─────────────────┘
             │
   ┌─────────┼──────────────┬───────────────────┐
   ▼         ▼              ▼                   ▼
┌───────┐ ┌───────┐   ┌──────────┐      External services
│MongoDB│ │ Redis │   │  Qdrant  │      ├─ OpenAI (chat + embeddings)
│ truth │ │ quota │   │ vectors  │      ├─ Razorpay (subscriptions)
│       │ │ limits│   │          │      ├─ YouTube Data API
└───▲───┘ │ queue │   └────▲─────┘      └─ SMTP (email)
    │     └───▲───┘        │
    │         │            │
┌───┴─────────┴────────────┴───┐   ┌──────────────────────────┐
│ NCERT ingestion worker       │   │ Billing worker           │
│ PDF → chunks → embeddings    │   │ periodic Razorpay        │
│ → verified, published index  │   │ reconcile                │
└──────────────────────────────┘   └──────────────────────────┘
```

| Component | Role |
| --- | --- |
| **MongoDB** (Beanie ODM) | Source of truth: users, sessions, NCERT books/documents/chunks, chats, explainers, usage, billing, audit log. |
| **Qdrant** | Vector index over NCERT child chunks. An index of MongoDB content, never the authority. |
| **Redis** | Daily AI quota (atomic counters), rate limiting, the ingestion job queue, YouTube cache. |
| **Ingestion worker** | Parses, chunks, embeds and publishes NCERT PDFs outside the request path. |
| **Billing worker** | Re-syncs open subscriptions with Razorpay so a missed webhook never strands a customer. |

### Technology stack

| Layer | Technology |
| --- | --- |
| Backend | Python 3.13, FastAPI, Pydantic v2, Beanie (MongoDB ODM), httpx |
| AI | OpenAI chat models (GPT-4o family and GPT-5/o-series supported) and embeddings |
| Retrieval | Qdrant (dense) + MongoDB text index (lexical), fused with Reciprocal Rank Fusion |
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, framer-motion, lucide-react |
| Charts | Hand-built SVG charts (no chart library), validated colour palette |
| Payments | Razorpay Subscriptions (checkout.js, webhooks, REST via httpx) |
| Infrastructure | Docker Compose, Nginx, Redis 7, MongoDB 8, Qdrant |

---

## 3. How it works: the main flows

### 3.1 Sign-up and sign-in

```text
Register (email, password, name) ─► 6-digit code emailed ─► verify ─► signed in
Sign in ─► access token (JWT, 15 min, kept in memory) + refresh token (HttpOnly cookie, 30 days)
Every request ─► Authorization: Bearer <access> ─► user & session re-checked in MongoDB
Access expired ─► POST /auth/refresh ─► refresh token rotated (reuse of an old one revokes the session family)
```

* Passwords are hashed with Argon2. Codes are HMAC-hashed, expire in 10 minutes and allow 5 attempts.
* Repeated failed sign-ins lock the account temporarily. Errors never reveal whether an email is registered.
* Public sign-up only ever creates CUSTOMER accounts. Staff and admins are created by an admin and must replace
  their temporary password first.
* Roles are resolved from the database on every request; a role in the token is informational only.

### 3.2 Getting NCERT books into the system

```text
Admin uploads a PDF for a book
  └─► validation (type, size) + SHA-256 de-duplication
  └─► NCERTDocument + IngestionJob (PENDING) ─► Redis queue
Ingestion worker
  1. claims the job atomically (PENDING → PROCESSING; two workers never run the same job)
  2. extracts text (pypdf), normalises Unicode, joins hyphenated words, removes repeated headers/footers;
     rejects scanned PDFs with no text layer
  3. detects chapters and numbered sections
  4. sentence-aware chunking (Hindi "।" aware): parent passages (context) and child chunks (search units),
     each with heading path and page range
  5. writes chunks to MongoDB as INACTIVE (invisible to students)
  6. embeds child chunks with book/chapter context → Qdrant points (also hidden)
  7. verifies Qdrant point count == MongoDB child count
  8. publishes: Qdrant points active, then MongoDB chunks ACTIVE, job COMPLETED
```

Visibility is the commit point between the two stores: a failed or half-finished job is never searchable,
and is cleaned up. Stalled jobs (crashed worker) are re-queued automatically. Details: [`docs/rag.md`](docs/rag.md).

### 3.3 Asking a question (grounded RAG)

```text
Student question (+ recent chat history)
  │
  ├─ Quota: reserve 1 question atomically in Redis (429 when today's plan limit is used up)
  │
  ├─ understanding ─ 1 LLM call: language, intent, stand-alone question, search query
  ├─ searching ───── embed query → dense search (Qdrant) + lexical search (MongoDB text index)
  │                  → Reciprocal Rank Fusion → expand to parent passages → de-duplicate → token budget
  ├─ checking ────── 1 LLM call grades the evidence; weak evidence → one retry with a wider search
  │                  (at most RAG_MAX_ITERATIONS rounds; the agent is bounded, never open-ended)
  ├─ writing ─────── 1 streamed LLM call answers the ORIGINAL question in the student's language,
  │                  using only numbered evidence passages placed in the user turn as untrusted data
  │                  → no support found → localised "not found in NCERT" answer
  └─ validate ────── citation numbers that don't match a passage are removed; only cited passages are
                     returned; grounded = evidence passed the grade AND the answer cites a passage
  │
  ├─ Save assistant message (answer, citations, grounded flag, internal diagnostics)
  └─ Usage completed — or refunded exactly once if the AI call failed or the student pressed Stop
```

The web app receives this as **Server-Sent Events** from `POST /chat/sessions/{id}/messages/stream`:

| Event | Payload | When |
| --- | --- | --- |
| `start` | `{session_id}` | immediately |
| `stage` | `{stage, attempt?, passages?}` | each pipeline step above |
| `token` | `{text}` | while the answer is generated |
| `done` | `{user_message, assistant_message, quota, latency_ms}` | final, citation-checked answer |
| `error` | `{status_code, detail, code?}` | quota, rate limit or failure |

### 3.4 Animated explanations

```text
Student taps "Explain with animation" under a grounded answer
  └─ POST /chat/messages/{id}/explainer
       ├─ already made? → return it (free replay)
       ├─ no NCERT sources on the answer? → 409 explainer_unavailable
       ├─ claim the generation slot (unique index = lock; concurrent request → 409 explainer_in_progress)
       ├─ reserve 1 AI question
       ├─ LLM writes a STORYBOARD from the question, answer and cited passages (no new facts allowed)
       │     3–7 scenes, each = heading + narration + ONE semantic visual:
       │     steps · cycle · compare · equation · breakdown · timeline · quantities · keyfact
       ├─ validated against a strict schema; one repair round on validation errors
       ├─ success → saved in message_explainers, usage completed
       └─ failure → usage refunded, 503 explainer_failed
Web app player animates the storyboard
```

The model decides **what** to show; the web app decides **how** it looks. No model output is ever rendered as
markup or executed. The player is time-driven (pause truly freezes, scenes replay exactly), narrates with the
browser's speech engine in an Indian English or Hindi voice when available, highlights captions word by word,
cites chapter and page per scene, and ends with a recap and a quiz. Details: [`docs/explainers.md`](docs/explainers.md).

### 3.4b Mistake detector

Photos/PDF → resized, EXIF-stripped pages → **one vision call** transcribes the sheet exactly as written
(with step positions) → **free deterministic checks** (SymPy arithmetic and algebra, chemical-equation
balancing, NCERT lexical search) → **one text-only call** solves each question independently, then reviews
the student's working → merge: proven mistakes are marked verified, contradicted AI claims are dropped,
missed wrong lines are added. Runs as a background task in the API (no extra worker); identical re-uploads are
free. Details: [`docs/mistake-detector.md`](docs/mistake-detector.md).

### 3.5 Daily quota and plans

* Each customer has a daily allowance (UTC day) from their plan: Free `DAILY_AI_QUESTION_LIMIT` (50),
  Pro `PRO_DAILY_AI_QUESTION_LIMIT` (500). Upgrading raises the limit immediately.
* Redis is the enforcement layer (an atomic Lua script); MongoDB keeps a durable record per question
  (`ai_usage`) and per day (`daily_user_usage`).
* Failed or cancelled AI calls are refunded exactly once. Staff and admins have no quota.
* Chat answers and explainer generations each cost one question; replays, history and dashboards are free.

### 3.6 Payments (Razorpay subscriptions)

```text
Pricing page ─► POST /billing/checkout ─► Razorpay subscription (trial if eligible)
             ─► Razorpay checkout.js (card / UPI AutoPay mandate)
             ─► POST /billing/checkout/verify (signature check, immediate state pull) ─► Pro active
Afterwards, three paths keep state correct — all funnel into one function:
  • webhooks (signature-verified, de-duplicated by event id, replayable)
  • checkout verification (instant access without waiting for a webhook)
  • billing worker reconcile (catches missed webhooks near period boundaries)
```

Trial once per customer · cancel in trial = never charged · cancel a paid month = Pro until period end ·
failed renewal = 48-hour grace, then halted → Free · resubscribing while access remains never double-charges.
Money is stored as integer paise. Full rules and runbook: [`docs/payments.md`](docs/payments.md).

### 3.7 Quality loop (students → staff)

```text
Student rates an answer 👎 (optional reason) ─► MessageFeedback
  └─► appears in the staff review queue (question + answer + sources + reason)
        └─► staff resolve (something needed fixing) or dismiss (answer was fine), with a note → audit log
              └─► the student rates again → item reopens
```

### 3.8 Dashboards

All dashboard numbers are computed live with MongoDB aggregation pipelines (run concurrently, bounded by date
range), using UTC days. Every range figure is compared with the same-length range before it. Metric
definitions: [`docs/admin-dashboard.md`](docs/admin-dashboard.md).

| Dashboard | Endpoint | Refresh |
| --- | --- | --- |
| Admin | `GET /admin/dashboard?range=7d\|30d\|90d` | every 60 s while visible |
| Staff | `GET /staff/overview?range=7d\|30d` | on demand |
| Student | `GET /usage/insights` | on page load |

---

## 4. Data model

MongoDB collections (Beanie documents in `backend/app/models/`):

| Collection | Holds | Notes |
| --- | --- | --- |
| `users` | accounts, role, status, verification, lockout | unique email |
| `user_sessions`, `refresh_tokens` | sign-in sessions and rotating refresh tokens | revocable per session or all |
| `one_time_codes`, `password_reset_tokens` | email codes, reset tokens | hashed, TTL-bounded |
| `audit_logs` | security, admin, staff and billing events | append-only |
| `ncert_books`, `ncert_chapters`, `ncert_sections` | curriculum structure | unique (code, version) |
| `ncert_documents` | uploaded PDFs, versions, ingestion status | SHA-256 de-duplication |
| `ncert_chunks` | parent + child chunks with heading path, pages, status | text index for lexical search |
| `ingestion_jobs` | queue state, progress, attempts, errors | atomic claim |
| `chat_sessions`, `chat_messages` | conversations, answers, citations, diagnostics | diagnostics never sent to students |
| `message_feedback` | ratings + staff review resolution | one rating per user per message |
| `message_explainers` | animated storyboards per answer | unique per answer (the generation lock) |
| `ai_usage`, `daily_user_usage` | per-question and per-day usage | refunds tracked |
| `billing_accounts`, `subscriptions`, `payments`, `billing_webhook_events` | Razorpay state | paise integers; webhook TTL |

Qdrant holds one point per NCERT **child** chunk (id derived from the chunk id, so writes are idempotent) with a
payload for filtering (status, class, subject, book, chapter) and citations.

---

## 5. Repository structure

```text
StudySearch-AI/
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   ├── dependencies.py      # current user, require_permission, client info
│   │   │   └── routes/              # thin routers: auth, me, chat, usage, staff, admin, billing, ncert, …
│   │   ├── core/                    # config, database, redis, qdrant, security, permissions, rate limit,
│   │   │                            # logging, OpenAI client helpers, retries, errors, clock, language
│   │   ├── models/                  # Beanie documents (auth, ncert, chat, usage, billing)
│   │   ├── schemas/                 # request/response models (admin, staff, insights, chat, billing, …)
│   │   ├── services/                # use cases
│   │   │   ├── auth/                #   sign-in, sessions, codes, passwords
│   │   │   ├── billing/             #   plans, entitlements, lifecycle, subscriptions, webhooks, Razorpay
│   │   │   ├── chat.py              #   send message, feedback
│   │   │   ├── explainers.py        #   animated explainers: claim, charge, generate, cache
│   │   │   ├── usage.py             #   daily quota (Redis + MongoDB)
│   │   │   ├── analytics.py         #   shared windowing and aggregation helpers
│   │   │   ├── admin_dashboard.py   #   admin metrics
│   │   │   ├── staff.py             #   staff overview, review queue, learners
│   │   │   ├── learning_insights.py #   student dashboard
│   │   │   └── users.py, audit.py, email*.py
│   │   ├── agents/                  # bounded RAG orchestrator, analysis and grading calls, prompts
│   │   ├── rag/                     # retrieval (dense + lexical + RRF), context, generation, evaluation
│   │   ├── ingestion/               # PDF extraction, structure, chunking, processor, visibility
│   │   ├── embeddings/              # OpenAI embeddings, contextual chunk text, Qdrant indexing
│   │   ├── animation/               # explainer storyboard schema + generator (and legacy scene specs)
│   │   ├── youtube/                 # video recommendations
│   │   ├── workers/                 # ncert_ingestion_worker.py, billing_worker.py
│   │   ├── cli.py                   # operational commands (see §10)
│   │   └── main.py                  # app factory, middleware, routers
│   ├── tests/
│   │   ├── unit/                    # by domain: auth, billing, rag, ncert, animation, quota, security, …
│   │   └── integration/             # API flows against in-memory MongoDB (mongomock)
│   ├── evaluation/                  # labelled RAG evaluation set template + guide
│   ├── .env.example                 # development configuration (commented)
│   ├── .env.prod.example            # production configuration ([REQUIRED] markers)
│   ├── requirements.txt, requirements-dev.txt
│   └── Dockerfile, Dockerfile.prod, Dockerfile.worker.prod
│
├── frontend/
│   ├── app/                         # routes (see §7)
│   ├── components/
│   │   ├── chat/                    # tutor UI: sidebar, messages, composer, sources, markdown
│   │   ├── explainer/               # animated explainer: player, visuals, narration, quiz, launcher
│   │   ├── learner/                 # student dashboard
│   │   ├── staff/                   # staff shell, review card
│   │   ├── admin/                   # admin shell, dashboard sections
│   │   ├── charts/                  # trend, stacked bars, donut, sparkline, activity heatmap
│   │   ├── dashboard/               # shared panels, stat tiles, avatars
│   │   ├── billing/                 # pricing, checkout, plan cards, usage ring
│   │   ├── layout/, auth/, marketing/, ui/
│   ├── lib/                         # API client (+SSE) and per-domain modules:
│   │                                # auth, chat, explainer, usage, staff, admin, billing, hooks
│   └── .env.example
│
├── deploy/nginx/                    # production edge configuration
├── docs/                            # detailed documentation (see §17)
├── docker-compose.yml               # development infrastructure
└── docker-compose.prod.yml          # production stack
```

**Layering rule:** routes → services → models. Routes handle auth, rate limits and response mapping only;
services hold the logic and never build HTTP responses; external providers are reached only from services.

---

## 6. API reference

Base path `/api/v1`. Interactive docs at `/docs` in development (disabled in production). Errors return
`{"detail": "...", "code": "..."}`; clients branch on `code`.

<details>
<summary><b>Health</b></summary>

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | liveness |
| GET | `/health/ready` | checks MongoDB, Redis, Qdrant |
</details>

<details>
<summary><b>Authentication and profile</b></summary>

| Method | Path |
| --- | --- |
| POST | `/auth/register`, `/auth/email/verify`, `/auth/otp/send` |
| POST | `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/logout-all` |
| GET | `/auth/me`, `/auth/sessions` |
| DELETE | `/auth/sessions/{session_id}` |
| POST | `/auth/password/forgot`, `/auth/password/verify-code`, `/auth/password/reset`, `/auth/password/change` |
| GET / PATCH | `/users/me` |
</details>

<details>
<summary><b>Chat and explainers</b></summary>

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/chat/languages` | supported languages |
| POST / GET | `/chat/sessions` | create / list own sessions |
| PATCH | `/chat/sessions/{id}` | rename, archive, language |
| GET | `/chat/sessions/{id}/messages` | history (`has_explainer` and your own `feedback` per answer) |
| POST | `/chat/sessions/{id}/messages` | ask (non-streaming) |
| POST | `/chat/sessions/{id}/messages/stream` | ask (SSE, see §3.3) |
| POST | `/chat/messages/{id}/feedback` | 👍 / 👎 with optional `reason` and `comment` |
| POST | `/chat/messages/{id}/explainer` | make animated explainer (1 question) or return saved one |
| GET | `/chat/messages/{id}/explainer` | free replay |
</details>

<details>
<summary><b>Usage and student insights</b></summary>

| Method | Path |
| --- | --- |
| GET | `/usage/me` (today's used / limit / remaining / reset) |
| GET | `/usage/history` |
| GET | `/usage/insights` (streak, activity, chapters, recent chats) |
</details>

<details>
<summary><b>Billing</b></summary>

| Method | Path | Who |
| --- | --- | --- |
| GET | `/billing/plans` | public |
| GET | `/billing/me`, `/billing/payments` | customer |
| POST | `/billing/checkout`, `/billing/checkout/verify`, `/billing/subscription/cancel` | customer |
| POST | `/billing/webhooks/razorpay` | Razorpay (signature-verified) |
| GET | `/admin/billing/subscriptions` (`status`, `user_id`, `q`), `/admin/billing/subscriptions/{id}` | `billing:read` |
| POST | `/admin/billing/subscriptions/{id}/sync`, `/admin/billing/reconcile` | `billing:manage` |
| GET / POST | `/admin/billing/webhook-events`, `/admin/billing/webhook-events/{event_id}/replay` | read / manage |
</details>

<details>
<summary><b>Staff</b> (STAFF and ADMIN)</summary>

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/staff/overview?range=7d\|30d` | `reports:read` |
| GET | `/staff/reviews?status=open\|resolved\|dismissed\|all` | `reports:read` |
| POST | `/staff/reviews/{feedback_id}` `{resolution, note?}` | `reviews:manage` |
| GET | `/staff/learners?q=&sort=recent\|active` | `users:read` |
| GET | `/staff/access-check`, `/staff/users` | — |
</details>

<details>
<summary><b>Admin</b></summary>

| Method | Path |
| --- | --- |
| GET | `/admin/dashboard?range=7d\|30d\|90d` |
| GET | `/admin/users?q=&role=&status=` |
| POST | `/admin/staff` |
| PATCH | `/admin/users/{id}` |
| POST | `/admin/users/{id}/sessions/revoke` |
| DELETE | `/admin/sessions/{session_id}` |
| GET | `/admin/audit-logs?action=&actor_user_id=&target_id=` (`action` is a prefix, e.g. `billing.`) |
| GET / POST / PATCH | `/admin/ncert/books`, `/admin/ncert/books/{id}` |
| POST | `/admin/ncert/ingestion/books/{book_id}/documents` (multipart `file`; 415 non-PDF, 413 too large, 409 duplicate) |
| GET | `/admin/ncert/ingestion/jobs?book_id=&status=` (list, with book and file names) |
| GET / POST | `/admin/ncert/ingestion/jobs/{id}`, `…/retry`, `…/cancel` |
</details>

<details>
<summary><b>Other</b></summary>

| Method | Path |
| --- | --- |
| POST | `/youtube/recommendations` (own rate limit, 15-min cache; does not use AI quota) |
| GET | `/mistakes/allowance` · POST/GET `/mistakes/checks` · GET/DELETE `/mistakes/checks/{id}` · GET `.../pages/{n}` · POST `.../retry` · POST `.../findings/{fid}/feedback` (see [`docs/mistake-detector.md`](docs/mistake-detector.md)) |
| POST | `/animations/specifications` (legacy coordinate-based scene specs; admin-only because it is not quota-metered) |
</details>

### Permissions

| Permission | CUSTOMER | STAFF | ADMIN |
| --- | :-: | :-: | :-: |
| `chat:use`, `profile:read`, `profile:update` | ✓ | ✓ | ✓ |
| `users:read`, `content:read`, `reports:read`, `billing:read`, `reviews:manage` | | ✓ | ✓ |
| `users:manage`, `content:manage`, `reports:manage`, `system:read`, `system:manage`, `roles:manage`, `billing:manage` | | | ✓ |

---

## 7. Web app routes

| Route | Who | Page |
| --- | --- | --- |
| `/` | public | landing page |
| `/pricing` | public | plans and checkout |
| `/register`, `/verify-email`, `/login`, `/forgot-password` | public | account flows |
| `/dashboard` | signed in | student learning dashboard + ask box |
| `/chat` (`?c=<session>`, `?q=<question>&lang=`) | signed in | AI tutor with animated explainers |
| `/check`, `/check/<id>` | signed in | mistake detector: upload, live check, pinned report, history |
| `/account`, `/account/password` | signed in | profile, sessions, password |
| `/billing` | customer | plan, usage, payment history, cancel |
| `/staff`, `/staff/queue`, `/staff/learners` | STAFF, ADMIN | staff workspace |
| `/admin`, `/admin/users`, `/admin/billing`, `/admin/library`, `/admin/audit` | ADMIN | admin console |

Client-side route guards are a convenience only; every permission is enforced by the API.

---

## 8. Local development

### Prerequisites

Python 3.13 · Node.js 20+ · Docker Desktop · an OpenAI API key (for answers, embeddings and explainers).

### 1. Start the infrastructure

```bash
docker compose up -d mongodb qdrant redis
docker compose ps        # wait until all three are healthy
```

### 2. Backend API

```bash
cd backend
cp .env.example .env     # set OPENAI_API_KEY; the rest works for local development
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt -r requirements-dev.txt
uvicorn app.main:app --reload
```

API: <http://localhost:8000> · docs: <http://localhost:8000/docs> · readiness: <http://localhost:8000/api/v1/health/ready>

With the default `EMAIL_BACKEND=console`, emails (sign-up codes, password resets) are printed to the API log,
so no SMTP server is needed in development.

### 3. Workers (separate terminals, same virtualenv)

```bash
python -m app.workers.ncert_ingestion_worker   # required to ingest NCERT PDFs
python -m app.workers.billing_worker           # only when testing Razorpay billing
```

Alternatively run the API and ingestion worker in Docker: `docker compose up -d --build`.

### 4. Frontend

```bash
cd frontend
cp .env.example .env.local   # defaults proxy /api to http://localhost:8000
npm install
npm run dev                  # http://localhost:3000
```

### 5. Create the first administrator

```bash
cd backend
python -m app.cli create-admin --email admin@example.com --name "Site Admin"   # prompts for the password
python scripts/create_admin.py                                                # same, but asks for the email and name too
```

### Ingest your first NCERT book

With the ingestion worker running, sign in as the admin and open **Admin → NCERT library**:

1. **Add book** (name, code, class, subject, medium, version).
2. **Upload PDF** on the book's row. The job appears under *Ingestion jobs* and updates live.
3. When it shows *Indexed*, ask a question in `/chat`. To inspect retrieval directly:
   `python -m app.cli rag-search --query "..."`.

PDFs must have a text layer (scanned books are rejected). The same steps are available through the API
(`/admin/ncert/books`, `/admin/ncert/ingestion/...`).

### Billing in development (optional)

Use Razorpay **test** keys in `backend/.env`, run `python -m app.cli billing-create-plan` once and set the
printed id as `RAZORPAY_PRO_PLAN_ID`. For webhooks, expose the API with a tunnel and register
`/api/v1/billing/webhooks/razorpay`. Step by step: [`docs/payments.md`](docs/payments.md#10-setup).

---

## 9. Configuration

Every variable is documented inline in [`backend/.env.example`](backend/.env.example) (development) and
[`backend/.env.prod.example`](backend/.env.prod.example) (production). The main groups:

| Group | Key variables |
| --- | --- |
| App | `APP_ENV` (development/production), `LOG_LEVEL`, `FRONTEND_URL`, `CORS_ORIGINS`, `BACKEND_WORKERS` |
| Data stores | `MONGODB_URI`, `MONGODB_DATABASE`, `QDRANT_URL`, `QDRANT_COLLECTION`, `REDIS_URL` |
| OpenAI | `OPENAI_API_KEY`, `OPENAI_CHAT_MODEL`, `OPENAI_EMBEDDING_MODEL` |
| RAG tuning | `RAG_TOP_K`, `RAG_DENSE_CANDIDATES`, `RAG_LEXICAL_CANDIDATES`, `RAG_RRF_K`, `RAG_MAX_CONTEXT_CHUNKS`, `RAG_CONTEXT_TOKEN_BUDGET`, `RAG_MAX_ITERATIONS`, `RAG_GROUNDING_THRESHOLD`, `RAG_HISTORY_TURNS`, `RAG_ANSWER_MAX_TOKENS` |
| Chunking | `CHUNK_PARENT_MAX_WORDS`, `CHUNK_CHILD_MAX_WORDS`, `CHUNK_CHILD_OVERLAP_WORDS` |
| Auth | `JWT_SECRET`, `JWT_ACCESS_EXPIRE_MINUTES`, `JWT_REFRESH_EXPIRE_DAYS`, `AUTH_COOKIE_SAMESITE`, `LOGIN_MAX_FAILED_ATTEMPTS`, `LOGIN_LOCKOUT_MINUTES`, `OTP_*`, `PASSWORD_RESET_TOKEN_EXPIRE_MINUTES` |
| Limits | `DAILY_AI_QUESTION_LIMIT`, `PRO_DAILY_AI_QUESTION_LIMIT`, `API_RATE_LIMIT_PER_MINUTE`, `AUTH_RATE_LIMIT_PER_MINUTE`, `RATE_LIMIT_FAIL_OPEN`, `TRUST_PROXY_HEADERS`, `MAX_UPLOAD_SIZE_MB` |
| Language | `DEFAULT_LANGUAGE`, `SUPPORTED_LANGUAGES` |
| Email | `EMAIL_BACKEND`, `EMAIL_FROM`, `SMTP_*` |
| Billing | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PRO_PLAN_ID`, `BILLING_PRO_AMOUNT_PAISE`, `BILLING_TRIAL_DAYS`, `BILLING_GRACE_HOURS`, `BILLING_*` |
| Mistake detector | `OPENAI_VISION_MODEL`, `MISTAKE_DAILY_FREE_CHECKS`, `MISTAKE_DAILY_PRO_CHECKS`, `MISTAKE_MAX_PAGES`, `MISTAKE_MAX_UPLOAD_MB`, `MISTAKE_STORAGE_PATH`, `MISTAKE_RETENTION_DAYS` |
| YouTube | `YOUTUBE_API_KEY`, `YOUTUBE_TIMEOUT_SECONDS`, `YOUTUBE_CACHE_TTL_SECONDS`, `YOUTUBE_RATE_LIMIT_PER_MINUTE` |

Frontend ([`frontend/.env.example`](frontend/.env.example)): `NEXT_PUBLIC_API_BASE_URL` (empty = same origin)
and `API_PROXY_TARGET` (development proxy target).

Never commit real `.env` files, keys or certificates.

---

## 10. Command-line tools

Run from `backend/` as `python -m app.cli <command>`:

| Command | Purpose |
| --- | --- |
| `create-admin --email … --name …` | create an administrator (password from `ADMIN_PASSWORD` or a prompt) |
| `sync-indexes` | drop changed MongoDB indexes and create the current ones (after an index change) |
| `ncert-reingest [--book-id ID]` | re-chunk and re-embed documents (after a chunking or model change) |
| `rag-search --query "…" [--class-level N] [--subject …]` | show ranked chunks for a query |
| `rag-eval --dataset evaluation/….jsonl [--mode retrieval\|answer] [--k 5] [--out report.json]` | measure Recall@k, MRR, nDCG, abstention and citation accuracy |
| `billing-create-plan` | create the monthly Pro plan in Razorpay |
| `billing-reconcile` | re-sync open subscriptions with Razorpay now |

---

## 11. Testing

```bash
# Backend: unit + integration (in-memory MongoDB via mongomock; no external services needed)
cd backend && pytest -q

# Frontend: type-check and production build
cd frontend && npm run lint && npm run build
```

Coverage includes authentication and permission boundaries, rate limiting and quotas (including refunds),
the billing state machine, webhooks and subscription flows, PDF cleaning and Hindi-aware chunking, ingestion
consistency (atomic claims, hidden writes, verification, recovery), hybrid retrieval, citation validation and
abstention, SSE streaming contracts, explainer generation (validation, repair, caching, refunds, locking),
dashboard metrics from seeded data, and the staff review workflow. Layout and conventions:
[`docs/testing.md`](docs/testing.md). Answer quality is measured separately with `rag-eval` against a labelled
dataset ([`backend/evaluation/README.md`](backend/evaluation/README.md)).

---

## 12. Production deployment

```text
Internet ─► Nginx (TLS) ─┬─ /api/* ─► FastAPI (N Uvicorn workers)
                         └─ /*     ─► Next.js
Internal network only: MongoDB (auth) · Redis (AOF) · Qdrant (pinned) · ingestion worker · billing worker
```

```bash
cp backend/.env.prod.example backend/.env.prod     # fill every [REQUIRED] value
# place TLS files in deploy/nginx/certs/ (outside Git)
docker compose --env-file backend/.env.prod -f docker-compose.prod.yml up -d --build
docker compose --env-file backend/.env.prod -f docker-compose.prod.yml exec backend \
  python -m app.cli create-admin --email you@yourdomain --name "Your Name"
```

Always pass `--env-file backend/.env.prod`: it also supplies the MongoDB credentials and build settings the
compose file substitutes. Containers run as non-root, and database, cache and vector ports are not published.
When upgrading, run `python -m app.cli sync-indexes` once if the API reports an index conflict.

A deployment is not complete until backups, monitoring, TLS renewal, load testing and the Razorpay live
webhook have been set up and verified. Full guide: [`docs/deployment.md`](docs/deployment.md).

---

## 13. Operations

* **Health:** `/api/v1/health` (process up) and `/api/v1/health/ready` (MongoDB, Redis, Qdrant). The admin
  dashboard also shows each dependency's live status and latency.
* **Where problems surface:** the admin dashboard's *Needs attention* list (failed webhooks, failing renewals,
  failed ingestion, failed payments, suspended or unverified accounts) and the staff review queue.
* **Ingestion:** failed jobs show their error; retry or cancel via the ingestion API; stalled jobs are
  re-queued automatically after 30 minutes.
* **Billing:** webhook log with replay, per-subscription sync, and `billing-reconcile`.
* **Logs:** structured application logs with `LOG_LEVEL`; every assistant message stores retrieval and
  generation diagnostics (ids, scores, timings, token usage, never document text) for debugging.

Runbook: [`docs/operations.md`](docs/operations.md).

---

## 14. Security model

| Area | Measures |
| --- | --- |
| Identity | Argon2 passwords; 15-min JWT access tokens in memory; rotating HttpOnly refresh cookies (Secure, SameSite=Strict in production) with reuse detection; email verification; lockout; non-enumerating errors |
| Authorization | Database-resolved roles and a permission matrix enforced in API dependencies; ownership checks on every chat, message and explainer; staff/admin only provisioned by admins |
| Abuse control | Redis rate limits (stricter on auth, fail-closed in production), daily AI quota, upload type and size validation, SHA-256 de-duplication |
| AI safety | Retrieved text is placed in the user turn as untrusted evidence, never in the system prompt; bounded orchestration; evidence grading; citation validation; abstention when unsupported; explainers restricted to cited evidence and a validated schema; no model output is executed or rendered as markup |
| Payments | Webhook HMAC signature verification, idempotent event processing, checkout signature verification, integer money |
| HTTP | Security headers, HSTS in production, API docs disabled in production, CORS allow-list (no wildcard) |
| Audit | Sign-ins, failures, lockouts, resets, admin changes, staff review decisions and billing events are logged |

Details: [`docs/security.md`](docs/security.md).

---

## 15. Engineering principles

* **One source of truth.** MongoDB owns state and content; Qdrant is a rebuildable index; Razorpay owns
  payment state and every update path converges on one function.
* **Visibility as the commit point.** Content becomes searchable only after both stores are verified.
* **Typed boundaries for AI output.** Every model response is validated before the app uses it; the model
  describes, the application renders.
* **Bounded autonomy.** The tutor agent has fixed steps and a hard iteration cap.
* **Fail closed, refund fairly.** Missing evidence → honest abstention; failed AI calls never cost a student a
  question.
* **Async boundaries.** Heavy work (ingestion, reconciliation) runs in workers, not in requests.
* **Thin routes, testable services.** Pure logic (billing lifecycle, chunking, metrics) has no I/O and is unit
  tested in isolation.

---

## 16. Known limitations

* NCERT PDFs must have a text layer: scanned books are rejected (no OCR). Tables and equations are extracted as
  text lines; Hindi PDFs using legacy (non-Unicode) fonts extract as garbled text.
* No reranker yet; add one only if `rag-eval` shows a recall gap worth the cost.
* Explainer narration depends on the voices installed on the student's device; some browsers do not report
  word timings, so captions then follow the clock.
* Dashboards use UTC days. Daily quotas also reset at 00:00 UTC (05:30 IST).
* The mistake detector judges ionic equations, unit conversions, graphs and diagrams through the model only
  (no deterministic checker), and rejects HEIC files.
* GST invoicing is not implemented; consult a tax adviser before charging at scale.
* Retrieval and answer quality defaults are starting points: calibrate them with a labelled `rag-eval` set.

---

## 17. Further documentation

| Document | Covers |
| --- | --- |
| [`docs/README.md`](docs/README.md) | documentation index and conventions |
| [`docs/architecture.md`](docs/architecture.md) | system architecture and data flow |
| [`docs/api.md`](docs/api.md) | API surface and request behaviour |
| [`docs/rag.md`](docs/rag.md) | ingestion, retrieval, grounding, streaming contract, evaluation |
| [`docs/ncert-pipeline.md`](docs/ncert-pipeline.md) | NCERT PDF pipeline |
| [`docs/explainers.md`](docs/explainers.md) | animated explanations: design, grounding, caching, player |
| [`docs/mistake-detector.md`](docs/mistake-detector.md) | mistake detector: pipeline, cost, allowance, API, privacy |
| [`docs/admin-dashboard.md`](docs/admin-dashboard.md) | dashboard metric definitions |
| [`docs/payments.md`](docs/payments.md) | plans, Razorpay lifecycle, webhooks, runbook |
| [`docs/security.md`](docs/security.md) | authentication, authorization, AI and application security |
| [`docs/deployment.md`](docs/deployment.md) | production topology and upgrades |
| [`docs/operations.md`](docs/operations.md) | health checks, logs, recovery |
| [`docs/testing.md`](docs/testing.md) | test strategy and layout |
| [`backend/evaluation/README.md`](backend/evaluation/README.md) | building and running a RAG evaluation set |

---

## License

Add the project's license and usage terms here.
