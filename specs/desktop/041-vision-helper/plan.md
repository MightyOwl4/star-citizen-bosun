# 041 — Vision helper: plan

*Drafted 2026-11-09 from the answered spec; implemented 2026-11-10 as planned, deviations noted inline. Desktop-only; no shared
schema or web changes. Everything below runs in the existing
`desktop/` uv project; tests in `desktop/tests/`, container-first.*

## Shape in one paragraph

`handle_capture` today does `make_extractor → extract → validate →
confirm → push`. After 041 it does `capture → retain image → (OCR ‖
helper) → merge → tiebreak → validate → confirm (with provenance) →
push → retain confirmed result`. The helper is a new reader package
`bosun.extract.helper` talking to a user-run OpenAI-compatible
endpoint (ollama first) with schema-constrained output. `merge` is
pure code over two `RefineryScreen`s. Retention is a folder of PNGs
with JSON sidecars, pruned to the last N. `bosun.replay` is a CLI
that scores any reader against the sidecars. Nothing in the push
path or the shared contract changes.

## Current state that the plan builds on

- `extract/base.py::make_extractor` resolves `config.extractor`
  (`local-ocr` or a provider id). Unchanged; the helper is NOT an
  extractor choice, it is a parallel reader applied when the primary
  is `local-ocr`. Cloud providers (replace mode) stay as they are and
  do not get a helper (clarification 4).
- `extract/vision_api.py` already holds the OpenAI-compatible chat
  call, the refinery prompt and `_screen_from_json`. The helper reuses
  `_extract_json` / `_screen_from_json`; the chat call gains optional
  `response_format`, `temperature`, `seed` parameters so both callers
  share it (the only refactor of existing code).
- `extract/models.py::Field` carries `value/raw/conf/status/source/
  bbox`. `source` is already free text and shown nowhere; 041 makes it
  the provenance and adds one optional attribute (`alt`, below).
- `ui/confirm.py` highlights any cell with `conf < 0.9` or status not
  in OK/SNAPPED/REPAIRED. The merge sets conf/status so that the
  existing rule yields exactly the spec's highlighting; the UI adds
  only tooltips, a swap action and a header line.
- `ledger/db.py` is at schema v1 (`scan_events`). Goes to v2.
- `extract/local_ocr/engine.py::reread_digits` is the existing
  "zoomed second look" for tesseract; the helper's tiebreak follows
  its crop/zoom conventions.
- `extract/__main__.py` is the headless CLI; `--helper` flag joins it.
- Fixtures: 4 compressed JPG refinery screens under
  `fixtures/4.9.0-LIVE/refinery/` with golden tests. Today's 4K PNG
  (Ruin, two completed orders, the parasite-row case) becomes the
  first native-resolution fixture with a truth file.

## Modules

### `bosun/extract/helper/` (new package)

- `client.py` — `HelperClient(base_url, model, timeout_s)`. One method
  `read_image(png_bytes, prompt, schema) -> str` over
  `/v1/chat/completions` with `temperature: 0`, `seed: 7`,
  `response_format: {"type": "json_schema", "json_schema": {...}}`,
  `max_tokens`. Injectable httpx client for tests. Also `probe() ->
  ProbeResult(ok, model_present, latency_ms, reason)`: GET
  `/api/tags` (ollama) falling back to `/v1/models`, then a warm-up
  completion on a 64×64 blank image so the model is resident and
  timed.
- `schema.py` — `refinery_schema(vocab) -> dict`: JSON schema of the
  existing provider JSON shape, with `material` as an enum of every
  vocabulary material name (upper-case, as rendered) plus `"UNKNOWN"`,
  all numeric fields `["integer","null"]`, `quality` free integer,
  `panels[].completed: boolean`. Built per capture from the loaded
  vocab (cheap; the vocab is small).
- `prompt.py` — `PROMPT_VERSION = "041.1"`, the read prompt (the
  existing one, amended: "COMPLETED panels have no TO DO / DONE
  columns; emit null") and the tiebreak prompt ("This crop shows one
  number from a table cell. Reply with the digits only.").
- `reader.py` — `HelperReader(client, vocab)`:
  - `read(img_bgr) -> RefineryScreen` with every field `source=
    "helper"`, `conf=API_CONF`, `bbox=None`, `extractor="helper"`;
    `warnings` gets `helper:<model>@<PROMPT_VERSION>`.
  - `reread_cell(img_bgr, bbox) -> str | None`: crop with the
    `reread_digits` padding, ×4 cubic zoom, schema `{"digits":
    string pattern ^[0-9]+$}`.
- `merge.py` — `merge(ocr: RefineryScreen, helper: RefineryScreen,
  tiebreak: Callable[[Quad], str|None] | None) -> MergeReport`; the
  algorithm is below. Pure, fully unit-testable with synthetic
  screens.
- `health.py` — `HelperStatus` (off / probing / ready(model,
  latency) / unreachable(reason) / slow(latency)) and
  `start_helper(config) -> HelperReader | None` used once per
  session by `app.py`. `slow` = warm-up above 20 s: the sysmem-
  fallback smell; the helper stays enabled but the status says so.

### Merge algorithm (`merge.py`)

Inputs are both validated (`validate_screen` on each, so materials
are uuids and qualities snapped). Output is the OCR screen mutated in
place (it owns the boxes) plus a report.

1. **Panels**: pair by `order_no.value` when both sides have one,
   else by index left-to-right. Unpaired helper panel → appended,
   all fields `source="helper-only"`, `LOW_CONF`. Unpaired OCR panel →
   kept, fields `source="ocr-only"`, `LOW_CONF`.
2. **Rows within a panel**: pair greedily by `(material uuid,
   quality)`, then by material alone, then by index for leftovers.
3. **Merged-cell split**: an OCR row whose yields are all `None` and
   whose quality raw has ≥ 6 digits is matched to the helper row whose
   digits `quality+yield(+todo+done)` concatenate to that raw; on a hit
   the OCR row takes the helper's values with `source="agreed"`
   (`conf 0.96`, `status OK`), bbox kept on the quality cell.
4. **Per field** (quality, yield, todo, done, order_no, station,
   total):
   - equal → `source="agreed"`, `conf=max(ocr.conf, 0.96)`, `OK`.
   - differ → `status=LOW_CONF`, `source="ocr≠helper"`; pre-filled
     value = helper's when OCR status ∈ {LOW_CONF, UNMATCHED,
     MISSING} or `ocr.conf < 0.9`, else OCR's; the other reading goes
     in `Field.alt = (value, source)` (new optional attribute).
   - one side `None` → the other side's value, `conf 0.8`,
     `source="helper"`/`"ocr"`, `LOW_CONF`.
5. **Rows only in OCR**: `material.value is None` → removed, report
   `vetoed.append(raw)`; otherwise kept, `LOW_CONF`, `"ocr-only"`.
   **Rows only in helper**: appended, `bbox=None`, `"helper-only"`,
   `LOW_CONF`.
6. **Tiebreak**: for every `"ocr≠helper"` field with a bbox, call
   `tiebreak(bbox)`; equal to one side → that side becomes the
   pre-fill, `conf=0.85` (still < 0.9, still highlighted),
   `source="tiebreak→ocr"|"tiebreak→helper"`; equal to neither →
   unchanged. Report keeps the triple.
7. `screen.extractor = "local-ocr+helper"`; report carries counts
   (agreed, disagreed, vetoed, helper-only, ocr-only, tiebreaks) and
   timings for the scan log.

### `bosun/ledger/captures.py` (new) + `db.py` v2

- `captures_dir() = ~/.bosun/captures/`; `retain_image(img, source)
  -> Path` writes `YYYYMMDD-HHMMSS-<source>.png` (lossless) and
  prunes by mtime to `config.captures_keep` files (image + sidecars
  count as one capture).
- `retain_result(path, kind, payload)` writes `<stem>.<kind>.json`,
  kind ∈ {`ocr`, `helper`, `merged`, `confirmed`, `dismissed`}, where
  `confirmed` is `screen.to_dict()` after the dialog (user edits
  included, `source="user"` marks them). The reader outputs are kept
  because calibration needs the raw readings, not only the truth.
- `db.py` v2: `ALTER TABLE scan_events ADD COLUMN capture_path TEXT
  NOT NULL DEFAULT ''` and `ADD COLUMN readers TEXT NOT NULL DEFAULT
  ''` (free-text summary, e.g. `ocr 1.9s · helper qwen3-vl:8b 2.4s ·
  agreed 11 / disagreed 1 / vetoed 1`). `log_scan` gains the two
  kwargs; `recent_scans` returns them; the main-window log line shows
  `readers` on the `parsed` row.

### `bosun/config.py`

```json
"helper": {"enabled": true, "base_url": "http://127.0.0.1:11434",
           "model": "qwen3-vl:8b-instruct", "timeout_s": 30},
"captures": {"keep": 200}
```

`Helper` dataclass (`enabled, base_url, model, timeout_s`) and
`Config.helper`, `Config.captures_keep`. Env overrides
`BOSUN_HELPER_URL`, `BOSUN_HELPER_MODEL`, `BOSUN_HELPER=0` to disable.
Defaults make an ollama user with the model pulled work with zero
config; nothing else changes for everyone else (probe fails fast,
helper off, status says why).

### `bosun/app.py`

- Startup: `helper = start_helper(config)` on a worker thread so the
  window appears immediately; status label `vision helper: …`
  updated via the existing `Bridge` signal pattern; a `Retry` button
  re-probes.
- `handle_capture`: `path = retain_image(img, source)`; run OCR and
  `helper.read` on a two-worker `ThreadPoolExecutor` (OCR releases
  the GIL inside onnxruntime; the helper is HTTP); helper failure or
  timeout → OCR-only with a warning line, never an error; `merge(...,
  tiebreak=helper.reread_cell)`; `record("parsed", readers=…,
  capture_path=path)`; after the dialog `retain_result(path,
  "confirmed"|"dismissed", …)`.
- Replace-mode providers (`config.extractor != "local-ocr"`): path
  unchanged, helper skipped, retention still on.

### `bosun/ui/confirm.py`

- Tooltip per cell from `Field.source/conf/alt`: e.g. `agreed · OCR
  0.62 + helper`, `OCR 968 ≠ helper 896 · tiebreak sided with helper`,
  `helper only — not seen by OCR`.
- Context menu / `Ctrl+Space` on a highlighted cell: *Use other
  reading* swaps `value` ↔ `alt`. `_apply_edits` is unchanged (it
  reads cell text).
- Header line under the station row: `read by OCR + qwen3-vl:8b-instruct ·
  2 disagreements · 1 row vetoed` or `read by OCR only (helper off)`.
- Rows with `source="helper-only"` get the caution background on the
  whole row and no bbox-based anything (none exists today anyway).

### `bosun/ui/sounds.py`

- New recipe `scanning_assisted`: `_scanning()` samples plus a sonar
  sweep layer, a soft sine gliding 520 → 780 Hz over ~0.35 s, repeated
  every 1.3 s, gain ~0.05 with the same edge fade, so it rides on the
  hum without masking the data-stream blips. Same 4 s length. Added
  to `RECIPES`; no `VERSION` bump needed (a new name has no stale
  cache). `ensure_wav`/`play_sound` unchanged.
- `app.py handle_capture` picks the cue from session state before
  anything runs: `cue("scanning_assisted" if helper is not None else
  "scanning")`. The choice is the *engaged* state, not the outcome: a
  timeout later still had the sweep, and the dialog header explains.
- Test: `test_sounds` renders the new recipe, asserts length equals
  the plain hum and that the two differ in spectral content (RMS of
  the difference above a floor), nothing finer.

### `bosun/replay/__main__.py` (new CLI)

`uv run python -m bosun.replay [--captures DIR] [--fixtures DIR]
[--readers ocr,helper,merged] [--helper-url] [--model] [--json OUT]`

- Corpus = every `<stem>.png` with a `<stem>.confirmed.json` (retained
  captures) plus every `fixtures/**/*.png` with a `*.truth.json`
  (hand-written, same shape as `confirmed`).
- For each reader: run, validate, compare to truth with the same
  row-pairing as the merge; emit per class: **rows** precision/recall
  (parasite = emitted row not in truth), **merged-cell split rate**
  (truth rows whose OCR raw had ≥ 6 digits and no yields: fraction
  ending with correct values), **quality exact-match**, **yield/todo/
  done exact-match**, **order-number** correct rate and false-flag
  rate (correct but `conf < 0.9`), **station** match, **seconds per
  capture**. Header records model, PROMPT_VERSION, the endpoint's
  reported model digest, git sha.
- Output: a Markdown table to stdout and the JSON to `--json`; the
  pilot pastes the table into `tasks.md` under T12.
- Runs in the container; the helper endpoint is reached as
  `http://host.docker.internal:11434`.

## Threading, timing, failure

- Order of reading (revised 2026-11-10 after the first live capture):
  OCR first, then the helper by panel crops from OCR geometry
  (`helper/crops.py`, `pipeline.read_helper`), then tiebreaks. Wall
  time ≈ OCR + 1–2 s per panel + 0.5 s banner + tiebreaks; measured
  ~7 s for three panels. The read runs on a worker thread in the app
  (`bridge.read_done`), captures queue, the hum loops until the ping.
- (superseded) Wall time per capture ≈ max(OCR, helper) + tiebreak.
  Helper timeout 30 s (config); on timeout the OCR result goes to
  the dialog with `warnings += "helper timed out"`.
- The session gate is the probe. No per-capture reloads; the user is
  told (README) to run ollama with `OLLAMA_KEEP_ALIVE=-1`.
- Vocabulary refresh: schema is built from the vocab at read time, so
  a new material appears in the enum on the next capture after the
  vocab cache refreshes.

## Testing

- Unit (fast, container): `test_helper_schema` (enum from vocab,
  UNKNOWN present, numeric nullability), `test_helper_reader` (fake
  httpx client; request carries temperature 0, seed, response_format;
  response → screen with helper provenance), `test_merge` (agreement,
  disagreement pre-fill rule both ways, merged-cell split, parasite
  veto, helper-only row, ocr-only matched row kept, tiebreak sides
  with each reader and with neither, panel pairing by order and by
  index), `test_captures` (write, sidecars, prune to N, nothing
  pruned under N), `test_ledger` (v2 migration from a v1 DB, new
  columns round-trip), `test_config` (helper defaults, env
  overrides), `test_replay` (synthetic corpus → expected metrics).
- Golden (`ocr` marker): the new native fixture passes OCR-alone with
  the parasite row flagged or vetoed per the existing contract.
- Live (`helper` marker, skipped unless `BOSUN_HELPER_URL` is set):
  one end-to-end read of the native fixture through a real endpoint,
  asserts schema-valid output and the six/one row counts.
- `tests/` only, never colocated (house rule).

## Risks and their checks

- **Structured output unverified for Qwen3-VL on ollama** → T0 is a
  host `curl` against the running ollama with the real schema before
  any code depends on it. Fallback if it fails: prompt-only JSON plus
  the existing `_extract_json`, with the enum enforced in code (the
  veto survives, the "cannot emit" guarantee doesn't).
- **4K PNG payload** (~9.5 MB base64 per request) → MEASURED in T0
  (2026-11-10): the payload is harmless locally (prefill 1.8 s for
  4.3 k image tokens) and resolution is decisive — at 1920 px the
  instruct model dropped 2 of 7 rows (duplicate-material rows
  collapse), at native 3840 px it read 7/7. `MAX_WIDTH` is 3840:
  4K goes through untouched, larger screens downscale to it.
- **Correlated errors** between a helper read and its own tiebreak →
  tiebreak never clears a highlight (spec); replay reports tiebreak
  accuracy separately so the pilot can see whether it helps at all.
- **Disk**: 200 × ~4 MB ≈ 800 MB default; `captures.keep` is a
  setting and the folder is named in the main window.
- **Docker-side replay reaching the host endpoint** → compose gets
  `extra_hosts: host.docker.internal:host-gateway`.

## Owner actions (not code)

- Install ollama on the gaming box, `ollama pull qwen3-vl:8b-instruct`
  (NOT the bare `:8b`, which is the thinking checkpoint — T0), set
  `OLLAMA_KEEP_ALIVE=-1` and `OLLAMA_CONTEXT_LENGTH=8192` (32 k default
  = 10.3 GB resident, 8 k = 6.6 GB), and in the NVIDIA control panel
  set *Prefer no sysmem fallback* for ollama.
- Play: every confirmed capture now feeds the corpus. The pilot (T12)
  needs ~30 confirmed captures to say anything; the 5 fixtures bridge
  the gap on day one.
