# 042 — Boxes: plan

*Drafted 2026-11-12 from the answered spec. Shared scope: one
migration + one vocabulary file, a web cut that stands alone, a
desktop cut that lands on it. Container-first as always; tests in
`web/tests/` and `desktop/tests/`, never colocated.*

## Shape in one paragraph

A new detail table `holding_boxes` hangs under `holdings` the way
`holding_slot_qualities` does (00035): rows of (capacity, fill,
count), absence = unboxed. **Stale is derived, not stored**: a holding
is stale when its quantity differs from the sum of count × fill of its
boxes; the "since" date is the newest box row. Two RPCs write boxes:
`set_holding_boxes` (web, one holding, manual) and
`replace_scanned_boxes` (desktop, one location, many pairs, atomic).
Capacities are a closed vocabulary in `shared/vocab/`. The web gains a
Boxes disclosure inside the existing edit-holdings dialog and three
precision fixes. The desktop gains a second hotkey that *sweeps*
(frames at a capped rate while held, cursor position per frame), a
tooltip reader built from 041's crop → OCR ‖ helper → merge stack, a
tile-count reader, a dedupe by cursor cluster, the station read, and
a diff dialog whose confirm calls the RPC. The scan replaces only the
(material, quality) pairs it saw.

## Current state that the plan builds on

- `holdings` (00006, quality as value since 00007, quality required
  for materials since 00032): merge key (user, material, item,
  location, quality); `quantity numeric` unbounded. Every write goes
  through the `holdings_audit` trigger → `holding_changes`, with a
  channel from `holding_change_context()` (00057: `x-bosun-channel`
  header, whitelist `added|edited|deleted|trade|transit|craft|uncraft
  |patch|equip|lost`). History (031) renders the channel.
- `holding_slot_qualities` (00035) is the precedent for detail rows:
  FK cascade, RLS through the parent holding, explicit grants.
- Web rounds to the milli-SCU since 022 (`lib/quantity.ts`:
  `round3`, `formatQty`). Two-decimal leftovers: `EditHoldingsDialog`
  step/min 0.01, `LogisticsView` and `NewTransitDialog` `toFixed(2)`.
  `RefineryOrdersPanel` prints cSCU ÷ 100 to two places and stays.
- `EditHoldingsDialog` edits quantity and quality per holding row;
  opened from the materials views (`CraftingMaterialsView`,
  `CommoditiesView`, `StashPage` …) over `TierTable` rows.
- `withChannel(builder, ctx)` (`lib/api/channel.ts`) sets the history
  headers on a PostgREST call; `fetchAllPages` is mandatory for bulk
  reads (hosted max-rows 1000).
- Desktop: `capture/hotkey.py` fires one callback per press
  (RegisterHotKey with MOD_NOREPEAT + a pynput hook, debounced). It
  cannot see a release. `grab_primary_monitor()` returns one frame.
- Desktop reader stack (041): `extract/helper/{client,crops,prompt,
  schema,reader,merge,pipeline}`; `extract/local_ocr/{engine,layout}`
  (`find_station`, `reread_digits`); `extract/models.py::Field` with
  provenance and `alt`; `ui/confirm.py` (highlight rules, swap,
  provenance tooltips, `_apply_station` over the vocab's locations);
  `ui/geometry.py`; `ledger/captures.py` (retain image + JSON
  sidecars, prune); `ledger/db.py` v2 `scan_events.readers`;
  `sync/refinery.py` (httpx client to PostgREST as the signed-in
  user); `bosun.replay`.
- Desktop `app.py`: `pending` queue + one worker thread, `cue(loop)`,
  `busy_label`, `read_finished()`.

## Shared

### `shared/vocab/box-capacities.json` (new)

`{"description": …, "capacities_scu": [1, 2, 4, 8, 16, 24, 32]}`.
Web imports it. Desktop keeps a copy in `extract/boxes/vocab.py` with
a test that reads the shared file when the repo root is mounted (the
040 precedent: domain rules are copies, tests keep them equal).

### Migration `00080_boxes.sql`

- `holding_boxes`: `id identity`, `holding_id bigint references
  holdings on delete cascade`, `capacity_scu numeric not null check
  (capacity_scu in (1,2,4,8,16,24,32))`, `fill_scu numeric not null
  check (fill_scu > 0 and fill_scu <= capacity_scu)`, `count integer
  not null check (count > 0)`, `source text not null check (source in
  ('scan','manual'))`, `written_at timestamptz not null default
  now()`. Index on `holding_id`. RLS "own rows" through the parent
  holding, mirrored from 00035. Explicit grants to `authenticated`
  (least-privilege rule: every table-creating migration carries its
  Data API grants).
- `holding_change_context()`: whitelist gains `scan`. Same signature,
  so `create or replace` is safe (no second overload).
- `set_holding_boxes(p_holding_id bigint, p_boxes jsonb) returns
  numeric` — security invoker: checks the holding is the caller's and
  a material (unit `scu`), deletes its box rows, inserts the given
  ones with `source='manual'`, sets `quantity = round(sum(count ×
  fill), 3)`, returns the new quantity. Empty `p_boxes` deletes the
  rows and leaves quantity alone (back to unboxed). Channel comes from
  the request header as today (`edited`).
- `replace_scanned_boxes(p_location_uuid uuid, p_recorded_build text,
  p_scan jsonb) returns integer` — security invoker; `p_scan` is
  `[{material_uuid, quality, boxes:[{capacity, fill, count}]}]`. Per
  pair: upsert the holding at (caller, material, location, quality)
  with `quantity = round(sum, 3)`, `unit='scu'`; replace its box rows
  with `source='scan'`. One transaction; returns pairs written. The
  desktop sends `x-bosun-channel: scan`, so History reads "scanned".
  Pairs absent from `p_scan` are never touched (spec 6).
- Applied to dev and prod immediately when written, with the
  `_migrations` row inserted by hand (memory: ledger bookkeeping).

## Web

### `lib/boxes.ts` (pure, tested)

`CAPACITIES` from the vocab; `sumBoxes(rows)` (round3);
`isStale(quantity, rows)` (rows non-empty and sum ≠ quantity, with a
0.0005 tolerance); `staleSince(rows)` = max `written_at`;
`validateBox({capacity, fill, count})`; `describeBox(row)` → `3 × 4
SCU · full` / `1 × 1 SCU · 0.722`; `fillIsFull(row)` (fill =
capacity).

### `lib/api/boxes.ts`

`useHoldingBoxes()` — all of the user's box rows via `fetchAllPages`,
keyed per the architecture contract, selected into a `Map<holdingId,
BoxRow[]>`; `useSetHoldingBoxes()` — `rpc('set_holding_boxes')`
wrapped in `withChannel(…, {channel:'edited'})`, invalidating holdings
and boxes. Database types extended by hand as for the other RPCs.

### UI

- `EditHoldingsDialog`: each material row gets a **Boxes** disclosure
  (hidden for `count` units and for items): a small table (count ×
  capacity, fill, full toggle, remove), an add row with the capacity
  as a select over the vocabulary, a "Set total from boxes" button
  that writes through `set_holding_boxes`, and a stale chip ("boxes
  stale since 2026-11-08 · total 1.766, boxes 2.166") when
  `isStale`. Editing the quantity by hand while boxes exist is
  allowed and simply makes it stale, as the spec says.
- `TierTable` cells: when a holding has boxes, the hover text lists
  them, and a stale holding gets the existing warn glyph with the
  stale text. No new column.
- History (031): channel `scan` labelled "scanned"; the row text names
  the location.
- Precision: `EditHoldingsDialog` min/step `0.001`; `LogisticsView`
  and `NewTransitDialog` use `formatQty`. Nothing else prints two
  places for a holding.

### Tests

`web/tests/lib/boxes.test.ts` (sum, stale, validate, describe),
`web/tests/lib/api/boxes.test.ts` (payload shape, channel header),
`web/tests/components/EditHoldingsDialog.test.tsx` (disclosure,
stale chip, set-total path), the precision assertions in the two
view tests. Changelog entry under a new minor version.

## Desktop

### `config.py`

`sweep_hotkey: str = "<ctrl>+<alt>+z"`, `sweep_fps: float = 4.0`,
`sweep_max_s: float = 20.0`. The refinery hotkey is untouched.

### `capture/sweep.py` (new)

- **Hold detection.** A pynput `keyboard.Listener` tracks press and
  release of the sweep combo (the hook mechanism the module already
  uses). RegisterHotKey cannot report a release, so when only the
  registered hotkey is delivered (the hook suppressed by the game's
  raw-input mode, the case `hotkey.py` documents), the sweep is a
  **toggle**: press starts, press ends, `sweep_max_s` ends it anyway.
  Both modes report which one is active in the status line.
- **Frames.** A daemon thread grabs `grab_primary_monitor()` every
  `1/sweep_fps` s and records `user32.GetCursorPos()` with each
  frame (reading the OS cursor is passive; nothing is sent). Output:
  `Sweep(frames: list[SweepFrame(img, cursor_xy, t)])`. At 4 fps a
  three-second sweep is twelve frames.
- Hum loops from the first frame (041 `cue(loop=True)`); status:
  "sweeping · 7 frames", then "reading 4 tooltips".

### `extract/boxes/` (new package)

- `vocab.py`: `CAPACITIES_SCU`, equality test against the shared file.
- `models.py`: `BoxRead(material: Field[str], quality: Field[int],
  capacity: Field[int], fill: Field[float], count: Field[int],
  tile_xy: tuple[int,int])`, `BoxScreen(location: Field[str] | None,
  location_source: Literal["header","remembered","none"], boxes:
  list[BoxRead], tiles_per_quality: dict[int,int], extractor,
  warnings)`. The kiosk does not name its location (spec, revised
  2026-11-13): `location` is the header strip when it resolves, else
  the remembered last pick (`state.json: last_box_location`), else
  None.
- `tooltip.py` (built 2026-11-13): `find_tooltip(frame, cursor_xy,
  scale) -> Quad | None` — OpenCV over a bright mask (> 90: the
  one-pixel border peaks ~150 with anti-aliased shoulders): long thin
  horizontal and vertical runs, a top and a bottom run of matching
  extent (the hovered tile's highlight frame can fuse into one, so
  the shorter run's extent wins), a drawn side, a perimeter score on
  a softened mask, aspect 1.8–9. The **corner rule** (owner,
  2026-11-13) picks among candidates: the tooltip's top-left corner
  sits ≈15 px down-right of the cursor at 5120 (accepted −20…+80 px
  in x; in y at most 80 px below the cursor, any distance above,
  since the panel's bottom pushes the tooltip up with the left offset
  kept). No warp: the tooltip is screen-space UI, flat however the
  kiosk is viewed; `crop_tooltip` is a padded plain crop.
  `parse_tooltip(words, vocab) -> BoxRead` over OCR words grouped
  into lines: title → material (base-name vocab match), `CAPACITY …
  N SCU` → capacity snapped to the vocabulary or flagged, a content
  row with a bare number (quality, snapped to the material's ladder)
  and `N SCU` (fill, ≤ capacity); capacity present without a content
  row = empty. `Capacity: 1000 µSCU` (another item) → capacity
  UNMATCHED with the raw kept; the pipeline passes such reads over.
  The hovered tile's highlight frame (a one-pixel green glow) is an
  optional tile locator for later; the cursor already names the tile.
- `helper.py`: `read_tooltip(crop, client) -> BoxRead` with
  `prompt.BOX_PROMPT` and `schema.box_schema()` (material enum from
  the vocab, quality 0–1000, capacity enum, fill number, count
  integer). Reuses `HelperClient` and the 041 conventions
  (deterministic, versioned prompt `042.1`).
- `merge.py`: `merge_box(ocr: BoxRead, helper: BoxRead | None) ->
  BoxRead` — field-wise agreement/dispute exactly as 041's cell
  merge, tiebreak by a zoomed re-read of the disputed field's box
  (`reader.reread_numbers`). A small generalisation of 041's
  `_row_parts` over a field list is extracted so both callers share
  it; the refinery merge is not otherwise touched.
- `tiles.py` (built 2026-11-13): `count_tiles(words, pitch) ->
  dict[int,int]` over one frame's OCR words — quality labels
  `^(\d{1,4})\s*[QqOo]$` (the OCR reads `874Q` clean at 0.99), stack
  chips `^[Xx×]\s*([0-9Il|!?]{0,3})$` (the `1` of `X1` comes back as
  `1`, `!`, `?` or nothing: lookalikes map to 1, no digits reads as
  an unread chip that counts one), each label paired with the one
  chip up-and-right of it within a tile (nearest-to-expected first,
  a chip claimed once). A chip without a label is an empty container,
  not a tile of ore. `tile_pitch(words)` from row neighbours of the
  chips, else the labels, else 9 × label height, else 350 px at 5120.
  `stack_count_near(words, xy, pitch)` for the hovered tile; `merge_counts`
  takes the MAX per quality over several frames since a tooltip hides
  a label in any one frame and never adds one. `sharpest(frames)` by
  Laplacian variance. Material is artwork: counts are per quality.
- `dedupe.py` (built 2026-11-13): `cluster(reads, radius)` by cursor
  position ONLY, centroid-assigned in frame order (a cluster is a
  tile, whatever the frames read on it; a slow pass cannot chain
  neighbours as single linkage would), radius 0.45 × pitch; `vote`
  per field — most read value wins, ties by confidence; no strict
  majority → LOW_CONF; the runner-up kept as `alt` (`"vote"`) for the
  dialog's swap; `empty` votes too; `count` from `stack_count_near`
  through a callback, else 1.
- `pipeline.py` (built 2026-11-13): `read_sweep(sweep, vocab, helper,
  remembered=(name, uuid)) -> SweepOutcome` (screen + sidecars +
  timings, `readers_line()` "ocr 1.3s · helper 3.8s · 6 tooltips /
  5 tiles", `header_line()` as 041). Order: OCR every frame's tooltip
  (cheap crops) → cluster + vote → the helper ONCE PER TILE on the
  voted read's crop (eighty frames, five tiles: five calls, not
  eighty), each waited for the helper timeout, the first failure
  stopping the asking → `merge_box` with a local tiebreak (the zoomed
  digit re-read, `engine.reread_digits`, no network) → empties out and
  counted → grid counts off three frames (sharpest, first, last) →
  location: header strip `PERSONAL INVENTORY - <name>` through the
  station resolver when it names a known station (the kiosk seen so
  far prints the placeholder `LOCATION`), else the remembered pick,
  else none → warnings ("3 of 4 tiles of q500 hovered", "2 boxes
  hovered, 1 tile of q874", "q517 hovered, no tile label read", "1
  empty box skipped", "no tooltip found in N frames", "helper …
  — OCR only"). Seams `frame_reader` / `grid_reader` / `helper` are
  injectable. Runs on the existing worker thread. Headless:
  `bosun.extract --sweep DIR [--scale S] [--location NAME]` over a
  `dump_sweep` folder (`frame-NNN.png` + `frames.json`).

### `sync/boxes.py` (new)

- `fetch_pairs(client, location_uuid, pairs) -> dict[pair,
  Before]` — `holdings` + `holding_boxes` for the scanned pairs, as
  the signed-in user (the refinery push's httpx client and headers,
  factored into `sync/client.py` so both share it).
- `replace_scanned(client, location_uuid, build, screen) -> int` —
  one `rpc/replace_scanned_boxes` call with `x-bosun-channel: scan`.
- `diff(before, screen) -> list[DiffRow]`: material, quality, before
  qty, scanned qty, delta, box rows, warnings.

### `ui/confirm_boxes.py` (new)

A dialog in `ui/confirm.py`'s idiom (same palette, highlight rules,
provenance tooltips, swap, geometry memory under the name `boxes`):
location cell with picker (reuses `_apply_station`; amber "last
used" when remembered, red + Confirm disabled when none), a table
Material · Quality · Before · Scanned · Δ · Boxes, rows expandable to
their box rows (count × capacity · fill), amber on any uncertain
field or a tile-count warning, red on an invalid one (capacity off
the vocabulary, fill > capacity). Confirm → `replace_scanned`;
Cancel → nothing. Legend as 041.

### `app.py`

Dwell collecting (built 2026-11-13 evening, the default,
`sweep.mode: dwell`): the chord (`start_hotkey_listener`, slot 2) or
the *Collect boxes* button toggles a session — `BoxSession` +
`CollectWindow` (`ui/collect_boxes.py`, non-modal, topmost, geometry
`collect`) + `DwellWatcher` (`capture/dwell.py`: poll 20 Hz, dwell
0.4 s, still 4 px, re-arm after 40 px). Each shot: shutter cue on the
poller thread → `session.add_shot` on a one-worker pool (OCR-only
`read_frame`, grid read from the first shot) → the window's line +
ping (box) / buzz (no tooltip) → progress "q874: 1 of 4 tiles". Done
(or the chord) stops the watcher, waits for in-flight reads, and
passes `session.to_sweep()` to `handle_sweep` → the sweep pipeline
(`read_sweep` over the shots: vote, helper once per tile, dedupe,
location) → retain (sharpest frame + crops + sidecars) → `fetch_before`
+ `diff` (network, on the worker) → the review dialog on the UI
thread → `push_boxes` → remember the location → retain confirmed.
Cancel / the window's X discards (`scan_events` 'dismissed').
`sweep.mode: hold` keeps the `SweepController` + `start_sweep_listener`
burst. `scan_events` gets `source='sweep'`, `readers` as today
("ocr 1.2s · helper 3.8s · 4 tooltips / 5 tiles").

### Retention and replay

Full frames at 5120×2160 are ~14 MB each; a sweep would be 150+ MB.
Retain (built 2026-11-13): the sharpest full frame as the capture
image (stem `…-sweep`) plus one tooltip crop per tile beside it,
`<stem>.tip<N>.png` with N the representative read's frame index,
and the `.ocr.json` / `.helper.json` / `.merged.json` /
`.confirmed.json` sidecars (`BoxScreen.to_dict()`, `kind: "boxes"`;
the ocr sidecar also records frames, tooltips, the sharpest frame's
cursor and whether it had a tooltip) under the existing
`captures_keep` prune. `bosun.replay --kind boxes` grades the
tooltip readers per field (material, quality, capacity, fill, empty)
over retained crops with a confirmed sidecar and over kiosk fixtures
with a `*.boxes.truth.json` (cursor, scale, values; `"tooltip":
false` for a detection-negative frame), plus the finder's detection
rate over the frames that carry a cursor. The count is the grid's,
not a reader metric. First run over the two Lorville fixtures: OCR
2/2 exact, detection 2/2, 0.2 s per sample.

### Tests

`desktop/tests/test_boxes_vocab.py`, `test_tooltip_parse.py` (regex
and vocab resolution over word lists), `test_tooltip_find.py`
(synthetic frames: a dark quad on a tinted background at three
skews), `test_tiles.py`, `test_dedupe.py` (two clusters, one
revisit), `test_box_merge.py`, `test_box_diff.py`, `test_sync_boxes.py`
(RPC payload, channel header, fake transport), `test_sweep.py` (frame
cadence and cap with a fake grabber and clock; toggle fallback),
`test_confirm_boxes.py` (headless rules). Golden tests arrive with the
spike corpus under `fixtures/<build>/freight/`.

## Threading, timing, failure

Sweep thread → queue → worker (read + fetch) → UI (dialog) → worker
(push). Idle estimate per tooltip: OCR ~0.3 s, helper ~1–2 s on a
small crop; a five-box sweep ~8 s idle, 3–5× under game load (041
measurement). No endpoint: OCR only, dialog says so. Fetch fails: the
dialog opens with "before" blank and a red note, confirm disabled
until retry succeeds. RPC fails: outcome `failed` in the scan log,
nothing partial (one transaction).

## Order of work (tasks follow this)

1. Precision fixes (web, tiny, own commit).
2. Vocab file + migration 00080 + RPCs, applied to dev and prod.
3. Web boxes: lib, api, dialog disclosure, tier hover, history label,
   tests, changelog.
4. Desktop sweep capture + tooltip reader + tiles + dedupe +
   pipeline, with synthetic tests.
5. Desktop sync + diff dialog + app wiring + retention + replay.
6. Corpus spike (owner captures) → golden tests → reader verdict
   ("plain" / "helper recommended") recorded in the spec.

## Risks and their checks

- **Release not visible to the hook** under the game's raw-input mode
  → toggle fallback plus the time cap; status line names the mode.
- **Tooltip detection under tint and glare** → the spike's detection
  rate; the synthetic tests only prove the geometry.
- **Tile counts are per quality**, two materials at one quality blur
  the warning → warning text says "q500 tiles", never a gate.
- **Stack tooltip** may or may not carry the count → `count` comes
  from the tile label near the cursor; the tooltip is a fallback.
- **Bulk reads** of `holding_boxes` → `fetchAllPages` from day one.
- **Dialog precision**: inputs parse as strings and round3 before
  the RPC; the RPC rounds again.
- **Nothing automated**: the sweep reads the screen and the cursor
  position, never moves or sends anything (RESEARCH.md posture).

## Owner actions (not code)

- Apply 00080 to dev and prod when written (with the ledger row).
- The corpus: 20–30 kiosk screenshots with tooltips, three or more
  locations, several angles; a few with stacked tiles hovered, to
  settle whether the tooltip repeats the count.
- Choose the sweep hotkey if `<ctrl>+<alt>+z` collides with a game
  bind.
