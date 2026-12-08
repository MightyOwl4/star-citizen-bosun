# 050 — Stash lenses: the Stash as a first-class citizen

**Status**: spec CLARIFIED 2026-12-08 · plan + tasks 2026-12-08
· **Scope**: shared — web + migrations; the rule engine is the one
021/039 built (and the one the 037 daemon will read).

## What & why

Materials have the whole outbound kit: lenses (021/039), share links
(021 v2, boxes 044), a UEX feed (045), organisations (022). The
**Stash** — the player's item holdings, crafted or looted gear
counted in pieces (012) — has none of it. Yet crafted gear is what a
crafter actually sells: the owner's own UEX storefront already lists
a pistol and two armor sets next to three ore listings, and only the
ore follows the books.

050 gives the Stash the same path, in the same order it was walked
for materials. Nothing here is a new idea; it is the known path on a
second shelf.

## Ubiquitous language

- **Stash lens** — a lens of kind `items` (the kind has been in the
  model since 00063, never buildable). Everything a lens is (021): a
  named, pure outbound filter with keeps and a chain.
- **Materials lens** — what "lens" meant until now, where the
  distinction matters.
- **Org stash** — an org's virtual pool of members' gear, the twin of
  the org's Materials tab.

## Decisions locked (user, 2026-12-08)

1. **Lenses stay domain-specific.** A materials lens never touches
   the Stash and a stash lens never touches materials. No mixed lens,
   no cross-shelf rule. (Standing since 00063; restated.)
2. **Full parity is the goal**: lens support, sharing, UEX
   integration — and an org may be fed by a stash lens and has an
   org-level stash.
3. **The org stash is a view-only pool.** Members' stash lenses feed
   it; the org runs its own stash lenses and share links over it. The
   org wishlist keeps asking for materials only — no gear needs, no
   gear pledges.
4. **Others see crafted stats, never slot qualities.** A shared page
   and the org stash show item, quality, count and the resulting
   stats; the per-slot ingredient qualities behind them stay private.
6. **Sets wait for 051.** 050 knows no sets: a line is one item at
   one quality, and a UEX listing ties to one line. A listing for a
   whole set is tied **by hand** to one of its pieces (the owner's
   workaround: tie the set listing to the core) and follows that
   line's count. Grouping, the collapsed line and any cleverness in
   matching set listings belong to 051 (Stash sets), after 050.
5. **One release.** The four parts below are build order, not four
   drops: 050 ships when all of them are done.

## What a stash lens sees

- **The shelf** is exactly the Stash page: item holdings, minus the
  commodities-in-disguise (gems) that live on Materials.
- **A line** is the Stash's own row: item × exact quality, summed
  over places, in pieces — and its crafted stats are the ones the
  Stash page shows for that row (plan note 2026-12-08: the Stash
  does not tell apart two units of one item at one quality crafted
  from different slot mixes; neither does a lens).
- **Free stock** — what any stash lens may expose — is the unit that
  is not in use: a unit mounted on a ship port (027) or worn (035) is
  never exposed. A stowed **kit** is a list, never a claim (046), so
  gear a kit merely lists stays exposable; the preview marks it so
  the owner is not surprised when a sale hollows out a kit. Those
  pieces are also a rule subject of their own, **Stored kits**
  (owner ask 2026-12-08), beside the type categories: "hide Stored
  kits" keeps every kit whole, and any quantity budget spends loose
  pieces before kit ones. It exists only over one's own Stash — an
  org's pooled gear knows nothing of kits.
- **In transit** stays out, as for materials.
- The personal wishlist claims materials, not finished gear, so it
  takes nothing from the Stash.

## Rules

The 021 chain and the 039 grammar, unchanged in meaning: keep,
expose, hide, cap, break; budget / all-but; total / each; quality
windows; quantities in pieces only.

Subjects, the one real addition (039 left item categories out on
purpose):

- one item, or a set of items;
- **an item category** — the Stash's own type and subtype facets
  ("all armor", "all personal weapons › pistols"), resolved against
  the current catalog at evaluation time like 039's categories;
- everything.

## Where it lives

- **Storage → Lenses** manages both kinds: the list says which shelf
  each lens is over, "new lens" asks for the shelf first, and the
  preview of a stash lens is the Stash table with the same exposed /
  hidden / partial marks and the same decision trace per row.
- **Stash page**: the view-through filter (aperture) materials have.
- **Caps**: 5 lenses per kind per player, 30 rules per lens.

## Parts (build order; one release — decision 5)

### A — Stash lenses
The engine over the Stash shelf, the editor, the preview, the
view-through on the Stash page, WTS text export.

### B — Sharing
The 021 share links (named, live / snapshot / one-off, 10 per lens)
for a stash lens, on the same public page in a stash layout: item,
quality, count, and the crafted stats that make a piece worth asking
about. A permalink to a row (044 v2). No boxes — gear is not boxed.

### C — UEX
A stash lens may be the player's **UEX stash lens** (a second
preference next to the materials one); listings tie to lines by UEX
item id and exact quality, automatically and by hand, with the same
floors, place split and push tools (045 v1–v4). Stock is whole
pieces. A hand tie is the owner's word: it is allowed even when the
listing's item is not the line's item (the set-listing workaround,
decision 6) — the dialog says so, it does not refuse.

### D — Organisations
- A member may attach **one stash lens** to an org next to their
  materials lens. Either one makes them a contributor.
- The org gets a **Stash** section: the pooled gear by item and
  quality with crafted stats, per-member freshness, places
  aggregated away — advisory, never custody (022).
- **Org stash lenses** over that pool, shareable through the org's
  share links, under the same draft-org rule.
- Exclusivity across orgs (two orgs never count the same unit)
  follows the member's org order, as for materials.

## Out of scope

- A lens over Commodities (the third kind stays unbuilt).
- Mixed lenses; any interaction between lenses.
- Creating, pricing or describing UEX listings (UEX still offers no
  write for those).
- Kits as a sellable or shareable unit (kit share links are their own
  parked idea).
- Per-location sharing in orgs.

## Sets in the Stash → 051 (decided 2026-12-08)

Asked how a UEX listing for a whole armor set should be fed, the
owner widened the question to a loose set link in the Stash itself.
It is viable and its own feature: `specs/shared/051-stash-sets/`.
050 ships first and stays simple (decision 6).
