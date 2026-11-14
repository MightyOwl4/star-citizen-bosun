# Freight-manager inventory capture — feasibility research

*Drafted 2026-11-03. Status: research, nothing scheduled. Companion to
the capture posture in RESEARCH.md; if this graduates, it becomes a
`specs/desktop/` feature.*

## The problem

The freight elevator / warehouse kiosk is the one place the game shows
warehouse stock — and it shows it badly for our purposes:

- The kiosk is **world-space 3D UI**: perspective-skewed, atmosphere-
  tinted (the reference screenshot is dusty orange), glare-streaked,
  and its on-screen geometry depends on where the player stands.
- Tiles show only **quality** (`866Q`) and a stack count (`X1`). The
  ore name and the per-box fill exist **only in the hover tooltip**
  (`Copper · 855 · Capacity 1.00 SCU · 0.722 SCU`).
- Tile artwork differs per ore but too subtly to trust as a
  classifier (user's own verdict, shared here).

Manual workflow today: filter by category + ore name, count boxes,
type numbers into Bosun. The ask: automate the reading.

## Ruled out first: driving the game

A "playwright-style" agent (synthetic mouse to hover each box, typing
into the search field) is **off the table** and stays there:

1. **Project law.** RESEARCH.md / CLAUDE.md hard constraint: never
   automate game input. Capture is passive and external. This is the
   EULA/anti-cheat posture the whole desktop app is built on — input
   injection is what anti-cheat heuristics hunt, and a ban-risk
   feature in a companion app is an existential bug.
2. **It would be fragile anyway.** There is no DOM. "Playwright" here
   means blind clicks at pixel coordinates on a 3D surface whose
   projection changes with head position. Every patch, resolution,
   FOV and camera angle breaks it.

Everything below keeps the human on the controls.

## Candidate pipeline A — hover-sweep + classical OCR

The tooltip carries the complete record, so let the **user** do the
hovering — a hotkey-held *burst mode*: while held, the companion
captures frames (the existing capture stack); the user sweeps the
mouse across the boxes in one natural gesture. Per frame: detect the
tooltip (a high-contrast dark quad — the best OCR target on that
screen), perspective-warp it flat, OCR (tesseract + the existing
consensus voting), parse `name / quality / capacity / fill`, dedupe
identical reads across frames, then the refinery-style review-and-
confirm UI before anything touches the ledger.

- **Pros:** zero new runtime dependencies; reuses capture, OCR
  consensus, confirm-UI patterns; EULA-clean by construction.
- **Cons / risks:** the kiosk is the hardest OCR target Bosun has
  faced — classical OCR degrades fast under perspective + tint +
  bloom. Quad detection and warp (OpenCV) mitigate but are brittle
  across lighting. Realistic expectation: good head-on at 1440p+,
  flaky at angles and in heavy atmosphere.

## Candidate pipeline B — small local vision model (the 5090 clause)

The other exploration: a compact vision-language model reading the
frames instead of (or after) tesseract. The hardware argument is
real: an RTX 5090's 32 GB leaves headroom even under Star Citizen
(SC peaks ~12–16 GB at 4K; a 4-bit-quantized small VLM wants 3–6 GB).
This feature is, verbatim, the one and only use case for the 5090 :D

What current small VLMs offer (all locally runnable, permissive
licenses to verify per model at build time):

- **Dedicated OCR transformers** (~0.5–1 GB class, e.g. Florence-2,
  GOT-OCR-2): strong at text-in-image including skewed text, cheap,
  but output is raw text — parsing stays ours.
- **Small instruct VLMs** (2–8B class: Qwen-VL small variants,
  MiniCPM-V, SmolVLM, Moondream): can be prompted to return
  *structured* extractions ("list every tooltip as JSON: name,
  quality, capacity, fill") and are notably robust to the exact
  failure modes that kill tesseract here — perspective, tint, partial
  occlusion. Sub-second to ~2 s per frame on a 5090; burst processing
  is post-hoc, so latency is comfortable.
- **Fine-tuning** (LoRA on a few hundred labeled crops) fits easily
  on 32 GB *when the game is not running*, and the labeling corpus is
  the same screenshot corpus the spike below collects. Plausibly
  unnecessary: structured tooltip extraction may work zero-shot —
  test prompt-only first, tune only if the hit-rate says so.

Integration posture (matters more than the model): the desktop app's
no-deps philosophy survives by shipping this as an **optional local
endpoint** — the companion talks to a user-run inference server
(ollama/llama.cpp-server class) exactly the way host tesseract is
optional today. No GPU, no feature; the app core stays dependency-
free. Guardrails for a generative reader of *numbers*: regex/schema
validation of every output, multi-frame consensus (same mitigations
as OCR), and the confirm UI as the last line — hallucinated digits
must die in review, not in the ledger.

- **Pros:** attacks the actual hard part (pathological rendering);
  degrades gracefully where OCR falls off a cliff; the structured-
  output step replaces a pile of parsing code.
- **Cons:** heavyweight optional dependency; VRAM contention is
  real if the user runs other overlays; model licensing and
  distribution need per-model review; hallucination risk means it
  can never run unconfirmed.

## Candidate pipeline C — hybrid (likely winner on paper)

Classical CV does what it's good at (cheap quad detection, dedupe,
frame selection); the VLM sees only cropped, warped tooltip quads —
small images, tight prompts, minimal hallucination surface, fast.
Tesseract consensus remains as the no-GPU fallback so the feature
exists for everyone, with the VLM as the accuracy tier.

## The decision gate: a corpus spike

Before any feature work, collect **20–30 freight-manager screenshots**
with tooltips visible (the user screenshots habitually; this costs a
folder of PNGs) — and the corpus MUST be stratified by location,
because the lighting is not noise, it is the terrain: Pyro's dark
yellowish hangars, microTech's cold bright ones, Levski's own palette
again. A pipeline validated in one hangar proves nothing about the
next; aim for 3+ locations × several angles each. (A gray-world /
white-balance normalization pass before OCR is the cheap classical
counter to the tint; the VLM tier is naturally more tolerant — this
variance is the main argument in its favor.) Then measure, on the
same corpus:

1. tooltip-quad detection rate (OpenCV),
2. tesseract-after-warp field accuracy,
3. zero-shot small-VLM field accuracy (2–3 candidate models),
4. per-frame latency of each on the actual hardware.

Decision matrix: A alone / C with VLM tier / park the feature. The
spike also answers whether fine-tuning is needed at all.

## Open questions

- ~~Flat mobiGlas screen as easier v1 target?~~ **Answered 2026-11-03:
  no — commodity boxes appear nowhere but the freight elevator kiosk.**
  The world-space screen with location-dependent lighting IS the
  problem; there is no easier surface to start from.
- Standard box sizes: is per-box fill always ≤ capacity with capacity
  from a small fixed set (1/2/4/8/16/24/32 SCU)? Constrains
  validation nicely if so.
- Burst mode ergonomics: hold-to-capture vs toggle; frame rate cap so
  a sweep doesn't produce 300 near-identical frames.
- Where quality lives when the tooltip omits it (tile label `866Q` as
  the secondary read?).
