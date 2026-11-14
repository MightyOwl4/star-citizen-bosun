# 042 — Boxes: tasks

Dependency-ordered. `[P]` = can run in parallel with its neighbours.
Web tests in `web/tests/`, run with `docker compose run --rm web npm
run test:run` at the repo root (and `tsc -b` for the typecheck);
desktop tests in `desktop/tests/`, run with `make test` in `desktop/`.
Each task ends green on the files it touches; targeted test files
while working, the full suites before T6 and before T13. Commits are
feature-sized and only when asked.

## T1 — Precision: the last two-decimal edges (web) [P]

`EditHoldingsDialog` min/step `0.001` for SCU rows; `LogisticsView`
and `NewTransitDialog` print holdings through `formatQty`. Tests:
the two view tests assert `0.722 SCU`; the dialog test accepts
`0.722`. Own commit: "web: milli-SCU everywhere a holding is typed or
shown".

## T2 — Capacity vocabulary [P]

`shared/vocab/box-capacities.json` (`capacities_scu: [1,2,4,8,16,24,
32]`, description with the game facts of 2026-11-12). Web:
`lib/boxes.ts::CAPACITIES` imports it. Desktop: `extract/boxes/
vocab.py::CAPACITIES_SCU` copy + `tests/test_boxes_vocab.py` that
reads the shared file when the repo root is reachable from the
container, else skips with a reason.

## T3 — Migration 00080: `holding_boxes`, channel `scan`, two RPCs

Per plan: table + index + RLS through the parent holding + explicit
grants; `holding_change_context()` whitelist gains `scan`;
`set_holding_boxes(p_holding_id, p_boxes jsonb)`;
`replace_scanned_boxes(p_location_uuid, p_recorded_build, p_scan
jsonb)`. Both security invoker, both round to 3 places, both reject
a capacity off the set or a fill above it with a clear message.
Smoke as `authenticated` with the jwt GUC (memory: owner-run psql
bypasses RLS): a user cannot write boxes under another user's
holding; `replace_scanned_boxes` leaves unseen pairs untouched;
empty `p_boxes` returns a holding to unboxed. **Owner: apply to dev
and prod on the day, insert the `_migrations` row.**

## T4 — Web boxes: lib + api [P after T3]

`lib/boxes.ts` (`sumBoxes`, `isStale`, `staleSince`, `validateBox`,
`describeBox`, `fillIsFull`); `lib/api/boxes.ts` (`useHoldingBoxes`
over `fetchAllPages` into `Map<holdingId, BoxRow[]>`,
`useSetHoldingBoxes` via `withChannel(rpc, {channel:'edited'})`,
query keys per the architecture contract, invalidations of holdings
+ boxes). Database types extended by hand. Tests:
`tests/lib/boxes.test.ts`, `tests/lib/api/boxes.test.ts`.

## T5 — Web boxes: dialog disclosure, tier hover, history label

`EditHoldingsDialog`: Boxes disclosure per material SCU row (table of
count × capacity · fill · full toggle · remove; add row with the
capacity select; "Set total from boxes"; stale chip with date and
both numbers). `TierTable`: hover text lists boxes; stale holdings
reuse the warn glyph with the stale text. History (031): `scan` →
"scanned" with the location. Tests:
`tests/components/EditHoldingsDialog.test.tsx` (disclosure renders
for SCU materials only, add/remove/full, set-total calls the RPC
with round3 fills, stale chip), the history label test. Changelog
entry drafted (new minor).

## T6 — Web cut green, stage review

Full web suite + `tsc -b`; `docs/changelog-<next>.md` draft. The web
cut is independently shippable here (manual boxes, precision).

## T7 — Desktop config + sweep capture [P after T2]

`config.py`: `sweep_hotkey`, `sweep_fps`, `sweep_max_s`.
`capture/sweep.py`: `Sweep`, `SweepFrame`, the hold listener (pynput
press/release) with the toggle fallback when only RegisterHotKey
delivers, the time cap, the frame thread at `1/sweep_fps` recording
`GetCursorPos` per frame (a `grab` and `cursor` injectable for
tests). Tests: `test_config` additions, `test_sweep.py` (cadence with
a fake clock, cap, toggle mode, no frames after release).

## T8 — Tooltip reader: find, warp, parse, helper, merge [P]

`extract/boxes/models.py`; `tooltip.py::find_tooltip` (OpenCV quad
near the cursor), `warp`, `parse_tooltip` (vocab-resolved name,
quality, capacity snapped to the set, fill, 3-decimal); `helper.py::
read_tooltip` with `prompt.BOX_PROMPT` (`042.1`) and
`schema.box_schema()`; `merge.py::merge_box` on a per-field merge
extracted from 041's `_row_parts` (041's `test_merge.py` stays
green). Tests: `test_tooltip_parse.py` (word lists incl. a thousands
quality, a missing capacity, a fill above capacity → red),
`test_tooltip_find.py` (synthetic tinted frames, three skews),
`test_box_merge.py` (agree / dispute / helper-only / tiebreak).

## T9 — Tiles and dedupe [P]

`tiles.py::count_tiles`, `stack_count_near`, sharpest-frame pick;
`dedupe.py::cluster` + majority. Tests: `test_tiles.py` (synthetic
grid words: `866Q`, `X3`, pairing by proximity), `test_dedupe.py`
(two clusters, a revisit, a stacked tile → count 3, a lone tile →
count 1).

## T10 — Sweep pipeline + retention + replay

`extract/boxes/pipeline.py::read_sweep` (frames → tooltips → OCR ‖
helper → merge → dedupe → tiles → station → warnings) on the worker;
retention of the sharpest frame + tooltip crops + sidecars under
`captures_keep`; `bosun.replay --kind boxes` grading per field and
detection rate; `scan_events.source='sweep'`. Headless CLI flag
`bosun.extract --sweep <dir of frames>` for fixtures. Tests:
`test_box_pipeline.py` with fake readers, `test_captures` additions,
`test_replay` additions.

## T11 — Sync: client factoring, fetch, diff, replace

`sync/client.py` (the httpx PostgREST client + headers the refinery
push uses, now shared); `sync/boxes.py::fetch_pairs`, `diff`,
`replace_scanned` with `x-bosun-channel: scan`. Tests:
`test_sync_boxes.py` (fake transport: select filters, RPC payload
shape and rounding, channel header, failure → exception, nothing
sent on an empty scan), the refinery push tests unchanged.

## T12 — Confirm dialog for boxes + app wiring

`ui/confirm_boxes.py` (location cell + picker via `_apply_station`,
default = remembered `last_box_location` (amber) or the header read,
red and Confirm disabled when neither; the confirmed pick is saved),
diff table with expandable box rows, highlight rules, legend,
geometry `boxes`); `app.py`: sweep listener → `handle_sweep` through
the queue and worker, hum/status, fetch on the worker, dialog on the
UI thread, push, retain confirmed, scan-log line. Tests:
`test_confirm_boxes.py` (headless: problems list, edits, picker
override), `test_app_sweep.py` if the 041 app tests allow it.

## T13 — Desktop cut green, README, changelog, stage review

Full desktop suite + ruff; `desktop/README.md` section (sweep key,
hold vs toggle, what the dialog shows, the capture folder); the
changelog entry gains the desktop half; Capture page on the web gets
a "Box scan" paragraph under the capture instructions (experimental,
like the helper section). Version: web next minor, desktop 0.3.0.

## T14 — Corpus spike and reader verdict (owner + Claude)

Owner: 20–30 kiosk screenshots with tooltips, 3+ locations, several
angles, some stacked tiles hovered. Claude: fixtures under
`fixtures/<build>/freight/` with truth files, golden tests, replay
over OCR / helper / merged, per-field numbers into the spec; verdict
recorded ("plain" or "helper recommended") and the status line
wording set from it. Settles whether a stack's tooltip repeats the
count.

## T15 — Pages: scrolling the warehouse (decided 2026-11-14; BUILT 2026-11-14, field test pending)

The collection becomes a sequence of pages (spec, game facts
"Scrolling: pages"). `BoxSession` gets `page` (1-based) and
`flip_page()`; a shot carries its page; `hovered()` clusters within
a page only; the grid is read once per page and `tiles` summed over
pages; `progress_lines()` and the summary say "page N". Collecting
window: a *Next page* button plus a key (poll like the snapshot
key, config `sweep.page_key`, default `rshift`), the title shows the
page. The pipeline's dedupe radius clusters by (page, cursor): reads
of different pages never merge, and `_coverage_warnings` compares
against the summed tiles. Evidence and sidecars record the page.
README: "scroll, press Next page, hover on — never hover a tile on
two pages; the app counts it twice by design." Tests: session page
flip, dedupe across pages, config key. Done when one scrolled
warehouse reads end to end in the field.

## Not in this feature (parked, see spec)

Pledge/trade/transit ↔ box linking, ship cargo grids, the commodity
kiosk, fine-tuning, moving boxes as boxes between locations.
