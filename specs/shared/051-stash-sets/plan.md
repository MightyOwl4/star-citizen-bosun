# 051 — plan

## The one idea

**A set is a subject.** It gets its own uuid, and the Stash shelf
hands the lens engine one stock row per set and place — quantity in
sets — after taking the units that make complete sets off their piece
rows. Nothing downstream needs a second code path: a lens rule names
the set in `subject_uuids`, an exposure line carries the set's uuid, a
share row, a UEX feed (`uex_feeds.subject_uuid`) and an org
contribution (`org_contributions.subject_uuid`) all key on it as they
key on an item. What a reader outside the owner's session needs to
*render* the line (name, pieces) rides in the line's `stats` json as
`stats.set` — the channel 050 already carries to the share page and
the org pool.

The engine (`lensExposure`) does not change.

## Part A — sets in the Stash (migration 00099)

**00099 `stash_sets`**
- `stash_sets (id uuid pk, user_id, name 1..80, created_at,
  updated_at)`, cap 100 per account.
- `stash_set_pieces (id, set_id, user_id, item_uuid, quality)`, FK
  `(set_id, user_id)` → the set (ownership by construction), unique
  `(user_id, item_uuid, coalesce(quality,-1))` = one set per line,
  cap 12 pieces per set.
- RLS own rows, explicit grants; `create_stash_set(p_name, p_pieces)`
  (invoker) makes a set and its pieces in one transaction.

**lib/stashSets.ts** (pure, tested)
- `setStandings(sets, units)` → per set and place: complete sets
  (loose / needing a kit piece), per piece how many are there, and
  the units each piece gives up.
- `setQuality(set)` — the shared quality or null.
- `adoptCraftedSet(sets, pieces, name)` → what a set craft should do:
  nothing (the pieces are one set already), create, or leave alone
  (some piece sits in another set).

**lib/api/stashSets.ts** — `useStashSets()`, create / rename / add
piece / remove piece / delete.

**StashPage** — a set row per set (count = complete sets, detail per
place, pieces, what is missing), the "collapse sets" switch (piece
rows show spares), row selection → "Group into a set", rename /
break up / take a piece out in the set's dialog, the piece mark.

**Set craft** — after `craft_set` succeeds the dialog adopts the
crafted pieces as a Stash set (a second, harmless call; the craft
never depends on it).

## Part B — lenses, sharing

- `stashLensStock(…, sets)` absorbs complete sets into set rows:
  `subjectUuid` = set id, quality = the set's, `holdingId` = the
  first piece's holding at that place (a real place for the UEX
  place split), `tag` = Stored kits when a kit piece is needed.
- `useStashLensInputs` adds the sets query to `ready`, a synthetic
  Stash row per set (so the preview, payloads and drains find a row
  to join) and the category `item:@sets` for every set id.
- Picker: **All sets** among the categories, each set among the
  subjects. Preview: set lines; piece lines say how many units are
  in sets.
- `SharedItemStats.set = {name, pieces[{item_uuid, quality, stats?}]}`;
  `sameSharedStats` compares it. `SharedStashList` renders a set line
  with its pieces underneath (names from the public catalog).

## Part C — UEX

- A set line is a match line with no UEX item id; it matches a sell
  listing whose `id_item` is no catalog item's and whose title
  contains the set's name. Hand ties work through the dialog as for
  any line.

## Part D — orgs

- The stash drain already forwards `stats`; set lines carry
  `stats.set` (pieces without per-piece stats: the 2 KB cap).
- Org Stash tab renders set lines (never pooled across members: the
  subject is the member's own set). Org stash lenses get **All
  sets** (category from `stats.set`), org share payload passes
  `stats` through.

## Part E — actions

- Sell N sets: the trade dialog takes a set as a bundle (one sale,
  one price — 00092) with a line per piece.
- Move N sets: the transfer dialog adds every piece at the origin.
- Selling / moving / mounting a single unit that a complete set
  needs: the dialog warns, and proceeds.
- Patch roll: nothing to do. A set lists item + quality, and
  `roll_patch` (00090) moves holdings home without touching either —
  the pieces gather at the home location and the sets stand there.
- Edit: the edit dialog and the equip dialog name the set a line
  belongs to; a whole-set count edit was dropped (a set owns no
  units — its count is corrected by correcting a piece).

## Order

A → B → C → D → E, a commit per part on dev, 00099 applied to dev
when written. One release.
