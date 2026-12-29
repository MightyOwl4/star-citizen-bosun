# 042 — Boxes: container rows under holdings, and the freight kiosk scan

*Draft 2026-11-12. Status: DRAFT, awaiting review. Scope: shared
(schema + web + desktop). Research behind it:
`docs/freight-capture-feasibility.md` (the kiosk as a capture target,
pipelines A/B/C, the corpus spike) and the 041 vision helper, which
built the reader stack this feature reuses.*

## Why

The Materials ledger knows how much of an ore sits at a location and
at which quality. The game stores that ore as **boxes**: containers
of a fixed capacity, each filled to some fraction, shown nowhere but
the freight elevator kiosk. Boxes arrive from refinery transfers and
trades, get drawn down by crafting, and are exhausted one at a time.
The ledger tracks the sum; the player sees the boxes. Keeping the two
in step today means: open the kiosk, filter by ore, count tiles,
hover each for its fill, type the numbers into Bosun. It is the one
inventory chore the companion does not help with, and the place
where the ledger drifts from the game between sessions.

The 041 helper changed what is feasible. The feasibility doc's
preferred pipeline, a cheap classical crop of the tooltip and a small
vision model reading only that crop, is now a running endpoint and a
reader that already takes crops and returns schema-constrained
fields. The remaining novelty is the capture mode (a sweep, not a
single frame) and the ledger side (boxes under holdings, and a
replace-on-confirm apply).

Boxes also matter beyond the chore. Pledges (022) already promise
exact boxes (0.682 SCU) without the ledger knowing a box exists;
trade and logistics move whole boxes; crafting consumes from one. A
holding that knows its boxes is the groundwork those contexts will
lean on. This cut gives them the rows; it does not wire them.

## What

1. **Boxes are detail rows under a holding.** A holding at
   (location, material, quality) may carry box rows, each with a
   capacity, a fill in SCU and a count: the game stacks identical
   boxes on one slot (same material, quality, capacity and fill,
   which in practice means full boxes), so "3 × 4 SCU full" is one
   row with count 3, as it is one tile in the kiosk. When box rows
   exist the holding's quantity equals the sum of count × fill. When
   none exist the holding is as
   today: a quantity with no known composition. Absence means
   "unboxed", never "empty". Everything that reads holdings (lenses,
   organisations, wishlist, locker, fleet, craft log, logistics) is
   untouched: the holding stays the truth, the boxes describe it.
2. **Three-decimal precision, everywhere a quantity is entered or
   shown.** Fills are milli-SCU (0.722 SCU). The app already rounds
   to the milli-SCU since 022; the remaining two-decimal edges
   (the edit-holdings step, the transit displays) move to three. The
   refinery path keeps cSCU because that is what its screen prints;
   a cSCU value is a valid mSCU value.
3. **Boxes can be entered by hand on the web.** A holding expands to
   its boxes; the user can add, edit and remove box rows, and the
   quantity follows. Useful without the desktop app, which the
   architecture requires, and the landing place for the scan.
   **Display rule (user, 2026-11-13):** a box is drawn as
   `{box icon} {qty}` — a letter-height glyph for the size (the
   square is the 4 SCU footprint: 1 SCU one quadrant, 2 SCU the
   bottom two, 4 SCU solid; 8–32 a longer solid box with the size cut
   out) followed by the SCU inside it, full or not — except a full
   8+ box, whose glyph already says its size and gets no number. A
   stack is `{count}× {box icon} {qty}`. Full boxes of one size merge, largest
   first. One partial box is shown as itself; two or more partials
   are *churn*: one "small pieces" glyph with the box count and their
   total volume. The boxes line sits tight under its holding, and the
   exact text (`3 × 4 SCU · full`) stays as hover and accessible label.
4. **Boxes go stale, never wrong.** A quantity change through any
   path other than a scan or a manual box edit (a craft, a move, a
   refinery transfer, an edit of the total) keeps the box rows and
   marks the holding's boxes *stale* with the date they were last
   scanned. The total stays truthful; the description is dated. The
   next scan or manual box edit clears it. No path ever guesses which
   box a craft drew from. A held SCU holding with no box row at all is
   *unknown*, not stale: the Materials table marks it with a muted
   hollow box ("boxes unknown — scan or enter them") so a rescan is
   visibly owed — but only once the ledger has boxes somewhere, so a
   player who never scans is not nagged on every cell (043 follow-up,
   2026-11-15). Pieces never carry the mark.
5. **The freight kiosk scan (desktop).** A sweep capture: while the
   capture key is held, the companion captures frames at a capped
   rate and the player hovers the boxes they want read, in whatever
   order, with or without the kiosk's own filter. The companion
   detects the tooltip in each frame, reads material, quality,
   capacity and fill from it, deduplicates across frames, counts the
   tiles per quality from the grid. The location is NOT on the kiosk
   screen (Lorville freight elevator, 2026-11-13: the warehouse header
   reads "PERSONAL INVENTORY - LOCATION", a placeholder): the dialog
   asks for it, defaulting to the last location a box scan was
   confirmed at, and the header is read opportunistically in case
   the game fills it somewhere. Nothing
   touches the game: the player's hand does the hovering, the
   companion only watches the screen (RESEARCH.md posture, unchanged).
6. **The scan's scope is the scanned set.** Every (material, quality)
   pair that appears in the sweep is replaced at that location on
   confirmation: box rows and quantity. Pairs not seen are not
   touched. A four-box inventory is hovered whole with no filter; a
   sweep of only the Stileron 500 boxes replaces exactly Stileron 500.
   An incomplete sweep can therefore understate a pair, never delete
   one it did not see.
7. **The confirm dialog is a diff.** Per scanned (material, quality):
   before (the ledger), scanned (the sweep), the delta, and the box
   rows under it, with the same amber and red marking and the same
   provenance as the refinery dialog (who read it: OCR, helper, both,
   user). The location is a picker: pre-filled from the last confirmed
   box scan (marked amber, "last used") or from the header when it
   resolves to a known location (marked by its confidence); empty
   and red until chosen on a first scan. Confirm needs one. A tile
   count that exceeds the tooltips captured for that pair marks the
   row amber ("3 of 4 boxes hovered"), a warning, not a gate. Confirm
   applies the replacement for that location atomically. Nothing
   skips the dialog.
8. **The reader stack is 041's.** Tooltip crops go through the same
   two readers (local OCR, vision helper when present), blind to each
   other, merged cell by cell, tiebroken by a zoomed re-read; the
   schema constrains material to the vocabulary and the numbers to
   their ranges; fill never exceeds capacity. The corpus spike (below)
   decides whether OCR alone is shippable for this surface or the
   scan says "helper recommended" when none is present.
9. **Captures are retained and replayable.** Sweep frames (or the
   tooltip crops, if frames prove too heavy), the per-reader results
   and the confirmed diff are kept under the existing captures
   retention, and the replay command grades readers on them per
   field, as for refinery captures.

## Capture model (desktop)

- **Collect by dwell, then review (revised 2026-11-13 after the
  first field test).** Hold-to-sweep gave no cue when a box was
  taken, burned frames while the mouse travelled (slow under game
  load) and lost three tiles of five. The capture is now two steps.
  *Collecting:* the chord (or a button) opens a small collecting
  window and arms a dwell watcher that polls the OS cursor; the
  moment the cursor has rested long enough for the tooltip to draw
  and has moved since the last shot, ONE frame is taken (shutter
  cue), its tooltip is read at once and listed in the window (ping;
  buzz when nothing was read), with the grid's tile counts as the
  progress bar. *Review:* the chord again, or Done, hands the shots
  to the sweep pipeline (vote, helper, dedupe, location) and the
  diff dialog opens. Cancel discards. Polling `GetCursorPos` is the
  same passive read the sweep made per frame; nothing touches the
  game. Hold-to-sweep stays as a config option (`sweep.mode: hold`).
- **Tooltip detection is classical.** The tooltip is a high-contrast
  quad near the cursor. The companion reads the OS cursor position
  (passive, no game interaction) to anchor the search; a frame with
  no tooltip is dropped. The quad is perspective-warped flat before
  reading when the angle warrants it.
- **Deduplication.** Two frames showing the same tooltip at the same
  cursor cluster are one tile. Two identical tooltips at different
  cursor clusters are two tiles. A tile is a stack: its label's count
  (`X3`) multiplies the tooltip, so one hover of a stacked tile
  yields a box row with count 3. The tile grid gives the expected
  tile count per quality; the sweep supplies the fills and the
  per-tile counts.
- **Location** is not on the screen. The dialog carries it as a
  field with a source: `remembered` (last confirmed box scan, amber),
  `header` (the "PERSONAL INVENTORY - <name>" strip when it resolves
  through the station resolver, its own confidence), or none (red,
  required). Always overridable from the picker.

## Clarifications (answered 2026-11-12, in conversation)

- **Scan semantics: replace, scoped by what was scanned.** Merge or
  add-and-dedupe was rejected: boxes arrive from refinery and trade
  and are drawn down by crafting, so a merge drifts for good. The
  sweep is a snapshot of the pairs it contains; apply replaces those
  pairs at the location on confirmation.
- **The kiosk filter is not read.** Early thinking had the filter
  define the scope; the user may leave the filter alone for a small
  inventory. Scope comes from the scanned set itself.
- **Location is picked, not read** (revised 2026-11-13). The user
  first assumed the kiosk names its location like the refinery
  screen does; a Lorville freight elevator capture shows no name
  anywhere (the warehouse header is the literal word LOCATION). The
  dialog defaults to the last location a box scan was confirmed at,
  reads the header opportunistically, and always offers the picker.
- **Diff before apply.** The desktop app collects the scanned set as
  a snapshot, shows what was scanned against what the ledger holds,
  and replaces only on confirmation. This is the first time the
  desktop app reads holdings (it already reads refinery order
  fingerprints the same way).
- **Quality keys on the exact value**, as holdings already do: 500
  Stileron and 517 Stileron are separate rows that replace
  independently.
- **Tile counts warn, never gate**: an incomplete hover is the
  player's call, flagged in amber like any doubtful refinery cell.
- **Boxes between scans**: stale marker with last-scanned date, box
  rows kept, total authoritative.
- **Stacks (game fact, user 2026-11-12).** Identical boxes stack on
  one slot like most items; in practice that means full boxes. The
  refinery often hands over stacked boxes (3 × 4 SCU), and the game's
  own commodity terminal cannot sell a stacked box, a known bug. So a
  box row carries a count, one hover reads a whole stack, and the
  tile label's count is read alongside the tooltip.

## Decision gate: the corpus spike (unchanged from the research)

Before the desktop reader is built: 20 to 30 kiosk captures with
tooltips visible, **stratified by location** (Pyro's dark hangars,
microTech's bright ones, at least three locations), since lighting
is the terrain, not noise — and the only terrain: the kiosk is one
model everywhere and the lock-in fixes the view, so "several angles"
(the research's wording) is moot; the square lock-in view per
location is the sample. Measure on the
corpus: tooltip-quad detection rate, OCR-after-warp field accuracy,
helper field accuracy on the crop, per-frame latency on the owner's
hardware. Outcomes: OCR-only shippable / helper tier required /
park the reader. Tasks 1 to 3 below do not wait for the spike.

## Game facts to verify at spike time

- Tile label shows quality and a stack count (`866Q`, `X1`); the
  tooltip shows material, quality, capacity and fill (`Copper · 855 ·
  Capacity 1.00 SCU · 0.722 SCU`). **Answered 2026-11-12:** a count
  above one is N identical boxes, the tooltip describes one of them.
  **Still to confirm on screen:** whether the tooltip of a stack
  repeats the count or only the tile label carries it; the tile
  label is the planned source either way.
- **Seen in the 2026-11-13 22:54 recording (fixture
  `lorville_iron_partial_slanted_video.png`):** standing off to the
  kiosk's side, the tooltip's one-pixel border leans ~4 % (a row
  every 25 px). A straight-run morphological opening never sees 80
  consecutive bright pixels on one row and erased it: every shot of
  that session read "no tooltip" while the tooltip was plainly up.
  The finder now thickens the mask across the run direction before
  the opening (lean tolerance tilt/length ≈ 8 % across, 14 % up the
  sides), and a session that ends with no box keeps its evidence
  (first frame, each shot's finder window and cursor) in the
  captures folder.
- **Seen in the 23:05 recording (13 shots, 4 read):** with the finder
  fixed, every frame where the cursor rests on a tile finds the
  tooltip; the misses are shots fired before the game had drawn it
  (the dwell of 0.4 s is often shorter than the game's draw delay
  under load), with no second chance since the next shot needed a
  40-px move. The watcher now retries a rest whose shot READ nothing,
  up to four more times, at least 0.35 s apart, until a shot reads
  something; the collecting window keeps one row per rest and lifts
  it when a retry reads. (`sweep.retry_s`, `sweep.retries`.) The
  first cut of this was a timed repeater, which kept firing while the
  first read was still in flight and piled frames on one tile (third
  test, 2026-11-14): the retry is feedback-driven now.
- **Third test (2026-11-14, 26 shots, 17 read, 6 boxes):** the user
  found the flow chaotic and asked for a **snapshot key**: while the
  collecting window is open, a tap of Left Shift (configurable,
  `sweep.snap_key`) takes a shot at once wherever the cursor is; the
  dwell still fires by itself unless `mode` is `snap`. Read as a
  key-state poll (`GetAsyncKeyState`), the same passive read as the
  cursor. The same run read a stack chip `X1` at the kiosk's
  distorted right edge as `X7`, so one box showed count 7: a count
  above one that pushes a quality past its tile count is now amber.
- **The kiosk locks the view (user, 2026-11-14, recording 02:23).**
  Activating the terminal zooms the camera onto it and holds the
  player there: forward/back movement yields almost nothing (you bump
  or are pulled back), so the DISTANCE to the screen is set by the
  game, not the player — roughly the same every time, the exact
  value not guaranteed. Sideways movement is allowed and gives a
  strongly skewed, still functional, view (the panel turned 15–20°
  in the recording). Detaching and re-activating returns the same
  lock-in. **Freight elevator kiosks are one model everywhere** (user,
  2026-11-14): what differs between locations is the game's lighting
  only — colour cast, brightness, contrast — never the geometry, the
  lock-in or the layout. Other terminal types (the refinery's, the
  commodity kiosk's) differ, but each of Bosun's two capture cases is
  bound to exactly one type, so terminal variety is not a concern:
  the corpus spike below is a LIGHTING corpus.
  Consequences: the tooltip's corner offset from the cursor at the
  lock-in distance is ~27–31 px (the 15 px of the first fixtures was
  a closer, pre-lock view), so the finder's cursor margin is 80 px
  and the expected corner 22 px; the finder tolerates the few-degree
  lean of the square lock-in view but NOT the sideways skew — the
  README says to stand square to the kiosk, and the skewed view is
  out of scope until a corpus shows it is common.
- **Stacks are rare and die on the elevator (user, 2026-11-14).** The
  game never auto-stacks boxes. A stacked tile appears in three cases
  only: refinery output, a purchased commodity, and hauling-mission
  cargo. The moment the boxes come out through the freight elevator
  they are physicalised and the stack is gone for good; the freight
  manager offers no manual stacking (unlike the inventory screen),
  not even for gems or MG scrips. So a warehouse's tile count scales
  with its BOX count, not with its SCU: an Ironclad's hold is pages
  of tiles, and scrolling is the normal case, not the exception.
  **Scrolling: pages (decided 2026-11-14).** The scrollbar anchor was
  weighed and dropped: rows of one ore are periodic, so frame matching
  is ambiguous by whole rows, and the thumb's resolution on a tall
  warehouse is unproven; both paths carry a learning curve anyway.
  Instead the collection is a sequence of **pages**: the player
  scrolls, flips the page (a button in the collecting window and the
  chord's third key, to be picked at implementation), and hovers on.
  Tile identity is (page, cursor cluster); tile counts per quality
  are summed over pages; the window shows "page 3 · q874: 2 of 9
  tiles". **The player never double-scans:** a tile hovered on two
  pages is two boxes, by design, and the README says so. No overlap
  detection, no scroll reading. The 970-tile-after-scroll case the
  user raised is therefore the player's discipline, not the app's.
  Before the feature leaves experimental: pages built, one scrolled
  warehouse read end to end.
  **Who the scan is for (user, 2026-11-14):** a hold the player can
  describe ("200 × 8 SCU, full") is typed into the web dialog in
  seconds and never scanned. The scan is for the warehouse the player
  does NOT know: many qualities from refine-anything mining, a tail of
  partials, stock accumulated over weeks. That audience is the one
  with many, varied tiles, so scrolling and per-tile rhythm are the
  core of the feature, not polish.
- **A bright icon on the border (2026-11-14 04:40, ten misses on one
  tile):** with the cursor high on a tile the tooltip's top border
  runs through the ore icon above it; both are bright, the mask
  merged them into one 49-px blob and the thin-line filter dropped
  the border. The finder now takes its line runs from the mask as is
  AND from the mask with blobs thicker than three line widths
  stripped (the first keeps a border a chip sits on, the second frees
  a border an icon merged into), and prefers the longer of a top/
  bottom pair when both of its ends have a side drawn. Fixture
  `lorville_iron_icon_on_border.png`. **Beryl (same evening, 3 pages,
  10 stops, 0 read):** a bright crystal icon, suspected the same
  mechanism at a larger scale; no evidence kept (the flag was off).
- **A translucent tooltip over a bright crystal (Laranite, 2026-11-14
  10:46, eighteen misses on one tile across two sessions; the Beryl
  case was this):** the tooltip panel is translucent. Laid over the
  next tile's white crystal icon, its border there is a step in the
  crystal's brightness, not a line on a dark panel — the bottom and
  left borders are plain lines but the top and right are not, and the
  line finder pairs nothing however the blobs are stripped. The
  fallback is GEOMETRY: the panel's top-left corner sits ~22–30 px
  down-right of the cursor and the panel is 470–520 × 136–148 px
  (content and perspective; a bottom row is bigger), so the reader
  takes the panel where the cursor says it is, snaps each edge to a
  border run that IS visible, OCRs that crop, and keeps the read only
  if it is WHOLE (material, quality and fill, or an empty box) — the
  guessed quad exists for any cursor, and only a whole box proves a
  tooltip. 17 of the 18 refused frames read this way. Fixture
  `lorville_laranite_crystal_under_tooltip.png`.
  The same session showed the panel read TORN when the cursor sat on
  the crystal's own tile: the left border lost into the crystal, a
  facet edge taken for it, "aranite | apacity: 1.00SCU" — snapped to
  Taranite, no quality, the capacity taken for the fill — twice at
  one rest, once whole at the next; the two torn reads outvoted the
  whole one. Now a torn read is a MISS in the session (retried like a
  tooltip not yet drawn, "half a tooltip — quality unread; hold still
  or hover lower"), and in the vote only the whole reads of a tile
  vote when there are any. Hovering LOW on a tile (near its label)
  keeps the tooltip under the icons and reads first time.
- **A disputed quality settled by the domain (user, 2026-11-14
  10:56, Titanium):** OCR read 998 on three boxes, the helper 866,
  and the tesseract tiebreak sided with OCR — Titanium has no 998
  tier, and the grid showed five 866 labels and no 998. A misread is
  most unlikely to land on one of the ore's quality tiers, so when
  the two readers disagree and exactly one reading is a tier of the
  material, that one is shown; both or neither being tiers, the one
  the page's tile labels show. The cell stays amber with the other
  reading one click away (source `tier→helper` / `grid→helper`): a
  Confirm is enough, the eye still passes over it.
- **Gems are pieces (user, 2026-11-14 11:21, Aphorite):** the kiosk
  shows a gem as a container of "Capacity: 1.00mSCU" holding "0.001
  SCU", stacked `X13`; the ledger holds 13 — quantity means pieces for
  gems, the web's precedent. The scan "SCU-ised" them: 13 × 0.001 =
  0.013 against a Before of 13. Now a capacity under one SCU marks
  the read as PIECES: its quantity is the tile count, the review
  shows "13 pieces" / capacity "piece", and the push sends the pair
  as a quantity with no box rows (migration 00082: a scanned pair may
  carry `quantity` and an empty `boxes` — the holding is written, its
  boxes cleared). The helper reads the 1 mSCU as 1 SCU; that is not a
  dispute. The game's box sizes stay the seven; a gem is never a box.
- **The eighth-SCU box (user, 2026-12-29, Hephaestanite q1000 at
  Orbituary):** the kiosk shows hand-gathered ore as a container of
  "Capacity: 125.00mSCU" holding "0.014 SCU", with a rock for its
  picture; refined ore found as loot is expected in the same
  container. The gem rule took it for a piece ("?? pcs"). It is a
  box: 0.125 joins the box sizes, now eight (shared vocabulary,
  migration 00132, desktop copy, web editor and glyph). Only a
  capacity of 1 mSCU marks a piece; any other mSCU figure is a box
  size or a misread. The helper returns the 125 as it stands, which
  is read as thousandths.
- **A stack chip the frame misses (user, 2026-11-14 12:57, Dolivine,
  two `X 3` tiles):** whole-frame OCR at 5120 px read the small
  grey-on-grey chips once as `X3`, twice as `EX`, five times not at
  all; the unread chip's one-box default pushed three gems as one,
  confidently. The chip's spot is known from the tile's label
  (`CHIP_EXPECTED`), so an unread chip gets a second look: a crop
  there, zoomed 3×, read alone — 5 of 6 labelled chips read at 0.92
  (the sixth only because a one-frame pitch put the crop off; the
  sweep's pitch is over all grid frames). Sharpest frame first, a
  frame whose tooltip covers the spot skipped, the first frame that
  reads settles it. Still unread, an ORE tile stays one box (boxes
  never stack); a GEM tile's count is unknown — the review shows
  "? pieces" with the count cell red, asking for it, rather than
  pushing one gem. The collecting line says "?? pcs" for a gem: the
  stack size is the review's to read, not the tooltip's.
- **A label's Q under the tooltip (same session):** the hovered tile's
  own tooltip starts ~28 px right of the cursor, and with the cursor
  on the right part of a tile the next tile's label `698Q` loses its
  `Q` under the panel's left border — read as a bare `698`, not a
  label, "q698 hovered, no tile label read". Bare digits ending at a
  tooltip quad's left edge on its rows are now that label; `510Q°` (a
  speck after the Q) is a label too. With the evidence flag on, the
  grid frames are kept whole (`.grid<N>.png`) and their words as read
  go into the sidecar (`grid_words`), so the next unlabelled tile can
  be looked at.
- **Deleting what the kiosk no longer shows (user, 2026-11-14, after
  the first production scan):** the ledger carried a ghosted pair
  (Agricium 667) the kiosk did not show, and "replace exactly the
  scanned pairs" left it standing. The review now lists the
  location's pairs the scan did not see, with a tick each, under a
  switch *Delete inventory not in the scan* that is on by default;
  Confirm deletes the ticked pairs in the scan's transaction
  (migration 00081, `p_delete`). Scope (user, same day): ONLY the
  scanned materials' unscanned qualities are offered — a scan of iron
  says something about iron at that location and nothing about the
  rest, since a kiosk filtered to one ore hides the others; all
  offered rows start ticked. A location change
  in the dialog disables the deletions (they were fetched for the
  other place).
- **How boxes get their sizes (user, 2026-11-13).** The refinery
  "prints" into the biggest box it can fill, then the remainder into
  smaller ones: 10.6 SCU comes out as 2 × 4 (or 1 × 8), 1 × 2 and a
  1 SCU box at 0.6. So a partial box the GAME hands out is a 1 SCU
  box, and churn is 1 SCU boxes; a partial 16 only exists by hand
  entry (salvage mechanics unknown). The only lever is printing into
  a ship's cargo grid, whose slots cap the box size (a Syulen forces
  1 SCU boxes); control is limited beyond that.
  **Possible deviation (user, 2026-11-14, unconfirmed):** crafting
  consumes from whatever box it draws on and the game does not
  repack, so a 0.67 craft from a full 2 SCU box most likely leaves a
  2 SCU partial (the user crafted Deadbolts that way in 4.8, before
  the LTP, and cannot recall the leftover's size). Needs an
  experiment: craft from a holding whose only box is a 2 or 4 SCU
  full one and read the kiosk afterwards. Until then a partial of any
  size is a legal read (it already is — `_is_partial` only says a
  partial never stacks), and nothing may assume a partial is 1 SCU.
- **Seen on screen 2026-11-13 (Lorville freight elevator, two captures
  in `desktop/fixtures/4.10.3-LIVE/kiosk/`):** the box tooltip is a
  dark rounded panel with a thin light border, anchored beside the
  hovered tile: a title line (`Iron`), a line `Capacity: 1.00SCU` (two
  decimals, no space before SCU), and a content row of three chips —
  material (`Iron`), quality (`970`), fill (`1 SCU`). A filled ore box
  draws the ore's rock icon with its quality label bottom-left
  (`970Q`) and the stack count top-right (`X1`); an EMPTY container
  draws the box icon with no quality label, and its tooltip has the
  title and capacity lines only. Empty 1 SCU boxes labelled with a
  material are a refinery bug (useless, and they jam the commodity
  terminal): the sweep ignores them and says how many it skipped. The
  hovered tile carries a highlight frame — a subtle one-pixel green
  glow around the tile, the surest sign of what is selected (owner,
  2026-11-13; kept as an optional tile locator, not required: the
  cursor already names the tile). Tiles sit 8–10 px apart. Tooltip
  material names are the plain refined names (`Iron`, not `Iron
  (Metal)`), the vocab's base-name match. Partial fills are expected
  as `0.72 SCU`-style decimals; not yet seen on screen.
- **Cursor and tooltip (owner, 2026-11-13; the screenshot does not
  show the cursor):** the tooltip's top-left corner is drawn a few
  pixels (about 10, measured ≈ 15 at 5120) down-right of the cursor
  when there is room; against the bottom of the panel the tooltip
  slides up with the left offset kept, so the cursor can sit below the
  top border; against the right edge (the rightmost column, second
  field test) it slides LEFT with the top offset kept, the tip
  slightly distorted, and the cursor lands inside the panel — at the
  end of the title at best, on the left border at worst. The finder's
  rule is containment: the cursor inside the panel's box or just
  outside its top-left corner. The tooltip can overlap the next
  column's tile; which tile it belongs to is always the cursor's
  business, never the tooltip's position. The kiosk is a screen in
  the world: seen at an angle its lines slant a few pixels per
  hundred (the "slightly distorted" tip), which the finder tolerates.
  Read off a whole 5120 px frame the label's Q comes back as `0`
  (`8740`); accepted at four digits or more, never for a bare
  three-digit chip. Verified on a full frame 2026-11-13 evening
  (player closer, pitch ~380 px): tooltip found and read, grid
  counted, one label hidden under the tooltip recovered by the
  max over frames.
- **Other items' tooltips (seen 2026-11-13):** non-ore items show
  `Capacity: 1000 µSCU`, `Contents Remaining: 0/1000` and a green
  `Registered To You` line; armour shows stat rows. Their tile label
  is `0/0`-style or none. A tooltip with no SCU capacity and no
  material the vocabulary knows is not a box: the sweep skips it and
  says how many such items it passed over.
- **Answered 2026-11-12:** capacities are the fixed set 1 / 2 / 4 /
  8 / 16 / 24 / 32 SCU. Capacity is a closed vocabulary in the schema
  and a strong validator for every reader: a capacity outside the set
  is a misread by construction, and fill never exceeds capacity.
- ~~Whether the location name is always on screen at the kiosk~~ —
  it is not (Lorville, 2026-11-13). Open: whether any kiosk fills the
  "PERSONAL INVENTORY - …" header with a real name; the opportunistic
  read costs nothing and tells us.

## Acceptance scenarios

1. **Manual boxes.** A holding of 2.166 SCU Copper q855 at Ruin
   Station; the user adds one row "3 × 1.00 SCU at 0.722". The
   holding shows 2.166 SCU with that box row, not stale. Splitting
   one box off and editing its fill to 0.5 gives two rows (2 × 0.722,
   1 × 0.5) and a total of 1.944. A refinery hand-over of 3 × 4 SCU
   full is one row, count 3, fill 4.000.
2. **Stale on craft.** The same holding; a craft consumes 0.4 SCU of
   it. The total reads 1.766, the box row still reads 3 × 0.722, and
   the holding is marked stale with the date of the last box edit or
   scan.
3. **Scan replaces the scanned pairs only.** Ledger at Ruin: Copper
   q855 (3 boxes), Stileron q500 (2 boxes), Stileron q517 (1 box).
   The player sweeps the two Stileron 500 boxes and one of them is
   now 0.3 SCU. The diff shows Stileron q500: before 2.000, scanned
   1.300, delta −0.700, two boxes. Copper and Stileron 517 do not
   appear and are untouched after confirm.
4. **Incomplete hover warns.** The grid shows four Stileron 500
   tiles; the sweep captured three tooltips. The row is amber with
   "3 of 4 boxes hovered"; confirm still applies the three.
5. **Location choice.** A second scan at a new station: the dialog
   pre-fills the previous station amber ("last used"); the user picks
   the new one from the picker; the replacement lands there and the
   new station becomes the default. A first-ever scan opens with the
   field red and Confirm disabled until a location is chosen.
6. **Precision.** Entering 0.722 SCU in the edit-holdings dialog is
   accepted and displayed as 0.722; the transit view shows 0.722 SCU,
   not 0.72.
7. **No helper.** With no vision model present, the sweep still
   runs through OCR; the dialog shows OCR provenance; the status line
   says what the spike decided for this surface (plain, or "helper
   recommended").
8. **Nothing automated.** At no point does the companion move the
   cursor, send input, or read anything but the screen and the
   cursor position.

## Order of work (for the plan)

1. Precision: the remaining two-decimal edges on the web.
2. Schema and web: box rows under holdings, stale marking, manual
   entry and display, the atomic replace operation the scan will
   call.
3. Desktop: sweep capture, tooltip detection, reader reuse, dedupe,
   tile counts, location read, the diff dialog, retention and replay.
4. The corpus spike gates 3's reader choice, not 1 and 2.

## Out of scope (recorded)

- Linking pledges, trades or logistics transits to specific box rows
  (the rows exist for them to lean on later).
- Ship cargo grids and the commodity kiosk.
- Any form of automated hovering or filtering. Never.
- Fine-tuning a reader on the corpus; the spike says whether it is
  needed at all.
- Moving boxes between locations as boxes; 007 logistics moves
  quantities and marks boxes stale on both ends.
