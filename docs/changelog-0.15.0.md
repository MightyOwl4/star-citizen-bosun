# Bosun 0.15.0 — Boxes on show

*2026-11-17* · spec 044 on 0.14.1

## Boxes

- A personal share link can carry the boxes behind what the lens
  releases. The link dialog has a new switch, "boxes on the page",
  off by default; flipping it on an existing link rewrites the link
  at once, and a live link keeps the boxes as current as its
  quantities. With it on, the shared page says "Boxes included — click
  on any cell for box availability", and a held cell opens the boxes
  behind that tier (every quality from the Total cell): per exact
  quality, one glyph row per box size, biggest first, only a partial
  box spelling its fill, two columns side by side when the list is
  long. A quality released by quantity says "boxes not recorded — ask
  the owner". Copy puts the lot on the clipboard as chat text. The
  boxes are the ones the lens actually frees (0.14.0's whole-box
  rules), merged across places; an org link never carries boxes.
- The boxes panel in the holding dialog has a Copy button: the boxes
  as chat text, one line per distinct content, biggest first, pieces
  summed across box lines ("2 SCU - 1 pcs"), for pasting into a WTS
  post or a marketplace ad.
- Fix: in the Sell dialog and the transfer box a boxed row's box icon
  has a column of its own, so its take and price fields line up with
  the unboxed rows instead of wrapping onto a second line (broken
  since 0.14.0, when the icon joined a row grid that had no slot for
  it). The strip of chosen boxes no longer spills into the row either:
  the icon lights up and names them on hover.
- Fix: selling or loading whole boxes failed with "the holding does
  not have 2 × 2 SCU at 2" when a scan had written two identical boxes
  as two rows (it records the shelf as read, one row per box). The
  server now collapses such rows before it takes from them, and before
  a transit stacks arriving boxes onto them; rows already written are
  collapsed once by migration 00085.

## Fleet

- A ship card with a live share link carries the same link icon as
  the Lenses page's share rows: a click copies the link without
  opening the ship. A stopped share shows nothing.

## Desktop

- Refinery sync: when two panels of one screen are content-identical
  to one record still cooking (a new order that happens to repeat an
  old one), the refinery clock decides — the panel whose remaining
  time lands on the record's stored ETA (ten minutes of slack for OCR
  and rounding) is the continuation; a READY panel agrees with any
  ETA already past. The order number is only the tiebreak after that,
  since numbers are inherited.

## Under the hood

- Game-data sync: the wiki's image data comes and goes per record
  between builds (4.10.3 lost 19 ship images 4.10.2 had, the L-22
  among them). A record the wiki shows imageless now keeps the
  previous complete version's image, with a warning in the sync log
  saying how many were carried; `npm run polyfill:images` repairs a
  snapshot written before the carry-forward existed (dry run by
  default, `--apply` writes in one transaction).
