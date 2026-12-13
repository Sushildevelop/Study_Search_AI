# AI Mistake Detector

A student uploads photos or a PDF of a written answer: any subject, including maths working and diagrams. The
app pins each mistake on the student's own page, gives a hint before the correction, and adds practice
questions.

## Pipeline and cost

The check runs as a background task inside the API process, so no extra worker is needed. The page polls for
status every 2 s, and only while its browser tab is visible.

| # | Stage | Cost |
| --- | --- | --- |
| 1 | **Prepare.** Checks the real file type from its first bytes. Fixes rotation, removes EXIF data (including location) and resizes each page to what the vision model would use anyway (long side ≤ 2048 px, short side ≤ 768 px). PDF pages are rendered with pypdfium2. The browser also shrinks large photos before upload. | free |
| 2 | **Read.** One vision call (`OPENAI_VISION_MODEL`, which defaults to the chat model) transcribes the sheet *exactly as written*. The transcript records each question and each step with its box on the page. It also gives every step a calculator-syntax `math` line or a `chem` equation, and lists each diagram's parts and labels. | 1 vision call |
| 3 | **Verify.** Deterministic checks: SymPy evaluates arithmetic lines and checks that consecutive algebra steps keep the same solution. Atom counting checks that chemical equations balance. For theory subjects, a MongoDB lexical search finds NCERT passages, with no embedding call. | free |
| 4 | **Review.** One text-only call. It solves each question independently first, then compares the student's working, treating the verified checks as ground truth. The page images are not sent again. | 1 text call |
| 5 | **Merge.** Combines the AI review with the checker results (details below). | free |

Stage 5 does four things:

- marks mistakes the checker proved as `verified_by`;
- drops AI claims that the checker contradicts, counted as `overruled`;
- adds wrong lines the AI missed;
- pins each finding to its step box and marks the first major mistake in each question.

Each check makes **2 model calls**, plus a text-only repair call in the rare case that a reply is unusable.
The schemas clip and coerce the model's output instead of rejecting it, which keeps repair calls rare.
Uploading the same files with the same note again returns the stored report at no cost.

## Allowance

Answer checks have their own daily budget, because a check costs more than a chat question. The defaults are
`MISTAKE_DAILY_FREE_CHECKS=3` for Free and `MISTAKE_DAILY_PRO_CHECKS=25` for Pro. The allowance:

- is enforced in Redis, per UTC day;
- is charged when the upload is accepted and refunded exactly once if the check fails or stalls;
- is charged again when a failed check is retried;
- does not apply to staff and admins.

## API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/mistakes/allowance` | checks left today |
| POST | `/mistakes/checks` | multipart: `files` (1–4 JPG/PNG/WEBP/PDF, 12 MB each) and optional `subject`, `class_level`, `note`, `language`. Returns 202; `cached: true` means no charge. |
| GET | `/mistakes/checks` | history (`page`, `page_size`) |
| GET | `/mistakes/checks/{id}` | status (`queued → reading → checking → reviewing → ready \| failed`) and the report |
| GET | `/mistakes/checks/{id}/pages/{n}` | the stored page as a data URL (owner only) |
| POST | `/mistakes/checks/{id}/retry` | failed checks only; charges again |
| POST | `/mistakes/checks/{id}/findings/{fid}/feedback` | `{disputed: bool}`: the student's "Not a mistake?" |
| DELETE | `/mistakes/checks/{id}` | removes the report and its page images |

Errors:

| Error | Status | Code |
| --- | --- | --- |
| Unsupported file type | 415 | `unsupported_file_type` |
| File too large | 413 | `file_too_large` |
| Empty file, too many pages or unreadable file | 422 | — |
| Daily allowance used up | 429 | `mistake_check_quota_exceeded` |
| Malformed or foreign ID | 404 | — |

## Safety and privacy

- Text in the images and in the transcript is treated as data. Both prompts tell the model to ignore
  instructions written inside them.
- Only a strict whitelist of characters and identifiers reaches SymPy's parser.
- Page images are stored privately under `MISTAKE_STORAGE_PATH`, in the `mistake_pages` volume in production.
  They are served only to their owner and deleted after `MISTAKE_RETENTION_DAYS` (30). Expired checks are
  purged automatically whenever someone uploads a new check.

## Limits

- HEIC files are rejected with guidance; iPhone browsers usually upload JPEG anyway.
- Ionic equations, unit conversions and drawn graphs are judged by the model, not by a checker.
- Diagram checks rely on the model's reading of parts and labels.
- A check that is still running when the API restarts is marked failed and refunded after 6 minutes; the
  student can retry it from the stored pages.
