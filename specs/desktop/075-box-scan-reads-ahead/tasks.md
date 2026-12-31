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

- [x] T5 `Shot` keeps the `TooltipRead`; the session keeps its grid
      words by frame; `Sweep` carries both; `to_sweep()` fills them.
- [x] T6 `read_sweep` takes carried reads (deep copies) and skips
      `frame_reader` / `grid_reader` for them.
- [x] T7 Equivalence test: same screen and sidecar with and without
      carried reads; no second read (counting fake). Golden and replay
      tests unchanged.
- [x] T8 Timing: per-shot `ocr_ms`; the sweep's tooltips / grid /
      helper split; one log line per sweep; evidence sidecar fields.
- [x] T9 **Owner's field test**: a scan on the dev build; read the new
      log line together. Decides nothing about Part 3 but gives the
      baseline. 2026-12-31, 48 shots: 13.6 s of grid OCR at Done, the
      helper all read ahead.

## Part 3 — Reading ahead

- [x] T10 `extract/boxes/ahead.py`: the scheduler, with unit tests for
      every rule (2 s after shown, a retake drops the answer, torn
      before whole, order taken, one at a time, stop after a failure,
      progress).
- [x] T11 `read_sweep(helper_reads=…)`: ask only for what is missing;
      equivalence test with all, some and no reads supplied.
- [x] T12 `config.py`: `sweep.read_ahead`, default on; the checkbox on
      Scanning → Box scan; tests.
- [x] T13 `app.py`: the per-session worker, the timer, the two bridge
      signals, the live merge on a copy; no `Ahead` without a helper
      that answers. Done waits for the read in flight.
- [x] T14 `ui/collect_boxes.py`: the marks, the PENDING row, the bar,
      the "helper not answering" line; window tests.
- [x] T15 Degrading: helper off, helper failing on the first read,
      helper failing mid-session (pending rows turn red, supplied
      values stay), setting off — each a test. Tested in the scheduler,
      the window and the final read; the glue in `app.py` (no `Ahead`
      without a helper or with the setting off) has no test of its own
      and is the field test's to see.
- [x] T16 Docs: new option page, Collect window page, the Scan your
      boxes guide.
- [x] T17 **Owner's field test** at a kiosk, helper on and off.
      2026-12-31, helper on, 53 shots over pages: 53 of 53 read ahead,
      5.5 s left at Done (one grid frame), review up 1 s after; Check
      again used twice, then pushed. Helper off not field-tested.

## Part 4 — Check again

- [x] T18 The button, the refetch through `relocate`, "checking…", the
      failure note; test that edits and dropped rows survive.
- [x] T19 The scan log's `rechecked` entry.
- [x] T20 Docs: Confirm boxes page.

## Closing

- [x] T21 `desktop/README.md`, `ARCHITECTURE.md` if a sentence there
      went stale; the spec's status line.
- [ ] T22 Release notes for the desktop release this rides on (the
      owner asks for the release).
