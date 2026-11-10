# AI-powered companion — research notes (early)

*Started 2026-11-03. Status: PINNED as the next feature on 2026-11-09, see specs/desktop/041-vision-helper/spec.md (the refinery accuracy tier). Earlier note: The user's
stated priority: improve accuracy of EXISTING functionality first
(refinery OCR), and learn the territory doing it — new surfaces
(freight kiosk, see `freight-capture-feasibility.md`) come after.
Not now; parked deliberately.*

## Premise

A small local model running beside the game on the user's RTX 5090
(32 GB — "this has one and one use case only" :D). Bosun never ships
or bundles a model: the desktop app detects a user-run local
inference endpoint (ollama / llama.cpp-server class) and lights up an
accuracy tier when present — the host-tesseract pattern, kept. No
GPU, no endpoint → the app behaves exactly as today.

## Priority order (user, 2026-11-03)

1. **Refinery OCR accuracy tier** — the pipeline exists, the value is
   proven, and it is the learning vehicle.
2. Freight kiosk tooltip reading — blocked on its own corpus spike
   (other doc); the VLM's tint/perspective tolerance is the main
   argument there.
3. Free-text → ledger (sleeper): a small TEXT model parsing "3 SCU
   gold q900 to Area 18" or a pasted Discord WTB/WTS into structured
   entries. No vision needed, tiny model, large feel-gain.

## The free pilot: refinery replay

Every past refinery capture the user confirmed is a labeled
ground-truth pair. If the desktop app retains capture images (CHECK —
if not, start retaining, opt-in, into a local folder), replaying the
archive through candidate VLMs scores real-world accuracy with zero
new gameplay effort, against the tesseract-consensus baseline. That
one number decides whether the tier is worth building.

**What already exists (checked 2026-11-09).** The desktop app has a
vision-LLM extractor backend (`desktop/src/bosun/extract/vision_api.py`)
with an `openai-compatible` provider kind: `/v1/chat/completions`
with an `image_url` data URI. ollama serves exactly that endpoint, so
a local VLM is a config entry today (`kind: openai-compatible`,
`base_url: http://localhost:11434`, any `api_key`), zero new code.
Three gaps against the guardrails below: no `temperature: 0` in the
request, the backend REPLACES local OCR rather than voting beside it
(`config.extractor` is either/or), and the app retains NO capture
images (file import and drag-drop exist, saving does not). Retention
is therefore the first real task, and the pilot is "free" only in
gameplay effort, not in code.

## Hardware & coexistence

*Rewritten 2026-11-09 after the user's objection: on-demand loading
does not create VRAM headroom. The earlier "better: don't be
resident" bullet conflated memory with compute.*

**Memory is decided once, at game launch.** Bosun is used while the
game runs; the game takes its working set at launch (SC at 4K peaks
~12-16 GB). Either the model fits beside that or it does not, and
loading later changes nothing about the answer. Worse, on Windows a
tight fit does not fail cleanly: the NVIDIA driver's system-memory
fallback lets the allocation "succeed" by spilling to RAM over PCIe
(an order of magnitude slower) while evicting the game's own
textures. ollama additionally picks its GPU/CPU layer split from
free VRAM *at load time*, and SC's usage fluctuates, so two captures
a minute apart could get a fast and a crippled model. Per-capture
loading therefore yields nondeterministic read quality plus a game
hitch at the moment of use.

**Resident beats on-demand on the memory axis.** Streaming engines
grow into free VRAM as texture cache. Unload between bursts and the
game expands into the gap; reload for the next capture and you evict
the game's pages again: a tug-of-war with a hitch per capture. A
model resident *before* the game starts is memory the game never
sees, so the game sizes itself once and stays steady.

**Compute is independent of residency.** An idle resident model costs
zero GPU compute. The inference burst costs the same whether the
weights were already there or just loaded. The earlier point that
bursts run while the player stands at a kiosk is true, and it is true
in both designs; it is the *only* compute mitigation, and it belongs
to burst timing, not to load/unload.

Rules that follow:

- VRAM is a **session-start, binary check** made with the game
  running: enough free for the accuracy tier (~5-6 GB), enough for the
  budget tier (~0.5-2 GB), or neither. The tier is fixed for the
  session, never re-evaluated per capture.
- Keep the chosen model **resident for the session** (ollama
  `OLLAMA_KEEP_ALIVE=-1` on the server; the OpenAI-compatible path
  has no per-request knob). If the app starts before the game, load
  then.
- Detect or document the driver's sysmem fallback so a tight fit
  turns the tier *off* instead of thrashing. Setting "Prefer no
  sysmem fallback" in the NVIDIA control panel makes ollama fail
  honestly.
- Budget by card: 32 GB (the user's 5090) runs the accuracy tier
  resident with room to spare; 24 GB is the borderline worth
  measuring in the pilot; on 16 GB the accuracy tier is simply off
  while the game runs, and only the budget tier is on the table.

## Candidate models by role (verify licenses per model when building)

| Role | Class | Q4 footprint |
|---|---|---|
| Screen/tooltip reading, accuracy tier | Qwen-VL 7–8B class, MiniCPM-V | ~5–6 GB |
| Same, budget tier / CPU-viable | Moondream 2B, Florence-2, GOT-OCR-2 | 0.5–2 GB |
| Free-text → ledger | any 4–8B text instruct | ~3–5 GB |

Fine-tuning (LoRA on confirmed-capture pairs) fits on 32 GB with the
game closed; plausibly unnecessary — zero-shot structured extraction
first, tune only if the replay numbers demand it.

### Decision models — open alternatives to Jev (to investigate, 2026-11-10)

Jev (TypeSafe AI) was assessed for 041 and parked: API-only,
text-state, cannot see pixels (spec 041, clarifications). Two
pointers from a better-versed friend reopen the question for the
*open-weights* branch of that class — models that return one typed,
calibrated answer in a single forward pass instead of generating
tokens:

- **Jev Decision Index** —
  https://huggingface.co/spaces/multimodalart/jev-decision-index. A
  Hugging Face Space (JS app, not readable by fetch; open it in a
  browser) indexing Jev-class open decision models. Use it as the
  shortlist source when the time comes.
- **LiquidAI d1-2B** — https://huggingface.co/LiquidAI/d1-2B. 1.92B
  parameters on an LFM3-VL-2B base, so it **does see images** (and
  video); outputs are typed — yes/no probabilities, choices, scores,
  extracted numbers/text/dates, bounding boxes, counts — with no
  sampling at all; ~5.7 ms per decision on an H100; 128K context
  (reliable to ~64K); LFM Open License v1.0. Fourteen quantised
  variants are listed for llama.cpp / ollama / LM Studio, but the
  decision API (`system_one`) is documented only for Transformers
  with `trust_remote_code`; the vLLM/SGLang paths show generic chat
  calls. **First check:** whether a GGUF/ollama build exposes the
  decision outputs at all, or whether it degrades to a plain chat
  model there.

Where such a model would fit, if it fits: not as a third reader but
as the **tiebreak judge** spec 041 deliberately left out — "is this
cell 330 or 390?" answered as a calibrated probability from the
pixels in milliseconds, instead of a zoomed generative re-read; and
as a cheap **row-count / panel-count check** (count estimates are a
native output) to catch a dropped line before the merge. The
guardrails stand: a decision model proposes a probability, code
decides, the user confirms. Blockers to settle before any of that:
a torch + Transformers sidecar would break the ollama-only,
no-host-deps posture of the desktop app, so this waits for a GGUF
path that keeps the decision head, and for the replay corpus (T12)
to show that tiebreaks are where the remaining errors live.

## When to build: efficiency by scenario (ballpark, 2026-11-09)

The question: build the local-model tier now, against the single
refinery capture, or later, when box scanning (freight kiosk) and
commodity-kiosk scanning join. Numbers are order-of-magnitude for a
7-8B Q4 VLM on a 5090; verify in the pilot.

**Fixed costs, paid once whenever the first surface ships:**

| Piece | State | Effort class |
|---|---|---|
| Endpoint transport (prompt, JSON extraction, provider config) | exists (`vision_api.py`) | 0 |
| Determinism knob, provenance tag in confirm UI, local-endpoint health check | missing | ~1 day |
| Capture retention (opt-in folder, image linked to its confirmed ledger entry) | missing | ~1 day |
| Replay harness (archive -> backend -> field-accuracy score) | missing | ~1 day |

All four are surface-agnostic and reused by every later surface.
Waiting for freight saves none of them.

**Per-surface costs and runtime cost per use:**

| Surface | Extra build | Model work per capture | Wall time per use | VLM's edge over tesseract |
|---|---|---|---|---|
| Refinery (now) | ~0: prompt + schema exist | 1 frame, ~1-2k visual tokens in, ~150-300 out | ~2-4 s | incremental: digit/quality misreads on a flat, working surface |
| Freight boxes (later) | burst capture, quad detect + warp, dedupe, many-crops -> many-records contract, hand-labelled corpus (no ledger ground truth exists before the feature does) | hybrid: 20-60 small crops x ~0.3-0.7 s; whole-frame instead: 30-100 frames x 2-4 s | ~10-40 s per sweep hybrid; **minutes** whole-frame | enabling: perspective, tint, bloom are exactly where OCR falls off |
| Commodity kiosk (eventually) | prompt + table schema, vocab validation, hand-off to 024 listings | 1-3 flat frames, output-bound: 30-60 rows x ~25 tokens | ~8-15 s per screen | small: flat tabular UI is tesseract territory; the VLM mostly saves parsing code |

Two consequences hide in that table:

- **Freight forces the hybrid pipeline** on efficiency grounds alone;
  whole-frame VLM reads of a burst are minutes per sweep. And once the
  model sees only warped tooltip crops, a 2B-class model may suffice,
  which puts the freight tier at ~2 GB VRAM: *less* than refinery's
  accuracy tier, and inside a 16 GB card's headroom. Scoring a small
  model on crops belongs in the freight corpus spike.
- **Refinery is the only surface with free ground truth.** Every
  confirmed job in the ledger labels its capture; freight and
  commodity need hand labelling before any model can be scored.
  Building the replay harness against refinery is the cheapest
  possible way to learn whether the whole direction is worth it.

**Verdict.** "Now" is efficient because the plumbing already exists:
the real now-scope is retention + harness + the three guardrail gaps,
roughly three focused days, every hour of which freight and commodity
reuse. The payoff of "now" is a measured number, not a feature; ship
the refinery accuracy tier only if the number clears the bar in Open
questions. Do **not** pre-generalise for freight: the shared part is
the ~60-line transport, and the freight extractor needs its own
output model anyway. Factor a `VisionClient` out when freight
arrives, not before. Payoff per unit effort ranks: refinery pilot
(cheap, informative) > commodity kiosk (modest; tesseract may do it
without the VLM) > freight (highest value, highest cost, VLM-gated,
corpus spike first).

## Guardrails (non-negotiable for a generative reader of numbers)

- Schema/regex validation of every model output; a reading that
  doesn't parse is a non-reading, never a guess.
- Multi-frame consensus where frames exist (same idea as the
  tesseract voting).
- Nothing skips the confirm UI. Hallucinated digits die in review,
  not in the ledger.
- Determinism knobs: temperature 0, fixed prompts, versioned — a
  model/prompt bump is a changelog event for capture behavior. (The
  existing backend sends no temperature; first fix.)

## Open questions

- ~~Does the desktop app retain confirmed capture images today?~~
  **Answered 2026-11-09: no.** Retention is the actual first task.
- Endpoint contract: bare ollama API, or a thin adapter so llama.cpp
  / LM Studio / future runtimes all fit?
- Where does the accuracy tier surface in the confirm UI — silently
  better numbers, or a visible "read by model X" provenance tag?
  (Provenance leans right: trust debugging later will want it.)
- Minimum bar to ship: what replay accuracy beats consensus-tesseract
  convincingly enough to justify the optional-dependency surface?
