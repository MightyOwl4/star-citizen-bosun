# 075 — tasks

In order. Every task ends with `make test` and `make lint` green in
`desktop/` (in Docker). A part is committed when its tasks are done.

## Part 1 — Settings in tabs

- [x] T1 `ui/settings.py`: four tabs (General, Scanning, Logbook,
      Notifications), groups moved as in the plan; one getters map,
      one Save.
- [x] T2 `problem_tab()` (pure) and Save bringing the first problem's
      tab to the front; tests.
- [x] T3 The last tab remembered in `ui.json`; test.
- [x] T4 Docs: Settings window page and every option page's "Where to
      find it".

## Part 2 — One OCR read per shot, and the timing

- [ ] T5 `Shot` keeps the `TooltipRead`; the session keeps its grid
      words by frame; `Sweep` carries both; `to_sweep()` fills them.
- [ ] T6 `read_sweep` takes carried reads (deep copies) and skips
      `frame_reader` / `grid_reader` for them.
- [ ] T7 Equivalence test: same screen and sidecar with and without
      carried reads; no second read (counting fake). Golden and replay
      tests unchanged.
- [ ] T8 Timing: per-shot `ocr_ms`; the sweep's tooltips / grid /
      helper split; one log line per sweep; evidence sidecar fields.
- [ ] T9 **Owner's field test**: a scan on the dev build; read the new
      log line together. Decides nothing about Part 3 but gives the
      baseline.

## Part 3 — Reading ahead

- [ ] T10 `extract/boxes/ahead.py`: the scheduler, with unit tests for
      every rule (2 s after shown, a retake drops the answer, torn
      before whole, order taken, one at a time, stop after a failure,
      progress).
- [ ] T11 `read_sweep(helper_reads=…)`: ask only for what is missing;
      equivalence test with all, some and no reads supplied.
- [ ] T12 `config.py`: `sweep.read_ahead`, default on; the checkbox on
      Scanning → Box scan; tests.
- [ ] T13 `app.py`: the per-session worker, the timer, the two bridge
      signals, the live merge on a copy; no `Ahead` without a helper
      that answers. Done waits for the read in flight.
- [ ] T14 `ui/collect_boxes.py`: the marks, the PENDING row, the bar,
      the "helper not answering" line; window tests.
- [ ] T15 Degrading: helper off, helper failing on the first read,
      helper failing mid-session (pending rows turn red, supplied
      values stay), setting off — each a test.
- [ ] T16 Docs: new option page, Collect window page, the Scan your
      boxes guide.
- [ ] T17 **Owner's field test** at a kiosk, helper on and off.

## Part 4 — Check again

- [ ] T18 The button, the refetch through `relocate`, "checking…", the
      failure note; test that edits and dropped rows survive.
- [ ] T19 The scan log's `rechecked` entry.
- [ ] T20 Docs: Confirm boxes page.

## Closing

- [ ] T21 `desktop/README.md`, `ARCHITECTURE.md` if a sentence there
      went stale; the spec's status line.
- [ ] T22 Release notes for the desktop release this rides on (the
      owner asks for the release).
