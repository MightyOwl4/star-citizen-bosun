# 075 — plan

Desktop only. Four parts, built in this order; each stands on its own
and can be field-tested before the next.

## What the code does today (read 2026-12-30)

- `BoxSession.add_shot` (`extract/boxes/session.py`) reads a shot with
  `read_frame` on the single `bosun-session` worker, keeps the
  `BoxRead` in a `Shot` and **drops the crop**. The first three shots
  of a page are also read whole for the grid.
- At Done, `to_sweep()` hands over the frames only. `read_sweep`
  (`extract/boxes/pipeline.py`) calls `frame_reader` on **every frame
  again**, reads three whole frames per page for the grid (the page's
  sharpest, first and last), votes, then `_helper_reads` asks the
  helper for each voted read's crop on one worker, one after the
  other, and `merge_box` merges **in place**.
- Nothing logs how long a sweep's read took (`ocr_ms`, `helper_ms`
  exist on the outcome and reach only the review's readers line).
- The review (`ui/confirm_boxes.py`) already refetches the ledger when
  the place is changed: `refetch_pairs` and `relocate(uuid)`, with a
  per-place cache `ledger[uuid]`.
- Settings (`ui/settings.py`) is one function building groups into two
  columns, with one `getters` map and one Save.

## Part 1 — Settings in tabs

- `QTabWidget` in `show_settings_dialog`; the `group()` helper takes
  the tab's layout. Tabs and groups as in the spec. "Hotkeys & box
  scan" splits: the two chords go to **General → Hotkeys**; mode,
  snapshot key and page key go to **Scanning → Box scan**.
- `getters`, `settings_problems` and Save stay as they are: one map,
  one validation, one write. `settings_problems` returns words only,
  so a new pure function `problem_tab(message) -> tab` (a small table
  of the label each message starts with) lets Save bring the first
  problem's tab to the front. Tested without Qt.
- The last tab is remembered in `~/.bosun/ui.json` beside the window
  geometries (`ui/geometry.py`: one more key, same file).
- No option changes name, key or default. `test_settings.py` and
  `test_confirm_dialogs_build.py` cover the dialog building.

## Part 2 — One OCR read per shot, and the timing

- `Shot` keeps the whole `TooltipRead` (read, quad, crop), not only
  the `BoxRead`. The session also keeps the grid words it read, by
  frame index.
- `Sweep` (`capture/sweep.py`) gains two optional fields, empty for a
  hold-mode sweep: `tooltip_reads: dict[int, TooltipRead | None]` and
  `grid_words: dict[int, list[WordBox]]`. `to_sweep()` fills them.
- `read_sweep`: for a frame present in `tooltip_reads` it takes that
  read (a **deep copy**, since merge and vote mutate) and does not
  call `frame_reader`; for a grid frame present in `grid_words` it
  does not call `grid_reader`. Everything after is untouched.
- The equivalence test (the spec's "the result does not change"): run
  the existing sweep fixtures through `BoxSession` + `read_sweep` with
  and without the carried reads, with a fake reader that counts calls;
  assert equal `BoxScreen`, equal sidecar, and zero second reads.
  `test_golden_boxes.py` and `test_replay_boxes.py` must pass
  unchanged.
- Timing: `add_shot` measures each read (`ocr_ms` on the `Shot`, into
  `frame_reads` with evidence on). `read_sweep` splits its time into
  tooltips, grid and helper. The app logs one line per sweep:
  `sweep read: N shots · ocr … s (M reused) · grid … s · helper … s`.

## Part 3 — Reading ahead

### A pure scheduler

New module `extract/boxes/ahead.py`, no Qt, no threads, time passed
in — so every rule of the spec is a plain unit test:

```python
class Ahead:
    def shown(self, stop, frame_index, kind, now)   # a result reached the window; kind: whole | torn | skip
    def next(self, now) -> int | None               # the frame to ask the helper about now, or None
    def started(self, frame_index)
    def answered(self, frame_index, read)           # kept by frame index
    def failed(self, error)                         # stops the asking for the session
    def state(self, stop) -> waiting | reading | read | none
    def progress(self) -> (done, wanted)
    def due(self, now) -> float | None              # when to look again
    reads: dict[int, BoxRead]                       # what the final read can reuse
```

Rules it implements: a stop is eligible 2 s after its latest result
was shown; a newer shot of the stop replaces the candidate and drops
its answer; eligible torn stops go before eligible whole ones, each
group in order taken; one read at a time; after `failed` nothing more
is offered.

Which shot of a stop is asked about: its latest whole one, else its
latest torn one. The final vote may pick another shot of that tile;
that one is then asked at Done. Wasted read, never a wrong result.

### The worker and the wiring (`app.py`)

- A one-thread executor `bosun-helper-ahead` per session, created only
  when the helper is on, answering (`helper_state["reader"]`) and the
  setting is on. Otherwise there is no `Ahead` at all and the code
  path is today's.
- On `shot_read` the GUI thread calls `ahead.shown(...)` and arms a
  single-shot `QTimer` for `ahead.due()`. On the timer, and after each
  answer, it asks `ahead.next()` and submits `helper.read(crop)`;
  answers come back over two new bridge signals (`ahead_read`,
  `ahead_failed`).
- Timeout: the client's own request timeout is the helper setting's
  `timeout_s` already; a read that raises is `failed`. No waiting on a
  future from the GUI thread.
- The live line: `merge_box(copy.deepcopy(ocr_read), helper_read)` and
  `settle_quality`, then `session._describe`. The session's own reads
  are never touched, so the final read starts from the same reads as
  today.
- A torn stop the helper completed counts as a box for the window's
  progress and for the Done button; the session gets a small map
  `completed: dict[stop, BoxRead]` for that. The final read does not
  use it.

### Done

- `finish_collecting` waits for OCR as today (`finish_when_idle`),
  then for the one helper read in flight, then starts the final read.
- `read_sweep` gains `helper_reads: dict[int, BoxRead]` (by frame
  index): `_helper_reads` asks only for the voted crops not in it.
  The collecting window stays open with its bar until the final read
  returns, then closes as today.
- Equivalence test for this part: the same shots with every helper
  read supplied ahead, with some, and with none give the same screen.

As built (2026-12-30): the reads made ahead ride on the `Sweep`
(`helper_reads`, `helper_ms`, `helper_error`) like the OCR reads of
part 2, not as a `read_sweep` argument; `helper_error` set means the
helper stopped answering during the session and the final read asks
for nothing more. `read_sweep(on_helper_read=…)` reports the final
read's helper progress for the window's bar. The helper hums whenever
it reads ahead (owner's ask after the first field scan: a helper that
never started should be heard as silence): `ui/sounds.Hum` steps aside
for the shutter, the ping and the buzz, which share winsound's one
channel, and comes back after each while a read is in flight.

Added 2026-12-31 after the first big field scan (48 shots, helper all
read ahead, yet 13.6 s of grid OCR at Done): turning the page says the
page left is complete, so `BoxSession.read_page_grid` reads its grid
frames the final read will want (first, last, sharpest) on the session
worker, behind any shot still waiting. Only the last page's are left
for Done. Kept simple on the owner's word: no reading in pauses, no
guessing when a page is done. The whole-frame evidence pictures are
written after the review opens, and a second log line splits the time
after the read.

### The collecting window (`ui/collect_boxes.py`)

- A row's text gains a mark after the glyph: waiting `·`, being read
  (an eye glyph), read `+`. Final glyphs chosen at build time against
  the fonts the window uses.
- A new status `PENDING` for a torn row waiting for the helper:
  amber background, ranked between NONE and BOX. It falls back to
  NONE (red) when the helper fails or cannot complete it.
- Footer: a thin `QProgressBar` with its percentage, hidden without an
  `Ahead`; and one line for "helper not answering — OCR only".

### The setting

`sweep.read_ahead` (bool, default true) in `config.py` `SETTINGS`;
a checkbox on **Scanning → Box scan**. It applies when Bosun starts,
like the rest.

## Part 4 — Check again in the review

- A button **Check again** in `show_confirm_boxes_dialog`, shown when
  `fetch_before` is given and a place is set.
- It drops `ledger[uuid]` for the current place and runs the existing
  `relocate(uuid)` path, which refetches, rebuilds the rows from the
  screen as edited, and repaints. Edits live in the screen's boxes,
  so they survive by construction; a test pins it (edit a value, drop
  a row, check again with a changed ledger).
- The fetch is a network call on the GUI thread today (the
  place-change path does the same); it is kept that way and the
  button shows "checking…" for its length. A failure leaves the
  review as it was and says why in the place's note line.
- The scan log gets one entry per press (`sweep`, `rechecked`), so the
  history shows why the review's numbers moved.

## Docs (same commits as the parts they describe)

- Settings window page: the four tabs; every option page's "Where to
  find it" line.
- New option page "Read ahead while collecting"; the OCR priority
  page's place.
- Collect window page: marks, bar, torn lines; Confirm boxes page:
  Check again; the Scan your boxes guide: retakes are a choice.
- Screenshots of the Settings and collecting windows are the owner's
  to retake.

## Not verified by tests (field, by the owner)

- That reading ahead is felt as faster at a real kiosk, and what it
  does to the game's frame rate there.
- The 2 s wait: right, too eager or too slow.
- Glyphs and bar at the collecting window's size on the 5120 display.
- The lag of the first results after a pause, now with numbers.

## Commitment check

No new capture, no new reader of the screen, no new destination. Two
timing figures join the local evidence file. See the spec.
