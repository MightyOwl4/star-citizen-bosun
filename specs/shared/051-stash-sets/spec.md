# 051 — Stash sets: the pieces of a suit stay together

**Status**: spec signed off 2026-12-08 ("spec is fine, let's dive");
plan notes of the same day folded in below — in implementation · **Scope**: shared (web +
migrations; desktop untouched) · builds on 048 wishlist sets, 046
kits, 050 stash lenses.

## Why

A suit is wished as one thing (048) and crafted as one thing — and
then the Stash lets go: five unrelated lines. Selling "two suits",
moving a suit, listing a suit on UEX all mean doing the same thing
five times and hoping the counts stay even. 050 could only offer a
workaround (tie a UEX set listing to the core by hand).

The owner's ask (2026-12-08): keep a **loose set link in the Stash**.
A set may collapse to a single line, and every surface that takes a
Stash line takes "a set" or "N sets" as shorthand. Done with full
support or not at all — a half-supported set is worse than none.

## Ubiquitous language

- **Set** — a named **list of Stash lines** (item + quality), one of
  each. Like a kit since 046 it is a list, never a claim on units: it
  owns nothing and reserves nothing.
- **Piece** — one line of a set.
- **Complete set** — at one location, one free unit of every piece.
  "N sets" at a location is the number of complete ones its free
  pieces can make (the scarcest piece decides).
- **Spare** — a free unit of a piece beyond what complete sets use.
  A spare is an ordinary Stash piece.
- **Set piece** (as a state of a unit) — a free unit that a complete
  set uses. This is what "sets" means to a lens.

A Wishlist set (048) stays what it is — a link between wishes. A kit
(046) stays what it is — what the character wears. A Stash set is the
tradeable bundle. The three do not merge.

## Decisions (owner, 2026-12-08)

1. **Complete per location.** A set is complete only where all its
   pieces sit together. Pieces scattered over the verse make no set.
2. **Any Stash lines.** A set is free-form: a suit, a gun with its
   attachments, a bundle of ship components. A set craft makes one
   for free; by hand the player groups lines and names the set.
3. **Sets are a lens subject.** Set pieces are marked the way kit
   pieces are; rules can name one set or all sets, and what a lens
   lets out is shown in whole sets.
4. **Breaking a set warns, never blocks.** Selling, moving or
   mounting one piece alone goes through; the dialog says it breaks
   a set and the count of complete sets drops.

## What the user gets

### Making and keeping sets

1. **Free from a set craft.** Crafting a set (048) leaves a Stash
   set behind, named after the suit, listing the crafted pieces at
   their quality. Crafting the same suit again at the same quality
   raises the count of that set rather than making a second one.
2. **By hand.** On the Stash the player selects lines and groups
   them into a named set; a set can be renamed, a piece added or
   taken out, and the set broken up (the pieces stay, the link goes).
3. **A set outlives its units.** With no complete set anywhere the
   set stays as a named list showing "0 sets" until the player
   removes it — the recipe survives the stock, as with kits.
4. **One set per line.** A Stash line (item + quality) belongs to at
   most one set, so "how many sets" always has one answer.
   *(assumption — say so if two sets must share, e.g., an undersuit)*

### The Stash

5. **Collapsed line.** A set shows as one line — "3 × Morozov suit",
   the complete sets over all places, per place in its detail — that
   opens to its pieces and says what an incomplete one is missing.
   Sets fold (owner, 2026-12-08, after the first look): a line a
   set lists lives UNDER its set — "› Morozov suit" unfolds to its
   lines and reads "⌵ Morozov suit" — and never beside it. The
   "sets folded" switch (on by default) turns the folding off and the
   Stash reads flat, as before 051.
6. **Marks.** A piece row says which set lists it, as it says which
   kit does.

### Every action takes "N sets"

7. **Sell** (trade): N sets as one sale with one price for the
   bundle; the history records one event, not five.
8. **Move** (logistics): N sets from one location to another, all
   pieces together or nothing.
9. **Edit / remove**: the count of sets can be corrected as a whole.
   *(NOT BUILT in 0.20.0 — a set owns no units, so its count is
   corrected by editing a piece; the edit dialog names the set. Open
   for the owner to call: a real "write off N sets" action, or drop
   the line.)*
10. **Patch roll**: a set survives the roll with its pieces; what a
    wipe takes, the count reflects.
11. **Alone is allowed.** Any single-piece action on a set piece
    warns ("this breaks 1 of 3 Morozov suits") and proceeds.

### Stash lenses (050)

12. **Subjects.** A rule's subject may be one named set or **All
    sets**, beside items, types and Stored kits. A quantity on such
    a rule counts **sets**, not pieces ("expose Morozov suit × 2").
13. **A complete set is one thing to a lens** (plan note
    2026-12-08). The free units that make complete sets are taken
    off their piece lines and stand as one line of the set, counted
    in sets. A rule naming a set, **All sets**, or everything decides
    about it; rules over items and types see the **spares** only. So
    a suit never leaves in pieces by accident, and no rule is needed
    to protect it. A set whose pieces share one quality carries that
    quality (quality windows work); a mixed one has none.
14. **Loose first** is thereby automatic: a quantity over pieces can
    only spend spares. A complete set that needs a kit-listed piece
    is itself marked "in kit" and answers to Stored kits.
15. **Preview.** The lens preview shows set lines collapsed, with
    held and exposed counts in sets.

### Sharing

16. A share link lists a set as one line — name, count, and its
    pieces with quality and crafted stats underneath — with the same
    filters, chat text and per-line permalink as gear lines.

### UEX

17. A sell listing can be tied to a **set**; its stock is the number
    of sets the UEX stash lens exposes. The 050 workaround (tie to
    one piece) keeps working.
18. **Set listings tie themselves** on the UEX stash lens, as gear
    listings do (plan note 2026-12-08, the owner's "magic"): UEX's
    "Full Set" items are its own aggregates with no game id, so a
    live sell listing whose item is no catalog item and whose title
    contains the set's name is tied to that set — marked auto,
    visible and removable like every auto tie. Quality follows the
    gear rule (a listing with no quality takes the set only when it
    is unambiguous).

### Organisations

19. A member's stash lens contributes sets as sets. The org Stash
    tab shows them as set lines per holder; sets are **not** pooled
    across members (two members' halves are not a suit).
20. An org stash lens may name **All sets**; the org's share link
    lists set lines like a personal one.

## Edge rules

- **Free only.** Mounted and worn units never count toward a set
  (050). Kit-listed pieces do count, and keep their kit mark.
- **Quality is part of the line.** A helmet at q883 and one at q910
  are different pieces; a set of mixed qualities is fine, but each
  piece names one.
- **Crafted stats** do not split a line: the Stash does not tell two
  units of one item at one quality apart, and neither does a set.
- **In transit** stays out, as everywhere.

## Out of scope

- Sets as claims or reservations of units.
- Sets spanning locations; a "collect this set" helper.
- Sets inside sets; merging sets with kits or Wishlist sets.
- Changing UEX listings' price, title or description (still not
  syncable).
- Desktop app.

## To settle in the plan

- How set counts reach visitors and the org without revealing more
  than 050 already does.
- Whether a set craft with a non-uniform leftover (a piece already
  held at another quality) joins an existing set or starts one.
- The order of delivery inside the one feature (Stash core → actions
  → lenses → share / UEX / org).
