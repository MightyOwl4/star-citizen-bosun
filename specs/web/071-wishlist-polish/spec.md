# 071 — Wishlist polish

Five things the owner asked for on 2026-12-25, after a week of
planning crafts for sale. They ride to players with the next release,
together with what was collected on `dev` on 2026-12-24 (below).

## What and why

1. **A note on a wish.** "for my guardian", "for trade on UEX" — why
   the wish is there. One short line (60 characters), notice styled,
   under the card's header line and its separator, so the header does
   not grow. Empty by default; a small "+ note" in the header adds
   one, a click on the note edits it. A set has one note, on its
   header.

2. **Wishes made for UEX.** A crafter lists goods that are not made
   yet: the materials are in the hold, the item is crafted when it
   sells. Until now a fed listing counted only what is in the Stash.
   - **A UEX switch** in the card's footer (on a set: in its header).
     On = this wish is made for sale on UEX.
   - **Craftable counts as available.** For a wish with the switch
     on, the number of whole items its reserved materials cover is
     added to the fed listing of that item at the quality the craft
     comes out at. A listing for an item that is only craftable (none
     in the Stash yet) is tied the same way a held one is.
   - **A minimum in stock** beside the switch: a whole number, empty =
     none. When fewer finished items are in the Stash than the
     minimum, a site-wide notice reminds to craft: one notice for all
     wishes, saying what and how many.

3. **Preset names: 30 characters.** A longer name was refused by the
   database without a word, and the typed text was lost. The limit is
   now said while typing; a name over it (or one already taken) keeps
   the field open with the reason, and nothing typed is lost. Names
   already longer stay as they are until they are edited.

4. **Sets collapse.** A set's header folds its pieces away. Sets are
   open by default; a folded set stays folded on the next visit and
   on the player's other devices.

5. **"show UEX wishes"** — a switch at the right end of the tab strip,
   on by default. Off hides every wish (and set) with the UEX switch
   on. It hides cards only: they keep reserving, feeding and warning.

## Decisions (owner, 2026-12-25)

- **Which listing gets the craftable count:** exact quality only — the
  fed listing of the wish's item at the quality the craft would come
  out at. A range preset whose outcome is another quality adds
  nothing there.
- **Craftable = the wishlist's reservation:** whole items fully
  covered by what the wishlist reserves for the wish, never more than
  the wish still asks for. It follows the priorities, so two wishes
  never count one pile twice. Where the materials lie is not asked.
  A blueprint that is not owned makes nothing craftable.
- **Stock for the minimum:** free Stash units (not mounted, not worn)
  of the wish's item at the quality the wish crafts.
- **Sets: one of each per set.** One note, one switch, one minimum on
  the set header, written over every piece. Craftable is the number
  of complete sets.

## Decisions taken (owner may overrule)

- **A range preset has no single quality** until something is
  craftable. For the minimum, a Stash unit counts when its quality
  lies inside what the preset can produce (a precise preset: exactly
  its quality).
- **A set feeds its Stash set.** The craftable sets are added to the
  listing fed by the Stash set (051) that lists the pieces at the
  craft's qualities — the one a set craft leaves behind. Before a
  suit was ever crafted there is no such set and nothing to feed; the
  header says so. Piece listings get nothing from a set wish. For
  the minimum, a set's stock is its complete Stash sets; a single
  wish's stock is the spare units, the ones no complete set uses.
- **The notice asks only for what can be crafted** (owner, 2026-12-25,
  after 1.0.4): what the minimum lacks, capped by the craftable count.
  With nothing craftable there is no notice — a low-stock warning is
  a different thing, not wanted yet. So a fulfilled or archived wish
  warns nothing.
- **With "stock at the listing's place only" on,** craftable items
  are added all the same: they are made, not stored, and are at no
  place yet. The feed's note says how many were added.
- **The notice counts what the minimum lacks** (minimum minus stock),
  and links to the Wishlist. It is not dismissable: crafting, or
  lowering the minimum, clears it.
- **The minimum belongs to the switch:** it is offered, and counts,
  only while the UEX switch is on.

## Collected on dev, 2026-12-24 (ride along)

- **A range is a range.** Stock under a range preset's minimum no
  longer fulfils a wish by itself. It counts only as a top-up: when
  it completes the ingredient and the whole mix still averages inside
  the range. (Was: any quality filled a range.)
- **The wish leads back to its preset:** item name and preset chip
  open the blueprint with that preset loaded.
- **Ship page:** hydrogen and quantum fuel tank capacity.
- **Desktop:** Settings has "Show the event overlay when Bosun
  starts", off by default.

## Out of scope

- Creating or pricing UEX listings (045's line stands).
- Org wishlists: no note, no UEX switch there.
- A per-location craftable count, or one that knows the set craft's
  "same exact qualities" rule: the Craft dialog stays the judge of
  what can be made where.

## Commitment

- **Your data stays yours / consent per kind.** What Bosun **sends**
  changes, and the release notes name it: for a wish the player
  switched to UEX, the stock number pushed to their own UEX listing
  now includes items that are craftable and not yet made. It is the
  same single number, to the same listing, under the player's own
  key, and only after the player's own switch per wish; off by
  default. Nothing else is sent, nothing new is read.
- Three facts more are kept with a wish — the note, the switch, the
  minimum — the player's own, visible to them only, exported and
  deleted with the rest of their data.
- **The game is never touched; nothing is for sale:** not touched.
