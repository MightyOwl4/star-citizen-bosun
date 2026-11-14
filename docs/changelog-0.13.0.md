# Bosun 0.13.0 — By the box

*2026-11-14* · desktop companion **0.3.0** (box scan)

## Boxes (web)

- **Materials remember their boxes.** Behind a material's quantity
  you can now describe the containers it sits in — "3 × 4 SCU, full"
  and "1 × 1 SCU at 0.722" — from the edit dialog's new *Boxes*
  disclosure. *Set total from boxes* writes the rows and the summed
  quantity in one go. Box sizes are the game's seven (1, 2, 4, 8, 16,
  24, 32 SCU); a fill above the box, a zero count, a size the game
  does not make are refused before they reach the ledger.
- **Stale, never wrong.** The quantity stays the truth: a craft, a
  move, a hand edit changes it as before and simply leaves the box
  description behind. A holding whose boxes no longer add up shows a
  *stale since* chip in the dialog (date, total, box sum) and the
  warn glyph in its tier cell; hovering a cell lists the boxes per
  location. Re-applying the boxes clears it. No boxes described means
  unboxed — nothing nags.
- **Milli-SCU everywhere.** The quantity field steps by 0.001, the
  Logistics cargo chips and the transit stock buttons show three
  places, and the server stops rounding a saved quantity to two
  (0.722 saved as 0.722, not 0.72). Values entered so far are
  unchanged.
- History gains the **scanned** channel for the companion's box scan
  (desktop 0.3.0): rows written by a sweep of the freight kiosk say so.

## Box scan (desktop companion 0.3.0, experimental)

- **Collect boxes at the freight kiosk.** Open the kiosk, stand
  square to it, press `Ctrl+Alt+Z`, then hover a box tile and tap
  **Left Shift**: the companion takes one screenshot — a shutter
  click says so — reads the tooltip (material, quality, box size,
  fill) and lists it in a small collecting window with a ping. A
  shot that reads no tooltip is retried by itself while the cursor
  stays; the buzz sounds only when a tile is given up. Two hovers on
  one tile are one box, the grid's labels tell the tiles apart. A
  warehouse taller than the screen is scanned in pages: scroll, tap
  **Right Shift** (or *Next page*), hover on — never hover a tile on
  two pages. Still a passive capture anchored by where Windows says
  the cursor is and whether a key is down; nothing is sent to the
  game. Press the chord again (or *Done*) to open the review. With
  the vision helper running each box is read once more and the two
  readings are merged, as for refinery captures. (A dwell mode that
  also fires when the cursor rests, and the hold-to-sweep burst,
  remain as config options.)
- **The grid is the check.** Tile labels (`874Q`, `X1`) give the
  expected boxes per quality, so the dialog says "3 of 4 tiles of
  q874 hovered" rather than quietly writing three. Empty containers
  (the refinery's empty-box bug) and other items' tooltips are
  skipped and counted, never shown as rows.
- **Pick the location, then replace.** The kiosk does not name where
  you are, so the dialog pre-fills your last confirmed location in
  amber and waits until one is picked. It shows each scanned
  material and quality with Before · Scanned · Δ, expandable to the
  boxes (count × capacity · fill), every cell editable. Confirm
  replaces exactly those pairs at that location in one transaction;
  everything else there is untouched, and Cancel writes nothing.
- A sweep keeps its sharpest frame and one tooltip crop per box in
  the captures folder; `bosun.replay --kind boxes` grades the
  readers over them. Experimental: one kiosk (Lorville) read so far,
  three evenings of field tests behind it.
