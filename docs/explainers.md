# Animated explanations

Under any answer that cites NCERT passages, learners can tap **Explain with animation** for a narrated,
scene-by-scene walkthrough that ends with a one-question quiz.

## Design: the model writes a storyboard, the app animates it

Language models are good at structuring an explanation and poor at pixel layout. So the model never places
anything on screen. It returns a **storyboard** (`backend/app/animation/storyboard.py`): 3–7 scenes, each with
a heading, a spoken narration and **one semantic visual** chosen from eight templates:

| Visual | Use it for | Rendered as |
| --- | --- | --- |
| `steps` | an ordered process | cards joined by drawn arrows, a pulse travelling along them |
| `cycle` | a loop with no start | items on a ring, arcs drawn in turn, an orbiting marker |
| `compare` | two things contrasted | two columns sliding in, a VS medallion, a verdict |
| `equation` | a reaction or formula | terms dropping in, annotated, the arrow drawing with its condition |
| `breakdown` | one idea and its parts | a radial concept map growing from the centre |
| `timeline` | ordered events | a line drawing left to right, events alternating above and below |
| `quantities` | numbers worth comparing | bars growing with counting numbers (log scale when values span >200×) |
| `keyfact` | one thing to remember | the statement revealed word by word with supporting tags |

The web app (`frontend/components/explainer/`) owns layout, typography and motion. Every storyboard therefore
looks polished, and no model output is ever rendered as markup or executed. All fields are length-bounded;
unknown icons fall back to a neutral one instead of failing.

## Grounding

* Only answers with cited NCERT passages get an explainer (`409 explainer_unavailable` otherwise).
* The prompt contains the student's question, the answer and the cited passages (as untrusted evidence) and
  forbids new facts. Each scene lists the passage numbers it relies on; numbers the answer did not cite are
  dropped, and the player shows the chapter and page for each scene.
* Output is validated against the schema; on failure the errors are sent back once for a corrected version.

## Cost, caching and concurrency

* `POST /chat/messages/{id}/explainer` generates once and costs **one AI question** from the daily quota. If
  generation fails or is cancelled, the question is refunded.
* The storyboard is stored in `message_explainers` (one per answer). Replays via
  `GET /chat/messages/{id}/explainer` are free, and chat history marks such answers with `has_explainer`.
* The unique `message_id` index is the lock: a second request while one is generating gets
  `409 explainer_in_progress` (the web app waits for the first result). A generation abandoned for more than
  3 minutes, or one that failed, is taken over by the next request.
* Rate limit: 10 generation requests per minute per user.

## The player

* **Time-driven:** every visual is a pure function of the scene clock, so pause truly freezes, previous/next
  and replay are exact, and narration and captions stay in step.
* **Narration** uses the browser's speech engine (Indian English or Hindi voice when installed); a scene waits
  for the voice to finish. Mute is remembered per device. Captions highlight words as they are spoken.
* Keyboard: Space/K play-pause, ←/→ scenes, M narration, C captions, F fullscreen. A transcript lists every
  scene's narration and jumps to it. Reduced-motion users get fades instead of movement.
* Sizes use container-query units, so the same scene reads well inline in chat and in fullscreen.

## Limits

* Narration quality depends on the voices installed on the device; some browsers do not report word
  boundaries, so captions then follow the clock instead of the voice.
* Generation takes roughly 10–25 seconds with the configured chat model; it has not been load-tested.
