# 011 — Crafting presets, first-class

## What & why

Presets today are an afterthought: a chip bar under the sliders. They
deserve to be the planning surface of the crafting page — named
recipes you compare at a glance and refine over time. This is stage 1
of a larger arc; stage 2 links presets into the wishlist and the
pricing data (mat cost per preset), which together are the real prize.

## Requirements

### Layout

- The crafting detail page splits into two columns, ~3/5 and ~2/5:
  the configurator on the left, the item's **specifications** on the
  right, one value per line. The **preset cards run across the full
  width underneath**, two to a row, with "Save current as preset…"
  below them.
  (Amended 2026-12-28, the owner's call. It was configurator 2/3 and
  preset cards 1/3 of a 980px page, with the specifications under the
  slots. The page now takes the app's 1200px measure. Reasons: a
  visitor with no presets saw an empty column; a range preset's
  headline and the unsaved card's buttons did not fit a third; and the
  specifications' values were cut off in their two-column list.)
- An item with no specifications to list keeps the presets in the
  second column.
- The header (image, identity, flag pills) stays full width and gets
  styling that visually claims ownership of both columns.
- Compact screens stack: configurator first, preset cards below.

### Configurator modes

- A global switch: **precise** (today's behavior, one value per slot)
  or **range** (each slot has min/max bounds on a dual-thumb slider).
- Orthogonal to the existing snap/free switch, which is kept: snap
  clicks values (or bounds) to the ore's tier constants, free moves
  continuously. All four combinations work.

### Preset cards

- A card shows: the user-given name, the item's average quality, and
  the list of ingredients with their quality value (precise) or range.
- Average quality = plain mean of all slot qualities (user call
  2026-07-20); in range mode, mean of mins → mean of maxes.
- The default star lives on the card; the starred preset auto-loads
  when the page opens — and arrives **linked**.
- Cards can be loaded, starred/unstarred, and deleted.

### Linked preset

- Loading a preset links it to the configurator. Modifications mark
  the link dirty (visible badge); nothing writes without a click.
- **Save** overwrites the linked preset; **Save as new** forks under a
  new name. Saving with no linked preset only offers save-as-new.
- Loading another preset re-links; deleting the linked preset unlinks
  (the configurator keeps its current values).

### Persistence

- A preset remembers its mode. Precise presets store one value per
  slot; range presets store min and max. Loading restores the mode.

## Out of scope (stage 2)

- Wishlist linkage and per-preset material pricing/cost.
- Sharing presets between users.
