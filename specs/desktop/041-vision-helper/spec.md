# 041 — Vision helper: a second reader for refinery captures

*Draft 2026-11-09. Status: IMPLEMENTED 2026-11-10 (desktop, unreleased); pilot T12 pending the corpus. Research
behind it: `docs/ai-companion-feasibility.md` (coexistence, timing,
what already exists in the desktop app).*

## Why

Refinery capture is the desktop app's proven surface, and its reader
still fails in ways that are obvious to a human and invisible to
OCR. Latest incident (2026-11-09, Ruin Station, two completed
orders): three of four capture attempts produced a *parasite row*,
panel furniture below the yield table (the `// RESULTS` strip, read
with letters missing) laundered into the materials list. The
section-leak veto already exists and still let it through: a leak
with enough letters dropped fuzzes past the threshold, and a broad
vocabulary will happily match the remainder to *something*. Every
such row costs the user a manual delete in the confirm dialog, or a
wrong ledger entry if they are tired. The user's stated priority
since 2026-11-03: raise the accuracy of what exists before adding
new capture surfaces, and learn the vision-model territory doing it.

**Field failure modes, ranked by the user (2026-11-09, from daily
use):**

1. **Merged cells (most common).** On one row per capture, rarely
   two, every number of the row lands in the first numeric cell as
   one concatenated string (`517112` for quality 517, yield 112). The
   existing arithmetic/tier segmentation repairs some; the rest are
   a manual split in the confirm dialog, every time.
2. **Quality digit transposition (seldom).** `896` read as `968` or
   similar. Both look like valid qualities, so no domain check
   catches it; the number is confidently wrong.
3. **Order number flagged (rare and almost never actually wrong).** A
   false alarm: the highlight costs a glance, the value is fine.
4. Parasite rows, as above: panel furniture laundered into the table.

Why this ranks the readers: none of the top three correlates with
OCR confidence. A merged cell reads confidently, a transposition
reads confidently, and the order number reads unconfidently while
being right. A reader that is only consulted when OCR doubts itself
(the *sequential* option in the clarifications) would miss 1 and 2
and only soothe 3. An independent second reading catches all four:
it sees columns, so 1 is its native strength; two readers rarely
transpose the same digits, so 2 becomes a visible disagreement; and
agreement clears the false flag in 3.

A small vision-language model reads screens the way a person does:
it knows a materials table from a footer, it does not drop letters
under bloom, and it returns structured fields directly. The desktop
app already speaks to such models (the vision-API backend, provider
config, OpenAI-compatible transport), so the cost of trying is small
and the learning carries straight into the later surfaces (freight
kiosk, commodity kiosk).

## What

1. **A second reader, not a replacement.** On every capture the local
   OCR pipeline runs as today, and when a vision helper is available
   it reads the same frame in parallel. The two results are merged
   field by field: agreement raises confidence and clears the
   highlight; disagreement is shown in the confirm dialog with both
   readings, never resolved silently. The helper's list of rows is
   the layout oracle: a row only OCR produced is a parasite candidate
   and is dropped when its material did not match the vocabulary,
   flagged otherwise; a row only the helper produced is added as a
   low-confidence row for the user to accept or reject. The helper
   is never the only reader of a live capture, and nothing skips the
   confirm dialog.
2. **A local endpoint the user runs, detected not shipped.** Bosun
   bundles no model. The app detects a user-run local inference
   server (ollama-class) and lights the helper up when a configured
   vision model answers; otherwise the app behaves exactly as today.
   The main window shows the helper state (model name and endpoint,
   or off, or unreachable). The hardware posture from the research
   applies: the helper is enabled or disabled once per session, kept
   resident, never loaded per capture.
3. **Provenance in the confirm dialog.** Every field says who read
   it: OCR, helper, both in agreement, or the user. Trust debugging
   later depends on this, and the user sees at a glance which
   corrections the helper is making.
4. **Capture retention.** Each capture image is kept locally together
   with the result the user confirmed, in a folder the user controls
   and can prune. This is the labeled corpus that scores the helper
   (and any future reader) against ground truth; today the app keeps
   nothing.
5. **Replay scoring.** A developer command replays the retained
   corpus through any reader (OCR alone, helper alone, merged) and
   reports per-field accuracy against the confirmed values, broken
   down by the ranked failure modes above: merged-cell split rate,
   quality exact-match rate, order-number false-flag rate, parasite
   rows per capture. The helper ships enabled-when-present only if
   the merged result beats OCR alone on the corpus and is never worse
   on any of those classes.
6. **Deterministic reads.** Fixed prompt, zero temperature, a
   versioned prompt+model pair recorded with every read; changing
   either is a changelog event for capture behavior.
7. **Reader design: models read, code judges, the user confirms.**
   - *Schema-constrained output.* The helper's reply is forced
     through a JSON schema (ollama `format` / llama.cpp grammar): the
     material field is an enum of the current vocabulary, numbers are
     integers, quality stays a free integer (tiers are never the
     whole story; snapping stays in code). A name outside the
     vocabulary cannot be emitted, which kills the "RESULTS fuzzed
     onto a spacesuit" class at the source.
   - *Readers stay blind to each other.* The helper never sees OCR's
     reading and vice versa; an anchored second vote is no vote.
   - *The QA pass is deterministic.* Tier membership, row arithmetic,
     footer-total match and the section-leak veto are rules the
     validator applies exactly. No language model re-derives them,
     and no model (Jev-class deciders included, see below) picks
     between two readings on text alone: a chooser without the pixels
     adds opinion, not evidence.
   - *Tiebreak = zoomed re-read, on disagreement only.* OCR carries
     the cell box; the helper reads a zoomed crop of that cell fresh
     (never "is it A or B", small models have position bias). It
     raises confidence when it sides with one reader but never clears
     the highlight by itself. Sub-second, rare.
   - *Calibration grows from the corpus.* Which cells to highlight
     and how hard is a classification over structured features (OCR
     confidences, string shapes, reader agreement). Once retention
     yields labeled captures, thresholds or a tiny local classifier
     are tuned on them. No cloud decision model: Jev (TypeSafe AI,
     2026-09, API-only, text state, boxes-not-reading for images) is
     the pattern to watch, not a dependency.

8. **Audio cue: the hum says who is reading.** The capture app never
   has focus, so sound is the channel that reaches a player in-game.
   The existing scanner hum (OCR grinding) gets a second flavour for
   captures the helper is reading too: the same hum with an added
   slow sonar sweep riding on top, the "deeper scan" voice. Absence of
   the sweep means OCR only (helper off, unreachable, or replace-mode
   provider). One cue, two flavours; no extra sounds in the sequence,
   and the ready / pushed / failed cues are unchanged. If the helper
   was engaged but timed out, the dialog header says so; the sound
   does not try to.

## Clarifications (answered 2026-11-09)

1. **Reader topology.** *In parallel, as a second voter.* Settled by
   the failure ranking above: none of the top three failure modes
   correlates with OCR confidence, so a helper consulted only on
   doubt would miss the two that matter. *Instead* was rejected for
   losing per-cell highlights and the offline path's parity.
2. **Pre-filled value on disagreement.** *Always show a value,
   flagged, never an empty cell* (user: a suspicious value beats no
   value). Rule: the helper's value when the OCR field is
   low-confidence, unmatched or missing; OCR's value otherwise; the
   other reading one click away.
3. **Retention.** *On by default, last N captures* (user: useful even
   as debug evidence and calibration material). N is a setting with a
   sane default (order of 200 captures, ~1 GB at 4K); the folder is
   visible and prunable.
4. **Cloud providers in the helper role.** *Cut.* A paid model per
   capture is slow and costs cents per scan for no demonstrated
   value; the existing replace-OCR provider config stays as is.
   Revisit only on demand.
5. **First candidate model.** *Qwen3-VL 8B* (4-bit, ~6 GB), not
   2.5-VL; see Model landscape. Qwen3-VL 4B (~3.3 GB) as the smaller
   candidate scored alongside. Replay decides; the choice is a
   setting, not a constant.
6. **QA pass with a model?** *No separate judge model.* Resolved into
   What item 7: deterministic validation is the QA pass, a zoomed
   helper re-read is the tiebreak, calibration is learned from the
   corpus.

## Model landscape (checked 2026-11-09, re-check at plan time)

Fast-moving; the model is a setting and replay is the arbiter.

- **Qwen3-VL 8B / 4B** is the current default pick for local OCR-class
  work on ollama (Q4 weights + vision projector ~6.1 GB / ~3.3 GB).
  Reported as the strongest OCR option among ollama vision models and
  beating Qwen2.5-VL-72B on a handwritten-OCR benchmark, so 2.5-VL is
  superseded as the starting point.
  The r/LocalLLaMA "[Experiment] Qwen3-VL-8B VS Qwen2.5-VL-7B" post
  (Oct 2025, saved copy in docs/) points the same way with caveats:
  perception 5→8, instruction following 8→8.5, 15–60 % faster decode
  and 20–40 % faster first token on an M4 laptop, Q4 GGUF. Commenters
  flagged it as likely vendor marketing (NexaAI SDK) with undisclosed
  set sizes, temperature and scoring method; one independent ranking
  in the thread still placed 3-VL-8B at #7 against 2.5-VL-7B at #26.
  Two details matter to us: the post's own notes record *numeric
  errors* in otherwise correct reads for BOTH generations, the exact
  failure class that makes code-side validation and a second reader
  non-negotiable; and a commenter's point that quantisation choices
  (imatrix quant, vision projector kept at f16) move results
  noticeably, so the pilot pins the projector at f16 and records the
  exact quant with every replay score.
- **Tag hygiene (T0, 2026-11-10):** on ollama the bare `qwen3-vl:8b`
  tag resolves to the *thinking* checkpoint (`…-thinking-q4_K_M`).
  Qwen3-VL ships Instruct and Thinking as separate models, so
  `think: false` is ignored; the thinking model spent 4–5 k
  characters reasoning per capture, ran 3–4× slower, collapsed
  duplicate-material rows and overran its output budget. The helper
  targets `qwen3-vl:8b-instruct`, which read the native fixture 7/7
  in ~6 s. Resolution matters more than expected: the same instruct
  model at 1920 px dropped both duplicate-material rows, so captures
  go to the model at native 4K.
- **Qwen3.5 / 3.6 / 3.8** accept images at every size, but ollama's
  vision support lags the text release (projector not landed at
  check time); llama.cpp or LM Studio run them first. Worth a replay
  run once ollama catches up; not the day-one target.
- **Dedicated OCR models** for the budget tier: GLM-OCR (~2.7 GB on
  ollama), DeepSeek-OCR, HunyuanOCR-1.5. Raw text out, parsing stays
  ours; candidates for 16 GB cards.
- **Gemma 4** leads general image understanding but is not the OCR
  pick.
- **Structured outputs:** ollama applies the `format` schema by
  intercepting next-token logits, so it works for any model ollama
  runs, vision included. VERIFIED 2026-11-10 (T0) for Qwen3-VL on
  ollama 0.40.16: the schema (material enum included) was honoured
  on both `/api/chat format` and `/v1 response_format`.
- **Academic backing for the parallel design:** "Consensus Entropy:
  Harnessing Multi-VLM Agreement for Self-Verifying OCR" (2025) shows
  cross-reader agreement as a verification signal; same idea, our
  second reader happens to be classical OCR.

## Acceptance scenarios

- **Parasite row.** Given a completed-order screenshot where OCR
  emits a seventh row whose material is a mangled `RESULTS`, when the
  helper reads six rows, then the confirm dialog shows six rows and
  the dropped row appears in the scan log as *vetoed by helper*.
- **Merged cells.** Given OCR puts `517112` in the quality cell and
  leaves yield empty, when the helper reads quality 517 and yield
  112, then the row is split along the helper's reading, both fields
  are marked agreed (the concatenation contains exactly those
  digits in order), and no manual split is needed. If the digits do
  not line up, the row stays highlighted with the helper's values
  pre-filled.
- **Transposed quality.** Given OCR reads quality 968 and the helper
  reads 896, then the field is highlighted as a disagreement with
  both values offered; neither tier-snapping nor confidence may
  settle it silently.
- **Order number false flag.** Given OCR reads order 2 at low
  confidence and the helper reads 2, then the field is shown as
  agreed and not highlighted.
- **Confident agreement.** Given OCR reads quality 517 at low
  confidence and the helper reads 517, then the field is shown as
  agreed, unhighlighted, and pushes without a click.
- **Disagreement.** Given OCR reads yield 258 and the helper reads
  253, then the field is highlighted, pre-filled per clarification 2,
  and the other value is offered in place; the ledger receives only
  what the user confirms.
- **Out-of-vocabulary name.** Given panel furniture that OCR would
  fuzz onto a commodity, when the helper reads the frame under the
  material enum, then the helper emits no such row and the OCR row is
  vetoed as a parasite.
- **Tiebreak.** Given OCR and the helper disagree on a quality cell,
  when the zoomed re-read sides with the helper, then the helper's
  value is pre-filled, the field stays highlighted, and the three
  readings are visible in the scan log.
- **Helper absent.** Given no endpoint answers at session start, then
  the capture flow is byte-for-byte today's, the main window says the
  helper is off, and the capture hum is the plain scanner hum.
- **Helper engaged, audibly.** Given the helper is ready, when a
  capture fires, then the hum carries the sonar sweep from its first
  beat, before any result exists.
- **Replay.** Given a retained corpus of confirmed captures, when the
  developer runs the replay command, then it prints per-field
  accuracy for OCR, helper and merged, and the merged column is the
  shipping gate.

## Out of scope (recorded)

- Freight kiosk and commodity kiosk reading (own specs; this feature
  builds the plumbing they reuse).
- Free-text → ledger parsing (sleeper, text model, later).
- Fine-tuning; bundling or downloading models on the user's behalf.
- Multi-frame burst capture.
- Anything that touches the game process or its input (project law).

## Addendum 2026-11-10 — first live capture

Three processing orders at Ruin on a 5120 × 2160 screen, scanned
from a screenshot with the in-game `r_displayinfo` overlay on
(`~/.bosun/captures/20261110-193651-file.*`). What it taught, folded
into the design:

- **Panel crops, not a whole-screen read.** The helper dropped the
  fourth row of the third panel on every whole-screen attempt
  (repeated material: STILERON 330 and STILERON 681); a forced row
  count or a material list in the schema only moved the row into
  the wrong panel. The same panel cropped out read 4/4 at native
  resolution in 1.6 s. The helper now reads one crop per OCR panel
  plus a banner crop for the station, order numbers by a fresh digit
  read of OCR's box. **Blindness is to values, not to layout** — the
  helper borrows where the panels are, never what OCR read in them.
  Whole-screen read remains the fallback when OCR finds no panels.
- **Fused cells, two more ways out.** OCR fuses a row and drops the
  one-digit DONE column ("330658655" for 330/658/655/4): a helper row
  whose digits start with the fused string now splits it, agreed for
  the corroborated cells and flagged for the tail. A fused row the
  helper did not produce at all gets a zoomed re-read of the strip
  itself; its numbers fill the cells flagged, with OCR's digits one
  swap away even when they disagree (a flagged value beats an empty
  cell — clarification 2).
- **The wait must not be silent or frozen.** OCR + helper + tiebreaks
  + lossless retention took 11 s against a 4 s hum, on the GUI
  thread: silence, then "Not Responding". The read moved to a worker
  thread, captures queue, the hum loops until the ping, the status
  line says what is being read.
- **Station band.** The debug overlay and the USER field share the
  title's baseline; the station name now stops at the first gap
  wider than two letter heights.
- **Prompt 041.2**: one row per printed line, never de-duplicate.
  Kept (it is right), though crops were the actual fix.

### Confirm dialog: two numbers, not four (2026-11-10, after the first live evening)

- Only quality and yield are confirmed. To do and done are read,
  merged, validated (to do + done = yield) and pushed as before, but
  never shown: knowing two of the three fixes the third, and amber on
  numbers nobody acts on is noise. Any doubt about the hidden pair —
  unreadable, sum off, or disputed between readers — colours the YIELD
  cell amber and explains itself in the yield's tooltip. Both visible
  numbers therefore keep two verifications: reader agreement, then
  arithmetic / tier validation.
- Orders are separated in the flat table by a rule above each order's
  first row and a bold order number, so the eye finds an order's edge
  without reading the first column. Laying orders out side by side
  like the terminal (two per row with a horizontal scroll on small
  screens) is parked for its own spec.
- **Stop & Collect** (ejecting an order early: processed yield plus the
  unrefined remainder) is not modelled; the ledger is corrected by
  hand. A later guard: never re-push an order whose yields shrank since
  the previous capture — the signature of an early stop.
