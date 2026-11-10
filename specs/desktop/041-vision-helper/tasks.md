# 041 — Vision helper: tasks

Dependency-ordered. `[P]` = can run in parallel with its neighbours.
Tests live in `desktop/tests/`, run with `make test` in `desktop/`
(container). Each task ends green on the files it touches; the full
suite runs before T13.

## T0 — Prove structured output on the real endpoint (owner + Claude)

Owner: ollama installed, `ollama pull qwen3-vl:8b-instruct`, `OLLAMA_KEEP_ALIVE=-1`.
Claude: host `curl` to `localhost:11434/v1/chat/completions` with
today's Ruin screenshot (downscaled to 1920 px), the refinery prompt,
`temperature 0`, and a `response_format` JSON schema whose `material`
is an enum of the vocabulary. Record: schema honoured yes/no, wall
time, output. Decides whether `schema.py` is enforcement or
validation-only. **Gate for T3.**

## T1 — Native fixture + truth file [P]

Copy the 2026-11-09 Ruin screenshot (two completed orders) to
`fixtures/4.10-LIVE/refinery/ruin_2completed_native.png` and write
`ruin_2completed_native.truth.json` by hand from the image (order 1:
STILERON 330/253, STILERON 517/112, CORUNDUM 793/54, LARANITE 698/25,
RICCITE 325/156, RICCITE 870/33, total 636; order 2: CORUNDUM 886/570,
total 570). Write truth files for the four existing 4.9.0 fixtures
from their golden tests. Golden test for the native fixture: OCR
alone yields the right rows or flags/vetoes extras (existing
contract).

## T2 — Capture retention + ledger v2 [P]

`ledger/captures.py` (`retain_image`, `retain_result`, prune to
`keep`), `db.py` schema v2 (`capture_path`, `readers`), `config.py`
`captures.keep` (default 200). Wire `retain_image` at the top of
`handle_capture` and `retain_result("confirmed"|"dismissed")` after
the dialog, for every extractor mode. Main window: a line naming the
folder. Tests: `test_captures`, `test_ledger` (v1→v2 migration),
`test_config`.

## T3 — Helper client, schema, prompt, reader

`extract/helper/{client,schema,prompt,reader}.py`. Refactor
`vision_api._call_openai` into a shared function taking
`response_format/temperature/seed` (its test must stay green).
`HelperReader.read` and `reread_cell`. Cap at native 4K (3840 px)
before encoding (T0: 1920 px loses rows). Tests with a fake httpx client: request shape, provenance
on every field, UNKNOWN material → `value None`, tiebreak returns
digits only. Depends on T0's verdict for the enforcement flag.

## T4 — Config + health probe + session gate + status UI

`config.py` `Helper` dataclass with defaults and env overrides;
`helper/health.py` (`probe`, warm-up, `slow` threshold, status enum);
`app.py` startup probe on a worker thread, status label, Retry
button. Tests: `test_config` additions, `test_helper_health` with a
fake client (reachable / model missing / unreachable / slow).

## T5 — Merge algorithm

`helper/merge.py` exactly as planned, plus `Field.alt`. Tests
(`test_merge`): agreement, both pre-fill directions, merged-cell
split, parasite veto, matched ocr-only row kept, helper-only row
appended, panel pairing by order number and by index, station and
total handling, report counts. Pure code, no I/O. Depends on T3's
`RefineryScreen` provenance conventions only.

## T6 — Tiebreak

`merge(..., tiebreak=reader.reread_cell)`: crop from the OCR bbox,
sides with one reader or neither, conf capped at 0.85, source
`tiebreak→…`, triple in the report. Tests extend `test_merge` with a
fake tiebreak callable. Depends on T3, T5.

## T7 — Pipeline wiring

`app.py handle_capture`: ThreadPoolExecutor(2) running OCR and
helper, timeout → OCR-only with warning, `merge`, `record(parsed,
readers=…, capture_path=…)`, `retain_result` for `ocr`/`helper`/
`merged` sidecars. `extract/__main__.py` gains `--helper` (uses the
same code path; prints the merge report to stderr). Replace-mode
providers untouched. Smoke test via the CLI on the native fixture
with a fake endpoint (test) and the real one (owner run, recorded in
T12). Depends on T2–T6.

## T7b — Assisted scanning hum [P]

`ui/sounds.py` recipe `scanning_assisted` (hum + sonar sweep layer,
same length) in `RECIPES`; `handle_capture` chooses it when the helper
is engaged for the session, plain `scanning` otherwise. Test in
`test_sounds`: renders, same length as the hum, audibly different
(RMS of the difference above a floor). Owner listens once over game
audio at the calibrated volume and says whether the sweep carries.
Depends on T4 (engaged state), can be built against a stub before it.

## T8 — Confirm dialog provenance

Tooltips from `source/conf/alt`, *Use other reading* swap (context
menu + `Ctrl+Space`), header line, whole-row caution for helper-only
rows. No change to `_apply_edits`. Headless test of the tooltip/
header text builders; GUI behaviour checked by the owner (`make dev`,
host-run exception already granted for this app). Depends on T5.

## T9 — Replay CLI

`bosun/replay/__main__.py`: corpus discovery (retained + fixtures),
readers `ocr|helper|merged`, metrics per class as planned, Markdown
table + JSON, header with model/prompt/digest/sha. Compose:
`extra_hosts: host.docker.internal:host-gateway`. Tests
(`test_replay`): synthetic corpus of three sidecars with known
errors → exact expected metrics; fixture truth files parse.
Depends on T1, T3, T5.

## T10 — Live test marker [P]

`helper` pytest marker, one end-to-end test on the native fixture
against `BOSUN_HELPER_URL` (skipped when unset): schema-valid reply,
6 + 1 rows, station Ruin. Depends on T3, T1.

## T11 — Docs

`desktop/README.md` "Vision helper" section (ollama install, pull,
keep-alive, NVIDIA sysmem setting, config keys, what the status line
means, the captures folder, the replay command). `docs/changelog-
<next>.md` entry. Spec/plan status lines updated.

## T12 — Pilot (owner + Claude, after ~30 confirmed captures)

Run `bosun.replay` with readers `ocr,helper,merged` on the retained
corpus + fixtures; paste the table here; decide per the spec's gate
(merged beats OCR alone, never worse on any class). Try `qwen3-vl:4b`
and record. Fix the prompt version if changed. Decide default
`enabled` for the release.

## T13 — Release

Full `make test` + `make lint`, version bump, changelog, build.
Commit only when asked (house rule).

## Not in this feature (parked, see spec)

Freight kiosk reader, commodity kiosk reader, free-text → ledger,
cloud providers in the helper role, fine-tuning, a corpus-trained
calibration classifier (needs the corpus T2 starts collecting).

## Status (2026-11-10)

| Task | State | Notes |
|---|---|---|
| T0 | done | 2026-11-10 against ollama 0.40.16 on the RTX 5090: schema honoured on both APIs → `constrain=True` stays. Verdicts: default model `qwen3-vl:8b-instruct` (the bare `:8b` tag is the thinking checkpoint), `MAX_WIDTH` 3840, owner sets `OLLAMA_CONTEXT_LENGTH=8192`; status line now shows resident GB / ctx. Table below. |
| T1 | done | `fixtures/4.10.2-LIVE/refinery/ruin_2completed_native.{png,truth.json}` (14 MB lossless PNG) + truth files for the four 4.9.0 fixtures; `tests/test_golden_native.py`. Test vocab gained CORUNDUM, LARANITE, RICCITE, TARANITE. |
| T2 | done | `ledger/captures.py`, ledger v2, `config.captures_keep`; 18 tests. |
| T3 | done | `extract/helper/{client,schema,prompt,reader}.py`; shared `openai_chat_image` in vision_api; `Field.alt`; 8 tests. |
| T4 | done | `config.Helper`, `helper/health.py`, main-window status line + Retry; 6 tests. |
| T5 | done | `helper/merge.py`; 15 tests. |
| T6 | done | tiebreak inside merge, wired through `pipeline.read_capture`. |
| T7 | done | `helper/pipeline.py` (headless orchestration, 5 tests), `app.py handle_capture`, `bosun.extract --helper`, retention sidecars, scan-log `readers`. **Deviation:** the merged screen is never re-validated (validation would re-bless disputed cells); readers are validated individually before the merge. |
| T7b | done | `scanning_assisted` recipe; owner listening test pending. |
| T8 | done | tooltips, right-click / Ctrl+Space swap, header line; 5 headless tests. GUI check pending (`make dev`). |
| T9 | done | `bosun.replay` (+ `extra_hosts` in compose); 8 tests. Fused-cell detector uses ≥5 digits (completed rows fuse 3+2). |
| T10 | done | `tests/test_helper_live.py`, marker `helper`, skipped without `BOSUN_HELPER_URL`. |
| T11 | done | README section, `docs/changelog-0.12.0.md` (draft). |
| T12 | **pending** | needs the corpus + a running endpoint. OCR-only baseline over the 5 fixtures below. |
| T13 | pending | after T12. |

### T0 result: native fixture (Ruin, 2 completed orders, 7 truth rows), schema on

| served tag | checkpoint | API | width | wall | rows exact | notes |
|---|---|---|---|---|---|---|
| `qwen3-vl:8b` | thinking Q4_K_M | /v1 | 1920 | 41.9 s | 1/7 (4 emitted) | 4.2 k chars of reasoning; duplicate-material rows collapsed, materials shifted |
| `qwen3-vl:8b` | thinking | /api/chat `think:false` | 1920 | 12.4 s | 1/7 | `think:false` ignored (separate thinking checkpoint, not hybrid); 330→530 |
| `qwen3-vl:8b` | thinking | /api/chat | 3840 | 15.9 s | 6/7 then cut | all rows found, 330→390, output hit `max_tokens` 2048 (`done_reason: length`) |
| `qwen3-vl:8b-instruct` | instruct Q4_K_M | /api/chat | 3840 | 6.1 s | **7/7** | prefill 4322 tok 1.8 s, 409 output tok 2.0 s, no reasoning |
| `qwen3-vl:8b-instruct` | instruct | /v1 (the app path) | 3840 | 11.1 s* | **7/7** | identical JSON; *includes a context reload, warm ≈ 6 s |
| `qwen3-vl:8b-instruct` | instruct | /api/chat | 1920 | 8.7 s | 5/7 (5 emitted) | both duplicate-material rows dropped, nothing wrong |

Residency (ollama `/api/ps`): 32 k default context → 10.3 GB; `num_ctx`
8192 → 6.6 GB; 12288 → 7.3 GB. One 4K capture is ~4.3 k image tokens
+ prompt + ≤0.6 k output, so 8 k is the right session setting. The
schema enum held every time (materials only from the vocabulary).
The thinking model's VRAM plateau the owner saw in Task Manager was
that 10.3 GB on top of a ~5 GB desktop baseline; the drop was the
default 5-minute keep-alive expiring (no `OLLAMA_*` variables were
set at check time).

### First live capture (2026-11-10 19:37) — findings and fixes

Three processing orders, Ruin, 5120 × 2160, `r_displayinfo` on, fed as
a file. Scan log: `ocr 1.9s · helper 5.9s · agreed 37 / disagreed 2 /
ocr-only rows 1 / tiebreaks 2 / split 1`; dialog up after ~11 s with
the window "Not Responding" from 5 s on (screen recording, sampled at
0.5 s). Sidecars in `~/.bosun/captures/20261110-193651-file.*`.

| finding | evidence | fix |
|---|---|---|
| window frozen + silent after the 4 s hum | GUI-thread read; hum is a one-shot clip | read on a worker thread (`bridge.read_done`), captures queue, hum loops (`SND_LOOP`) until the ping, `reading…` status line |
| helper dropped STILERON 681 in panel 3, every attempt | whole-screen read; row-count / name-list schema variants moved it to the wrong panel instead | helper reads per-panel crops from OCR geometry (`helper/crops.py`, `read_helper`): 4/4 rows, ~1.5 s per panel |
| station logged as `RUIN STATION //MODULE-FD67 MIGHTYOWL4 Carrent ptayer …` | overlay + USER field on the title baseline | `find_station` stops at the first gap > 2 letter heights |
| fused OCR cells lost the 1-digit DONE column (`330658655`) | helper 330/658/655/4 did not concatenate equal | prefix split: corroborated cells agreed, tail helper-only flagged |
| fused OCR-only row left red/empty (`681182182`) | no helper row to pair | zoomed strip re-read fills the cells flagged; OCR digits as `alt` when they differ |
| helper 19.7 s on the host for the same capture the container read in 5.1 s (20:42) | host `urllib` to `localhost:11434` = 2.1 s per connection, `127.0.0.1` = 0.001 s: Windows tries ::1 first, ollama listens on IPv4 only; ~9 connections per capture | client rewrites `localhost` → `127.0.0.1`, keeps one `httpx.Client` for the session; default URL changed |

Later the same evening: the dialog drops the to do / done columns
(hidden pair as evidence on the yield cell, `confirm.yield_evidence`)
and draws a rule above each order's first row (`OrderEdges`).

Re-read of the same capture after the fixes (`bosun.extract --helper`):
9/9 rows, station `RUIN STATION`, all three order numbers agreed; the
two rows OCR fused show the right values flagged amber (helper
one-sided / tiebreak), the rest agreed. `ocr 4.4s · helper 5.1s`
(container CPU for OCR; host is ~2 s).

### Baseline: OCR only, fixture corpus (2026-11-09, prompt 041.1)

| metric | ocr |
|---|---|
| captures | 5 |
| s_per_capture | 8.2 (container CPU) |
| station_match | 1.000 |
| rows_truth | 26 |
| rows_exact | 0.885 |
| parasite_rows | 0 |
| missed_rows | 0 |
| fused_unsplit | 0 |
| quality / yield / todo / done exact | 0.885 |
| confident_wrong_cells | **0** |
| flagged_right_cells | 0 |
| order_correct | 1.000 |
| order_false_flag | **0.455** |

Reading: the three misses are the compressed Icarus rows (both) and
the corrupted q517 Ruin row, all flagged, never confident-wrong. The
order-number false-flag rate (45 %) is the user's third complaint made
measurable. The native 4K fixture read 7/7 with no parasite row from
file; the live 3-of-4 parasite incidents were hotkey captures, so the
corpus of retained live captures is what the pilot must score.
