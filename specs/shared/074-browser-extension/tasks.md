# 074 — The browser extension, and "Load in SPViewer": tasks

In order; each ends with its own tests green. `[ ]` open, `[x]` done.

## The extension, skeleton

- [x] T1 `extension/`: package, TypeScript, esbuild bundling into
  plain scripts, `docker-compose.yml`, vitest. A build writes
  `dist/` with the manifest (version copied from `package.json`) and
  a `--dev` build adds `https://bosun.localhost/*`. `test.yml` gains
  the `extension` job (typecheck, tests, build).
- [x] T2 The manifest as planned (`storage`, `scripting`, Bosun's
  site, spviewer.eu optional) and the test that reads the built files
  and fails on `fetch(`, `XMLHttpRequest`, `WebSocket` and on the
  development origin in a release build.
- [x] T3 `integrations/index.ts` (the list: id, name, site, sentence,
  protocol) and `background.ts` keeping the switches. Turning one on
  asks the browser for the site and registers the integration's
  scripts; refusing leaves it off; turning it off gives the site
  back.
- [x] T4 `options/`: the list with switches, the sentence under each,
  the version, the docs link.
- [x] T5 `bosun.content.ts`: the mark on the page's root element, at
  load and on every change of a switch.

## Web, the button without SPViewer yet

- [x] T6 `lib/extension.ts`: reads and watches the mark; posts a
  hand-over and waits for the answer. `extension.test.ts`: no mark,
  integration off, protocol too low, on.
- [x] T7 `useVehicles` selects `class_name`; `VehicleRow` carries it.
- [x] T8 `lib/handover.ts` with `handover.test.ts`: crafted, loose,
  shop q500, stock, empty on purpose, a gun under a mount, a jump
  drive under its quantum drive, a mining module under its laser; and
  each way of failing the check (no class name, wrong type, wrong
  size, a slot the blueprint does not have, quality out of range) →
  stock part handed over, part named.
- [x] T9 `components/LoadInSpviewer/`: the button and the popup in
  its states (no extension, integration off, too old, held-back parts
  with Continue), the link to the zip by the site's own version, the
  docs link. On `ShipPage` and `SharedShipPage`.
- [x] T10 `bosun.content.ts` takes a hand-over from the page's own
  window and origin only, checks its shape, passes it to the
  background, answers `accepted` or `refused` with the reason. The
  background opens the SPViewer tab and holds the hand-over for it in
  session storage.

## The SPViewer integration

- [x] T11 Fixtures: the port lists read from SPViewer's page
  (Cutlass Black, MOLE), cut to what the tests need. Entries saved by
  SPViewer itself were not taken as fixtures: the merge is tested
  against the shape read from its script, and T16 tries it for real.
- [x] T12 `entry.ts`, pure, with its tests: path → page port; every
  port of a touched category written (Bosun's, else the existing
  entry's, else the page's); craft qualities on crafted parts only;
  other categories of an existing entry kept; an unreadable entry
  replaced whole; ports and class names that could not be carried
  collected; the name and its numbering.
- [x] T13 `page.ts`: waits for the ports (15 s), reads the numbering
  and what sits on each port, and the item list for "does SPViewer
  know this class name". Answers "could not read" plainly.
- [x] T14 `content.ts`: the check before writing (database, store,
  fields); the note (ship id → entry number, entry name) and the rule
  "still there and still that name"; writes the entry; nothing
  written when the check or T13 fails.
- [x] T15 Loading: after one reload of the page (so SPViewer's own
  list has the entry), `page.ts` opens the loadout manager and presses
  Load on the entry by its name; 5 s for each button, then stop. The
  one line at the top of the page: loaded / saved, load it yourself /
  needs a newer extension, and what was not carried over.
- [ ] T16 By hand, on the local stack with the development build: a
  small hull, a turreted one, a miner with modules, a ship with a
  jump drive; a second hand-over after changing missiles and a paint
  in SPViewer; two unnamed ships of one hull; a renamed entry; the
  integration off; an old protocol. What does not match between the
  two sites is written down here.
  - 2026-12-29, the owner: **M80** passed (components, craft levels,
    jump drive). **MOLE** passed (three lasers, one with three module
    ports where the stock laser has two, modules, craft levels).
  - Found on the way and fixed: the settings page's switch fell back
    off (the background refused its own settings page); the quality
    badge read 500 on crafted parts (SPViewer shows the mean of the
    slots, which the entry did not carry).
  - Still to try: a turret with guns, a second hand-over after
    changes in SPViewer, two unnamed ships of one hull, a renamed
    entry.

## Releasing

- [x] T17 `release-web.yml`: `extension-build` and
  `extension-attach` as planned. The workflow has no manual run, so
  neither job has run: the build half is the same commands as the
  `extension` job of `test.yml`; zipping and attaching are first seen
  for real on the release that carries the extension.
- [x] T18 `RELEASING.md`: the two files to look for on a web release;
  bumping the extension's version.

## Docs and the rest

- [x] T19 `docs-site`: the reference page **The Bosun extension**;
  **Load in SPViewer** on the fleet guide and the ship screen's
  reference page.
- [ ] T20 `PrivacyPage` paragraph (done); `changelog.ts` line for
  the release that first carries it (written at release time).
- [x] T21 `CLAUDE.md`, `ARCHITECTURE.md`, `README.md`: the new
  package.

## The owner's

- [ ] T22 The owner's look: install from the zip of a real release,
  one ship end to end.
- [ ] T23 After the release: the note to SPViewer's author (outside
  this specification, recorded here so it is not forgotten).
